import 'fake-indexeddb/auto'
import { expect, test, vi } from 'vitest'
import { prebuiltAppConfig } from '@mlc-ai/web-llm'
import { createDemo } from '../src/training'
import { accountChatKey, chatRepository, demoChatKey, messagesLeft } from '../src/vigorChat'
import { chatMessages, safetyQuestion } from '../src/vigorContext'
import { models, VigorEngine, type WorkerReply, type WorkerRequest } from '../src/vigorEngine'

test('os dois modelos constam na lista oficial da versão instalada', () => {
  for (const model of models) {
    const record = prebuiltAppConfig.model_list.find(({ model_id }) => model_id === model.id)
    expect(record?.model_lib).toMatch(/webgpu\.wasm$/)
    expect(record?.model).toBe('https://huggingface.co/mlc-ai/' + model.id)
  }
})

test('envia contexto de treino em português com histórico recente e omite dados pessoais', () => {
  const data = createDemo()
  data.profile.name = 'Nome particular'
  data.profile.gym = 'Academia particular'
  data.profile.restrictions = 'Observação clínica particular'
  data.plan.workouts[0].name = 'Nome particular da ficha'
  data.measures[0].photo = 'data:image/png;base64,CADAFOTO'
  const messages = chatMessages(data, 'Como foi o Leg press?', [
    { question: 'E a carga?', reply: 'Veja as últimas séries.', mode: 'rules' },
  ])
  const context = messages[0].content
  expect(context).toContain('português brasileiro')
  expect(context).toContain('Hipertrofia com definição')
  expect(context).toContain('Máquinas')
  expect(context).toContain('Leg press')
  expect(context).toContain('40×10/3')
  expect(context).toContain('Restrição informada: sim')
  expect(context).not.toMatch(/particular|CADAFOTO|demo-treino|demo-medida/)
  expect(messages.slice(1).map(({ content }) => content)).toEqual([
    'E a carga?', 'Veja as últimas séries.', 'Como foi o Leg press?',
  ])
  expect(safetyQuestion('Senti dores e tontura durante a série')).toBe(true)
  expect(safetyQuestion('Posso trocar o supino?')).toBe(false)
})

test('isola histórico por conta e demonstração, aplica cotas concorrentes e reabre no próximo dia', async () => {
  const scope = crypto.randomUUID()
  const demo = () => chatRepository(scope, demoChatKey)
  const account = () => chatRepository(scope, accountChatKey('conta-a'))
  const another = chatRepository(scope, accountChatKey('conta-b'))
  const today = 'dia 1'
  const tomorrow = 'dia 2'
  const turn = { question: 'Como treinar?', reply: 'Confira sua ficha.', mode: 'ai' } as const
  const attempts = await Promise.all(Array.from({ length: 12 }, () => account().reserve(10, today)))
  expect(attempts.filter(({ accepted }) => accepted)).toHaveLength(10)
  const demoAttempts = await Promise.all(Array.from({ length: 5 }, () => demo().reserve(3, today)))
  expect(demoAttempts.filter(({ accepted }) => accepted)).toHaveLength(3)
  await account().append(attempts[0].state.epoch, turn)
  expect((await account().read()).turns).toEqual([turn])
  expect((await demo().read()).turns).toEqual([])
  expect(messagesLeft(await another.read(), 10, today)).toBe(10)

  const cleared = await account().clear()
  await account().append(attempts[0].state.epoch, turn)
  expect((await account().read()).turns).toEqual([])
  expect(messagesLeft(cleared, 10, today)).toBe(0)
  expect((await account().reserve(10, tomorrow)).accepted).toBe(true)
  await account().append(cleared.epoch, turn)
  await account().erase()
  expect((await account().read()).turns).toEqual([])
  expect((await account().reserve(10, tomorrow)).accepted).toBe(false)
})

class MockWorker extends EventTarget {
  constructor(private respond: (request: WorkerRequest, worker: MockWorker) => void) { super() }
  terminate = vi.fn()
  postMessage(message: WorkerRequest) { this.respond(message, this) }
  send(data: WorkerReply) { this.dispatchEvent(new MessageEvent('message', { data })) }
}

function engineWith(respond: ConstructorParameters<typeof MockWorker>[0], supported = true, timeout = 1000) {
  const make = vi.fn(() => new MockWorker(respond))
  return { engine: new VigorEngine(() => make() as unknown as Worker, () => supported, timeout), make }
}

test('sem WebGPU mantém o modo de regras e evita criar o worker', async () => {
  const { engine, make } = engineWith(vi.fn(), false)
  expect(await engine.prepare(new AbortController().signal, vi.fn())).toEqual({ type: 'rules', reason: 'unsupported' })
  expect(make).not.toHaveBeenCalled()
})

test.each(['hardware', 'storage', 'offline'] as const)('tenta o modelo menor após erro de %s e reutiliza o worker pronto', async (reason) => {
  const requested: string[] = []
  const { engine, make } = engineWith((request, worker) => {
    if (request.type === 'load') {
      requested.push(request.model)
      if (request.model === models[0].id) { worker.send({ type: 'error', reason }); return }
      worker.send({ type: 'progress', value: 45, phase: 'download' })
    } else {
      worker.send({ type: 'delta', text: 'Mantenha ' })
      worker.send({ type: 'delta', text: 'a técnica.' })
    }
    worker.send({ type: 'done' })
  })
  const signal = new AbortController().signal
  const status = vi.fn()
  const delta = vi.fn()
  expect(make).not.toHaveBeenCalled()
  expect(await engine.prepare(signal, status)).toMatchObject({ type: 'ready', model: models[1] })
  expect(status).toHaveBeenCalledWith(expect.objectContaining({ type: 'alternate' }))
  expect(status).toHaveBeenCalledWith(expect.objectContaining({ type: 'loading', value: 45 }))
  expect(await engine.generate([], signal, delta)).toBe('Mantenha a técnica.')
  expect(delta.mock.calls).toEqual([['Mantenha '], ['Mantenha a técnica.']])
  expect(await engine.prepare(signal, status)).toMatchObject({ type: 'ready' })
  expect(requested).toEqual(models.map(({ id }) => id))
  expect(make.mock.results[0].value.terminate).toHaveBeenCalledOnce()
  engine.dispose()
  expect(make.mock.results[1].value.terminate).toHaveBeenCalledOnce()
})

test('cancela, recupera de um download interrompido e retenta o modelo principal', async () => {
  const requested: string[] = []
  const { engine, make } = engineWith((request, worker) => {
    if (request.type !== 'load') return
    requested.push(request.model)
    if (requested.length === 3) worker.send({ type: 'done' })
  }, true, 20)
  const controller = new AbortController()
  const pending = engine.prepare(controller.signal, vi.fn())
  controller.abort()
  expect(await pending).toEqual({ type: 'rules', reason: 'cancelled' })

  const signal = new AbortController().signal
  expect(await engine.prepare(signal, vi.fn())).toEqual({ type: 'rules', reason: 'cancelled' })
  expect(await engine.prepare(signal, vi.fn(), true)).toEqual({ type: 'rules', reason: 'network' })
  expect(await engine.prepare(signal, vi.fn(), true)).toMatchObject({ type: 'ready', model: models[0] })
  expect(requested).toEqual(Array(3).fill(models[0].id))
  expect(make.mock.results[0].value.terminate).toHaveBeenCalledOnce()
  expect(make.mock.results[1].value.terminate).toHaveBeenCalledOnce()
  engine.dispose()
})

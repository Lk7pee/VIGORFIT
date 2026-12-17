import { afterEach, expect, test, vi } from 'vitest'
import { models, type WorkerReply, type WorkerRequest } from '../src/vigorEngine'

const webllm = vi.hoisted(() => ({
  hasModelInCache: vi.fn(),
  reload: vi.fn(),
  generate: vi.fn(),
  configure: vi.fn(),
}))
vi.mock('@mlc-ai/web-llm', () => ({
  hasModelInCache: webllm.hasModelInCache,
  prebuiltAppConfig: { model_list: [] },
  MLCEngine: class {
    constructor(config: unknown) { webllm.configure(config) }
    reload = webllm.reload
    chat = { completions: { create: webllm.generate } }
  },
}))

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  vi.resetModules()
})

async function start({ supported = true, online = true, cached = false, opfs = false, free = 2_000_000_000 } = {}) {
  const messages: WorkerReply[] = []
  let receive: (event: { data: WorkerRequest }) => Promise<void>
  vi.stubGlobal('self', {
    addEventListener: (_: string, handler: typeof receive) => { receive = handler },
    postMessage: (message: WorkerReply) => messages.push(message),
  })
  vi.stubGlobal('FileSystemFileHandle', opfs ? class { createWritable() {} } : undefined)
  vi.stubGlobal('navigator', {
    gpu: { requestAdapter: async () => supported ? { features: new Set(['shader-f16']) } : null },
    onLine: online,
    storage: {
      estimate: async () => ({ quota: free + 100, usage: 100 }),
      getDirectory: async () => ({}),
    },
  })
  webllm.hasModelInCache.mockResolvedValue(cached)
  webllm.reload.mockResolvedValue(undefined)
  await import('../src/vigorEngine.worker')
  return { messages, send: (data: WorkerRequest) => receive({ data }) }
}

test('worker verifica WebGPU antes de consultar ou baixar o modelo', async () => {
  const worker = await start({ supported: false })
  await worker.send({ type: 'load', model: models[0].id })
  expect(worker.messages).toEqual([{ type: 'error', reason: 'unsupported' }])
  expect(webllm.hasModelInCache).not.toHaveBeenCalled()
  expect(webllm.reload).not.toHaveBeenCalled()
})

test('worker evita download sem rede ou espaço', async () => {
  let worker = await start({ online: false })
  await worker.send({ type: 'load', model: models[0].id })
  expect(worker.messages).toEqual([{ type: 'error', reason: 'offline' }])
  vi.resetModules()
  worker = await start({ free: 20_000_000 })
  await worker.send({ type: 'load', model: models[0].id })
  expect(worker.messages).toEqual([{ type: 'error', reason: 'storage' }])
  expect(webllm.reload).not.toHaveBeenCalled()
})

test('worker usa cache do WebLLM offline e repassa tokens em streaming', async () => {
  const worker = await start({ online: false, cached: true, free: 1 })
  await worker.send({ type: 'load', model: models[0].id })
  expect(webllm.hasModelInCache).toHaveBeenCalledWith(models[0].id, expect.objectContaining({ cacheBackend: 'indexeddb' }))
  expect(webllm.reload).toHaveBeenCalledWith(models[0].id)
  expect(worker.messages).toEqual([{ type: 'progress', value: 0, phase: 'initialize' }, { type: 'done' }])
  webllm.generate.mockImplementation(async function* () {
    yield { choices: [{ delta: { content: 'Boa ' } }] }
    yield { choices: [{ delta: { content: 'técnica.' } }] }
    yield { choices: [{ delta: {} }] }
  })
  await worker.send({ type: 'generate', messages: [{ role: 'user', content: 'Como treinar?' }] })
  expect(webllm.generate).toHaveBeenCalledWith(expect.objectContaining({ stream: true }))
  expect(worker.messages.slice(2)).toEqual([
    { type: 'delta', text: 'Boa ' }, { type: 'delta', text: 'técnica.' }, { type: 'done' },
  ])
})

test('verificação para reabrir a IA não inicia um download quando o cache está vazio', async () => {
  const worker = await start()
  await worker.send({ type: 'load', model: models[0].id, cacheOnly: true })
  expect(worker.messages).toEqual([{ type: 'error', reason: 'cache-miss' }])
  expect(webllm.reload).not.toHaveBeenCalled()
})

test('distingue o avanço do download da inicialização na GPU', async () => {
  const worker = await start({ opfs: true })
  webllm.configure.mockImplementationOnce(({ initProgressCallback }) => {
    initProgressCallback({ progress: 1, text: 'Fetching param cache[28/28]' })
    initProgressCallback({ progress: 0.15, text: 'Loading model from cache[1/28]' })
    initProgressCallback({ progress: 0.1, text: 'Preparing WebGPU pipeline' })
  })
  await worker.send({ type: 'load', model: models[0].id })
  expect(webllm.configure).toHaveBeenCalledWith(expect.objectContaining({
    appConfig: expect.objectContaining({ cacheBackend: 'opfs', opfsAccessMode: 'auto' }),
  }))
  expect(worker.messages).toEqual([
    { type: 'progress', value: 0, phase: 'download' },
    { type: 'progress', value: 100, phase: 'download' },
    { type: 'progress', value: 15, phase: 'initialize' },
    { type: 'progress', value: 15, phase: 'initialize' },
    { type: 'done' },
  ])
})

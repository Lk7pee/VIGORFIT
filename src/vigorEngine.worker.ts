import { hasModelInCache, MLCEngine, prebuiltAppConfig } from '@mlc-ai/web-llm'
import { classifyEngineError, EngineError, models, type WorkerRequest, type WorkerReply } from './vigorEngine'

let engine: MLCEngine | undefined
const send = (message: WorkerReply) => self.postMessage(message)

async function load(modelId: typeof models[number]['id']) {
  const adapter = await (navigator as Navigator & {
    gpu?: { requestAdapter(): Promise<{ features: ReadonlySet<string> } | null> }
  }).gpu?.requestAdapter()
  if (!adapter?.features.has('shader-f16')) throw new EngineError('unsupported')

  const model = models.find(({ id }) => id === modelId)!
  const cacheBackend = typeof caches === 'undefined' ? 'indexeddb' : 'cache'
  const appConfig = { ...prebuiltAppConfig, cacheBackend } as const
  const cached = await hasModelInCache(modelId, appConfig).catch(() => false)
  if (!cached) {
    if (navigator.onLine === false) throw new EngineError('network')
    const estimate = await navigator.storage?.estimate?.().catch(() => undefined)
    if (estimate?.quota != null && estimate.usage != null && estimate.quota - estimate.usage < model.download) {
      throw new EngineError('storage')
    }
  }
  send({ type: 'progress', value: 0, phase: cached ? 'initialize' : 'download' })
  engine = new MLCEngine({
    appConfig,
    logLevel: 'SILENT',
    initProgressCallback: ({ progress, text }) => {
      const value = Number.isFinite(progress) ? Math.max(0, Math.min(100, Math.round(progress * 100))) : 0
      const phase = cached || value === 100 || /load.*gpu|compil/i.test(text) ? 'initialize' : 'download'
      send({ type: 'progress', value, phase })
    },
  })
  await engine.reload(modelId)
}

self.addEventListener('message', async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.type === 'load') await load(data.model)
    else {
      if (!engine) throw new EngineError('engine')
      const chunks = await engine.chat.completions.create({
        messages: data.messages,
        stream: true,
        max_tokens: 300,
        temperature: 0.3,
      })
      for await (const chunk of chunks) {
        const text = chunk.choices[0]?.delta.content
        if (text) send({ type: 'delta', text })
      }
    }
    send({ type: 'done' })
  } catch (error) { send({ type: 'error', reason: classifyEngineError(error) }) }
})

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
  const fileHandle = globalThis.FileSystemFileHandle?.prototype
  const canWriteFiles = fileHandle && ('createSyncAccessHandle' in fileHandle || 'createWritable' in fileHandle)
  const directory = canWriteFiles && await navigator.storage?.getDirectory?.().catch(() => undefined)
  const appConfig = {
    ...prebuiltAppConfig,
    cacheBackend: directory ? 'opfs' : 'indexeddb',
    opfsAccessMode: 'auto',
  } as const
  const cached = await hasModelInCache(modelId, appConfig).catch(() => false)
  if (!cached) {
    if (navigator.onLine === false) throw new EngineError('offline')
    const estimate = await navigator.storage?.estimate?.().catch(() => undefined)
    if (estimate?.quota != null && estimate.usage != null && estimate.quota - estimate.usage < model.download) {
      throw new EngineError('storage')
    }
  }
  let phase: 'initialize' | 'download' = cached ? 'initialize' : 'download'
  let value = 0
  send({ type: 'progress', value, phase })
  engine = new MLCEngine({
    appConfig,
    logLevel: 'SILENT',
    initProgressCallback: ({ progress, text }) => {
      if (phase === 'download' && /loading model from cache|finish loading|compil/i.test(text)) {
        phase = 'initialize'
        value = 0
      }
      if (Number.isFinite(progress)) value = Math.max(value, Math.min(100, Math.round(progress * 100)))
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

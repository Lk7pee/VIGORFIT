import { hasModelInCache, MLCEngine, prebuiltAppConfig } from '@mlc-ai/web-llm'
import { classifyEngineError, EngineError, models, type WorkerRequest, type WorkerReply } from './vigorEngine'
import { downloadModelWeight, isModelWeight } from './modelDownload'

let engine: MLCEngine | undefined
const send = (message: WorkerReply) => self.postMessage(message)

async function load(modelId: typeof models[number]['id'], cacheOnly?: true) {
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
    if (cacheOnly) throw new EngineError('cache-miss')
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
  const originalFetch = globalThis.fetch
  const fetcher = originalFetch.bind(globalThis)
  let lastActivity = -Infinity
  // WebLLM has no per-artifact fetch hook. Limit the adapter to weight URLs in this worker.
  globalThis.fetch = (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (!isModelWeight(url)) return fetcher(input, init)
    const request = new Request(input, init)
    if (request.method !== 'GET' || request.headers.has('Range')) return fetcher(request)
    return downloadModelWeight(request, fetcher, () => {
      const now = performance.now()
      if (now - lastActivity >= 2000) {
        lastActivity = now
        send({ type: 'activity' })
      }
    })
  }
  try { await engine.reload(modelId) } finally { globalThis.fetch = originalFetch }
}

self.addEventListener('message', async ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    if (data.type === 'load') await load(data.model, data.cacheOnly)
    else {
      if (!engine) throw new EngineError('engine')
      const chunks = await engine.chat.completions.create({
        messages: data.messages,
        stream: true,
        max_tokens: 112,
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

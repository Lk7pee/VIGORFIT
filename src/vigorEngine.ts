import type { ChatCompletionMessageParam } from '@mlc-ai/web-llm'

export const models = [
  { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', label: 'Qwen2.5 1,5B', download: 880_000_000 },
  { id: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', label: 'Qwen2.5 0,5B', download: 290_000_000 },
] as const
type Model = typeof models[number]
type Failure = 'unsupported' | 'hardware' | 'storage' | 'network' | 'offline' | 'cancelled' | 'engine' | 'cache-miss'

export type WorkerRequest =
  | { type: 'load'; model: Model['id']; cacheOnly?: true }
  | { type: 'generate'; messages: ChatCompletionMessageParam[] }
export type WorkerReply =
  | { type: 'progress'; value: number; phase: 'download' | 'initialize' }
  | { type: 'activity' }
  | { type: 'delta'; text: string }
  | { type: 'done' }
  | { type: 'error'; reason: Failure }

export type EngineStatus =
  | { type: 'idle' }
  | { type: 'checking' | 'alternate' | 'loading'; model: Model; value: number; phase?: 'download' | 'initialize' }
  | { type: 'ready'; model: Model }
  | { type: 'rules'; reason: Failure }

export class EngineError extends Error {
  constructor(readonly reason: Failure) { super(reason) }
}

export function classifyEngineError(error: unknown): Failure {
  if (error instanceof EngineError) return error.reason
  if (error instanceof Error) {
    if (/^(WebGPUNotAvailableError|WebGPUNotFoundError|ShaderF16SupportError)$/.test(error.name)) return 'unsupported'
    if (/^(GpuOutOfMemoryError|DeviceLostError|FeatureSupportError)$/i.test(error.name)
      || /out of (?:gpu )?memory|insufficient (?:gpu )?memory|buffer size (?:exceeds|is too large)|webgpu device was lost/i.test(error.message)) return 'hardware'
    if (error.name === 'QuotaExceededError' || /quotaexceedederror|serialized value is too large/i.test(error.message)) return 'storage'
    if (error.name === 'NetworkError' || /failed to fetch|fetch failed|load failed|network|http status|cannot fetch/i.test(error.message)) return 'network'
  }
  return 'engine'
}

export function browserCanUseModel() {
  return typeof Worker !== 'undefined' && typeof navigator !== 'undefined' && 'gpu' in navigator && !!navigator.gpu
}

export class VigorEngine {
  private worker?: Worker
  private active?: (error: EngineError) => void
  status: EngineStatus = { type: 'idle' }

  constructor(
    private createWorker: () => Worker,
    private supported = browserCanUseModel,
    private timeoutMs = 120_000,
  ) {}

  dispose() {
    this.active?.(new EngineError('cancelled'))
    this.worker?.terminate()
    this.worker = undefined
    this.status = { type: 'idle' }
  }

  private request(request: WorkerRequest, signal: AbortSignal, progress: (reply: WorkerReply) => void) {
    return new Promise<void>((resolve, reject) => {
      if (signal.aborted) { reject(new EngineError('cancelled')); return }
      if (this.active) { reject(new EngineError('engine')); return }
      const worker = this.worker ??= this.createWorker()
      let timeout: ReturnType<typeof setTimeout>
      let timeoutReason: Failure = request.type === 'load' ? 'network' : 'engine'
      const resetTimer = () => {
        clearTimeout(timeout)
        const limit = timeoutReason === 'network' ? this.timeoutMs * 2 : this.timeoutMs
        timeout = setTimeout(() => finish(new EngineError(timeoutReason)), limit)
      }
      const receive = ({ data }: MessageEvent<WorkerReply>) => {
        if (data.type === 'done') finish()
        else if (data.type === 'error') finish(new EngineError(data.reason))
        else {
          if (data.type === 'progress' && data.phase === 'initialize') timeoutReason = 'engine'
          resetTimer()
          if (data.type !== 'activity') progress(data)
        }
      }
      const crash = () => finish(new EngineError('engine'))
      const cancel = () => finish(new EngineError('cancelled'))
      const finish = (error?: EngineError) => {
        clearTimeout(timeout)
        worker.removeEventListener('message', receive)
        worker.removeEventListener('error', crash)
        worker.removeEventListener('messageerror', crash)
        signal.removeEventListener('abort', cancel)
        this.active = undefined
        if (error) {
          worker.terminate()
          this.worker = undefined
          reject(error)
        } else resolve()
      }
      this.active = finish
      worker.addEventListener('message', receive)
      worker.addEventListener('error', crash)
      worker.addEventListener('messageerror', crash)
      signal.addEventListener('abort', cancel, { once: true })
      resetTimer()
      try { worker.postMessage(request) } catch { crash() }
    })
  }

  async prepare(signal: AbortSignal, notify: (status: EngineStatus) => void, retry = false, cachedModel?: Model['id']) {
    const update = (status: EngineStatus) => { this.status = status; notify(status) }
    if (this.status.type === 'ready' || (this.status.type === 'rules' && !retry)) return this.status
    if (!this.supported()) {
      update({ type: 'rules', reason: 'unsupported' })
      return this.status
    }
    const ordered = cachedModel === models[1].id ? [models[1], models[0]] : models
    for (const [index, model] of ordered.entries()) {
      update({ type: index ? 'alternate' : 'checking', model, value: 0 })
      try {
        await this.request({ type: 'load', model: model.id, ...(cachedModel && { cacheOnly: true }) }, signal, (message) => {
          if (message.type === 'progress') update({ type: 'loading', model, value: message.value, phase: message.phase })
        })
        update({ type: 'ready', model })
        return this.status
      } catch (error) {
        const reason = classifyEngineError(error)
        if (index === 0 && !signal.aborted && ['hardware', 'storage', 'offline', 'cache-miss'].includes(reason)) continue
        if (cachedModel) {
          update({ type: 'idle' })
          break
        }
        update({ type: 'rules', reason })
      }
      break
    }
    return this.status
  }

  async generate(messages: ChatCompletionMessageParam[], signal: AbortSignal, delta: (text: string) => void) {
    if (this.status.type !== 'ready') throw new EngineError('engine')
    let reply = ''
    try {
      await this.request({ type: 'generate', messages }, signal, (message) => {
        if (message.type === 'delta') { reply += message.text; delta(reply) }
      })
      if (!reply.trim()) throw new EngineError('engine')
      return reply.trim()
    } catch (error) {
      const reason = classifyEngineError(error)
      this.dispose()
      this.status = { type: 'rules', reason }
      throw new EngineError(reason)
    }
  }
}

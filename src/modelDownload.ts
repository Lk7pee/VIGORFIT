import { EngineError } from './vigorEngine'

const maxRetries = 2
const rangeBytes = 8 * 1024 * 1024

export function isModelWeight(url: string) {
  return /^https:\/\/huggingface\.co\/mlc-ai\/Qwen2\.5-(?:1\.5|0\.5)B-Instruct-q4f16_1-MLC\/resolve\/[^/?#]+\/params_shard_\d+\.bin$/.test(url)
}

// WebLLM still owns the cache and writes each shard as a stream. A stalled CDN
// transfer can be reopened at the last byte handed to the cache writer.
export async function downloadModelWeight(
  request: Request,
  fetcher: typeof fetch,
  onBytes: () => void,
  idleMs = 30_000,
): Promise<Response> {
  let offset = 0
  let length: number | undefined
  let etag: string | null = null
  let rangeEnd: number | undefined
  let retries = 0
  let cancelled = false
  let stop = () => {}
  let watch: <T>(operation: Promise<T>) => Promise<T>

  async function open() {
    request.signal.throwIfAborted()
    const controller = new AbortController()
    const abort = () => controller.abort(request.signal.reason)
    request.signal.addEventListener('abort', abort, { once: true })
    stop = () => { request.signal.removeEventListener('abort', abort); controller.abort() }
    watch = async <T>(operation: Promise<T>) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        return await Promise.race([operation, new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            const error = new EngineError('network')
            reject(error)
            controller.abort(error)
          }, idleMs)
        })])
      } finally { clearTimeout(timer) }
    }
    const headers = new Headers(request.headers)
    const end = retries && length && etag ? Math.min(offset + rangeBytes, length) - 1 : undefined
    if (end !== undefined) headers.set('Range', `bytes=${offset}-${end}`)
    const response = await watch(fetcher(new Request(request, {
      signal: controller.signal,
      headers,
      cache: retries ? 'reload' : request.cache,
    })))
    if ([408, 429].includes(response.status) || response.status >= 500) throw new EngineError('network')
    if (end !== undefined) {
      const expected = `bytes ${offset}-${end}/${length}`
      if (response.status !== 206 || response.headers.get('content-range') !== expected
        || response.headers.get('etag') !== etag || !response.body) throw new EngineError('network')
    } else if (response.ok && (response.status !== 200 || !response.body
      || (length !== undefined && Number(response.headers.get('content-length')) !== length)
      || (etag && response.headers.get('etag') !== etag))) {
      throw new EngineError('network')
    }
    rangeEnd = end
    return response
  }

  function retry(error: unknown) {
    stop()
    if (cancelled || request.signal.aborted || retries >= maxRetries || (offset && (!length || !etag))) throw error
    retries++
  }

  async function reconnect() {
    for (;;) {
      try { return await open() }
      catch (error) { retry(error) }
    }
  }

  const response = await reconnect()
  if (response.status !== 200 || !response.body) {
    stop()
    return response
  }
  const announcedLength = Number(response.headers.get('content-length'))
  if (Number.isSafeInteger(announcedLength) && announcedLength > 0) length = announcedLength
  const announcedETag = response.headers.get('etag')
  if (announcedETag?.startsWith('"')) etag = announcedETag
  let reader = response.body.getReader()

  const stream = new ReadableStream<Uint8Array>({
    async pull(destination) {
      for (;;) {
        try {
          request.signal.throwIfAborted()
          if (rangeEnd !== undefined && offset === rangeEnd + 1) {
            stop()
            reader = (await reconnect()).body!.getReader()
          }
          const part = await watch(reader.read())
          const expectedOffset = rangeEnd === undefined ? length : rangeEnd + 1
          if (part.done) {
            if (expectedOffset !== undefined && offset !== expectedOffset) throw new EngineError('network')
            destination.close()
            stop()
            return
          }
          if (expectedOffset !== undefined && offset + part.value.byteLength > expectedOffset) throw new EngineError('network')
          destination.enqueue(part.value)
          offset += part.value.byteLength
          onBytes()
          if (offset === length) {
            destination.close()
            stop()
          }
          return
        } catch (error) {
          retry(error)
          const resumed = await reconnect()
          if (!resumed.ok || !resumed.body) {
            stop()
            throw new EngineError('network')
          }
          reader = resumed.body.getReader()
        }
      }
    },
    cancel() { cancelled = true; stop() },
  })
  return new Response(stream, { headers: response.headers })
}

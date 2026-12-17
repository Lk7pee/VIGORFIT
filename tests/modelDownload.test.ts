import { expect, test, vi } from 'vitest'
import { downloadModelWeight, isModelWeight } from '../src/modelDownload'

const model = 'https://huggingface.co/mlc-ai/Qwen2.5-1.5B-Instruct-q4f16_1-MLC/resolve/main/'
const shard = model + 'params_shard_0.bin'
const etag = '"weights-v1"'

function stalledResponse(size = 4) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(new Uint8Array([1, 2])) },
  })
  return new Response(body, { headers: { 'Content-Length': String(size), ETag: etag } })
}

test('retoma um fragmento travado a partir do próximo byte e mantém o corpo inteiro', async () => {
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(stalledResponse())
    .mockResolvedValueOnce(new Response(new Uint8Array([3, 4]), {
      status: 206, headers: { 'Content-Range': 'bytes 2-3/4', ETag: etag },
    }))
  const activity = vi.fn()
  const response = await downloadModelWeight(new Request(shard), fetcher, activity, 30)
  expect(response.status).toBe(200)
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4]))
  const requests = fetcher.mock.calls.map(([request]) => request as Request)
  expect(requests[0].signal.aborted).toBe(true)
  expect(requests.map(({ headers }) => headers.get('Range'))).toEqual([null, 'bytes=2-3'])
  expect(requests[1].cache).toBe('reload')
  expect(activity).toHaveBeenCalledTimes(2)
})

test('limita cada requisição de retomada a 8 MiB e busca a faixa restante', async () => {
  const segment = new Uint8Array(8 * 1024 * 1024).fill(7)
  const size = segment.length + 3
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(stalledResponse(size))
    .mockResolvedValueOnce(new Response(segment, {
      status: 206, headers: { 'Content-Range': `bytes 2-${size - 2}/${size}`, ETag: etag },
    }))
    .mockResolvedValueOnce(new Response(new Uint8Array([9]), {
      status: 206, headers: { 'Content-Range': `bytes ${size - 1}-${size - 1}/${size}`, ETag: etag },
    }))
  const response = await downloadModelWeight(new Request(shard), fetcher, vi.fn(), 30)
  const bytes = new Uint8Array(await response.arrayBuffer())
  expect(bytes.byteLength).toBe(size)
  expect(Array.from(bytes.subarray(-2))).toEqual([7, 9])
  expect(fetcher.mock.calls.map(([request]) => (request as Request).headers.get('Range')))
    .toEqual([null, `bytes=2-${size - 2}`, `bytes=${size - 1}-${size - 1}`])
})

test.each([
  ['faixa diferente', 'bytes 1-3/4', etag],
  ['versão diferente', 'bytes 2-3/4', '"weights-v2"'],
])('encerra o download após tentativas limitadas se o CDN retornar %s', async (_, range, version) => {
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(stalledResponse())
    .mockImplementation(async () => new Response(new Uint8Array([3, 4]), {
      status: 206, headers: { 'Content-Range': range, ETag: version },
    }))
  const response = await downloadModelWeight(new Request(shard), fetcher, vi.fn(), 30)
  await expect(response.arrayBuffer()).rejects.toThrow('network')
  expect(fetcher).toHaveBeenCalledTimes(3)
})

test('tenta de novo antes de receber bytes quando o CDN responde com erro temporário', async () => {
  const fetcher = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(new Uint8Array([1, 2]), { headers: { 'Content-Length': '2' } }))
  const response = await downloadModelWeight(new Request(shard), fetcher, vi.fn())
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([1, 2]))
  expect(fetcher).toHaveBeenCalledTimes(2)
})

test('cancelar a leitura aborta a requisição sem abrir outro download', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(stalledResponse())
  const response = await downloadModelWeight(new Request(shard), fetcher, vi.fn(), 30)
  const reader = response.body!.getReader()
  await reader.read()
  await reader.cancel()
  expect(fetcher).toHaveBeenCalledOnce()
  expect((fetcher.mock.calls[0][0] as Request).signal.aborted).toBe(true)
})

test('restringe a retomada aos pesos dos dois modelos oficiais', () => {
  expect(isModelWeight(shard)).toBe(true)
  expect(isModelWeight(shard.replace('1.5B', '0.5B'))).toBe(true)
  expect(isModelWeight(model + 'tokenizer.json')).toBe(false)
  expect(isModelWeight(shard.replace('huggingface.co', 'huggingface.co.example'))).toBe(false)
})

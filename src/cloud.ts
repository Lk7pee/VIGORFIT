import { z } from 'zod'
import type { SupabaseClient } from '@supabase/supabase-js'
import { snapshotSchema, type Snapshot } from './model'

const photoRef = z.object({ path: z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.image$/), sha256: z.string().regex(/^[a-f0-9]{64}$/) })
const payloadSchema = z.object({ data: snapshotSchema.nullable(), photos: z.record(z.string(), photoRef) })
type Payload = z.infer<typeof payloadSchema>
export type RemoteRecord = { revision: number; payload: Payload }
const empty: RemoteRecord = { revision: 0, payload: { data: null, photos: {} } }
const safeSnapshot = snapshotSchema.refine((snapshot) => !snapshot.profile.demo)

function verifyPayload(payload: Payload, uid: string) {
  const ids = new Set(payload.data?.measures.map(({ id }) => id))
  if (payload.data) safeSnapshot.parse(payload.data)
  for (const [id, { path }] of Object.entries(payload.photos)) {
    if (!path.startsWith(uid + '/') || !ids.has(id)) throw new Error('Referência de foto inválida.')
  }
  return payload
}

const encodePhoto = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

async function digest(blob: Blob) {
  const bytes = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function cloudRepository(client: SupabaseClient, uid: string) {
  const bucket = client.storage.from('vigor-photos')
  async function remove(paths: string[]) {
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await bucket.remove(paths.slice(i, i + 100))
      if (error) throw error
    }
  }
  return {
    async read(): Promise<RemoteRecord> {
      const { data, error } = await client.from('vigor_snapshots').select('revision,payload').eq('user_id', uid).maybeSingle()
      if (error) throw error
      if (!data) return empty
      return { revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).parse(data.revision),
        payload: verifyPayload(payloadSchema.parse(data.payload), uid) }
    },
    async restore(remote: RemoteRecord): Promise<Snapshot | null> {
      if (!remote.payload.data) return null
      const data = structuredClone(remote.payload.data)
      for (const measure of data.measures) {
        const photo = Object.hasOwn(remote.payload.photos, measure.id) ? remote.payload.photos[measure.id] : undefined
        if (!photo) continue
        const response = await bucket.download(photo.path)
        if (response.error) throw response.error
        if (await digest(response.data) !== photo.sha256) throw new Error('Foto inconsistente.')
        measure.photo = await encodePhoto(response.data)
      }
      return safeSnapshot.parse(data)
    },
    async write(snapshot: Snapshot | null, remote: RemoteRecord) {
      const data = snapshot ? safeSnapshot.parse(snapshot) : null
      const photos: Payload['photos'] = Object.create(null)
      const created: string[] = []
      try {
        for (const measure of data?.measures ?? []) {
          if (!measure.photo) continue
          const blob = await (await fetch(measure.photo)).blob()
          const sha256 = await digest(blob)
          const old = Object.hasOwn(remote.payload.photos, measure.id) ? remote.payload.photos[measure.id] : undefined
          if (old?.sha256 === sha256) photos[measure.id] = old
          else {
            const path = `${uid}/${crypto.randomUUID()}.image`
            const { error } = await bucket.upload(path, blob, { upsert: false, contentType: blob.type, cacheControl: '0' })
            if (error) throw error
            created.push(path)
            photos[measure.id] = { path, sha256 }
          }
          delete measure.photo
        }
      } catch (error) {
        await remove(created).catch(() => {})
        throw error
      }
      // If the transport fails, the server might already have committed. Keep those photos for a retry/reconciliation.
      const { data: revision, error } = await client.rpc('vigor_write_snapshot', {
        expected_actor: uid, expected_revision: remote.revision, next_payload: { data, photos },
      })
      if (error) throw error
      if (revision === null) { await remove(created).catch(() => {}); return null }
      const paths = new Set(Object.values(photos).map(({ path }) => path))
      const stale = Object.values(remote.payload.photos).map(({ path }) => path).filter((path) => !paths.has(path))
      try {
        await remove(stale)
        return { revision: Number(revision), stale: [] as string[] }
      } catch {
        return { revision: Number(revision), stale }
      }
    },
    remove,
  }
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { cloudRepository, type RemoteRecord } from './cloud'
import { snapshotSchema, type Snapshot } from './model'
import { indexedRecords, indexedRepository } from './storage'
import { appBase, supabase } from './supabase'

export type LocalState = { data: Snapshot | null; cloudRevision: number; pending: boolean; stale: string[] }
type Entry = { data: LocalState | null; revision: number }

export const legacyRepository = indexedRepository('vigor-fit-v1:' + appBase.pathname)
export const legacyClaimKey = `vigor-fit-migracao:${appBase.pathname}`
const safeSnapshot = snapshotSchema.refine((snapshot) => !snapshot.profile.demo)

export function accountRepository(uid: string) {
  return indexedRecords<LocalState>(`vigor-fit-account-v1:${appBase.pathname}:${uid}`)
}

export function syncDecision(local: LocalState | null, remoteRevision: number) {
  if (local?.pending) return local.cloudRevision === remoteRevision ? 'push' : 'conflict'
  return local?.cloudRevision === remoteRevision ? 'keep' : 'pull'
}

export function mergeLegacy(primary: Snapshot, old: Snapshot): Snapshot {
  function merge<T extends { id: string }>(base: T[], legacy: T[]) {
    const entries = new Map(legacy.map((item) => [item.id, item]))
    for (const item of base) entries.set(item.id, item)
    return Array.from(entries.values())
  }
  return { ...primary, draft: primary.draft ?? old.draft,
    sessions: merge(primary.sessions, old.sessions), measures: merge(primary.measures, old.measures),
    cardio: merge(primary.cardio, old.cardio), mobility: merge(primary.mobility, old.mobility) }
}

export function useAccountData(uid: string, online: boolean) {
  const local = useMemo(() => accountRepository(uid), [uid])
  const cloud = useMemo(() => cloudRepository(supabase!, uid), [uid])
  const current = useRef<Entry>({ data: null, revision: 0 })
  const epoch = useRef(0)
  const active = useRef(false)
  const syncing = useRef(false)
  const writing = useRef(false)
  const [ready, setReady] = useState(false)
  const [data, setData] = useState<Snapshot | null>(null)
  const [pending, setPending] = useState(false)
  const [syncError, setSyncError] = useState('')
  const [storageError, setStorageError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [busy, setBusy] = useState(false)

  const reflect = useCallback((entry: Entry) => {
    current.current = entry
    if (entry.data) {
      setData(entry.data.data ? safeSnapshot.parse(entry.data.data) : null)
      setPending(entry.data.pending || entry.data.stale.length > 0)
      setReady(true)
    }
  }, [])

  const store = useCallback(async (state: LocalState, before: Entry) => {
    const next = { data: state, revision: await local.write(state, before.revision) }
    if (active.current) reflect(next)
  }, [local, reflect])

  useEffect(() => {
    active.current = true
    const run = ++epoch.current
    void local.read().then((entry) => {
      if (active.current && epoch.current === run) reflect(entry)
    }).catch(() => {
      if (active.current && epoch.current === run) setStorageError('Não foi possível ler os dados deste aparelho.')
    })
    return () => { active.current = false; epoch.current++ }
  }, [local, reflect])

  const reconcile = useCallback(async (resolve?: 'local' | 'cloud') => {
    if (syncing.current || writing.current || !online || !navigator.onLine) return false
    syncing.current = true
    const run = epoch.current
    const valid = () => active.current && run === epoch.current
    setBusy(true)
    try {
      const before = await local.read()
      const remote = await cloud.read()
      if (!valid()) return false
      if (before.revision > current.current.revision) reflect(before)
      const state = before.data
      const decision = resolve === 'cloud' ? 'pull' : resolve === 'local' ? 'push' : syncDecision(state, remote.revision)
      if (decision === 'conflict') {
        // A response can be lost after a successful write. Equal snapshots require no user decision.
        const cloudData = await cloud.restore(remote)
        if (!valid()) return false
        if (JSON.stringify(cloudData) !== JSON.stringify(state?.data)) {
          setConflict(true)
          return false
        }
        await store({ data: cloudData, cloudRevision: remote.revision, pending: false, stale: state?.stale ?? [] }, before)
      } else if (decision === 'push' && state) {
        const result = await cloud.write(state.data, remote)
        if (!valid()) return false
        if (!result) { setConflict(true); return false }
        const latest = await local.read()
        if (!valid()) return false
        const changed = latest.revision !== before.revision
        if (!latest.data || latest.data.cloudRevision !== state.cloudRevision) return false
        await store({ data: latest.data.data, cloudRevision: result.revision,
          pending: changed, stale: [...new Set([...latest.data.stale, ...result.stale])] }, latest)
      } else if (decision === 'pull') {
        const restored = await cloud.restore(remote)
        if (!valid()) return false
        await store({ data: restored, cloudRevision: remote.revision, pending: false, stale: state?.stale ?? [] }, before)
      }
      const latest = current.current
      if (valid() && latest.data?.stale.length) {
        const paths = new Set(Object.values((await cloud.read()).payload.photos).map(({ path }) => path))
        const stale = latest.data.stale.filter((path) => !paths.has(path) && path.startsWith(uid + '/'))
        await cloud.remove(stale)
        if (valid()) await store({ ...latest.data, stale: [] }, latest)
      }
      if (valid()) { setConflict(false); setSyncError('') }
      return true
    } catch (error) {
      if (valid()) setSyncError(error instanceof Error && error.message.includes('Outra aba')
        ? 'Outra aba atualizou a cópia local. A próxima sincronização vai reler os dados.'
        : 'A sincronização está indisponível. Os registros já salvos neste aparelho permanecem aqui.')
      return false
    } finally { syncing.current = false; if (valid()) setBusy(false) }
  }, [cloud, local, online, reflect, store, uid])

  useEffect(() => {
    if (!online) return
    const sync = () => { void reconcile() }
    const timer = window.setTimeout(sync, pending ? 1150 : 20)
    const interval = window.setInterval(sync, 30000)
    window.addEventListener('focus', sync)
    return () => { window.clearTimeout(timer); window.clearInterval(interval); window.removeEventListener('focus', sync) }
  }, [online, pending, reconcile])

  const save = useCallback(async (next: Snapshot | null | ((current: Snapshot) => Snapshot | undefined)) => {
    if (writing.current || !current.current.data) return false
    writing.current = true
    setStorageError('')
    try {
      const before = current.current
      const snapshot = before.data?.data
      const proposed = typeof next === 'function' ? snapshot && next(snapshot) : next
      if (proposed === undefined || (typeof next === 'function' && !proposed)) return false
      const validated = proposed ? safeSnapshot.parse(proposed) : null
      await store({ ...before.data!, data: validated, pending: true }, before)
      return true
    } catch (error) {
      setStorageError(error instanceof Error && error.message.includes('Outra aba')
        ? 'Outra aba atualizou seus dados. Recarregue antes de tentar novamente.'
        : 'Não foi possível salvar os dados neste aparelho.')
      return false
    } finally { writing.current = false }
  }, [store])

  return { data, ready, save, pending, busy, conflict, reconcile, syncError, storageError }
}

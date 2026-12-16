import { snapshotSchema, type LocalDataRepository, type Snapshot } from './model'

type Entry<T> = { revision: number; data: T | null }
const store = 'profiles'
const key = 'local'

export function indexedRecords<T>(name: string, recordKey = key) {
  const empty: Entry<T> = { revision: 0, data: null }
  let pending: Promise<IDBDatabase> | undefined
  const open = () => pending ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(store)
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); pending = undefined }
      resolve(request.result)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Feche outras abas do Vigor Fit e tente novamente.'))
  }).catch((error) => { pending = undefined; throw error }) as Promise<IDBDatabase>

  async function update(change: (entry: Entry<T>) => T | null | undefined) {
    const db = await open()
    return new Promise<Entry<T>>((resolve, reject) => {
      const transaction = db.transaction(store, 'readwrite')
      const table = transaction.objectStore(store)
      const request = table.get(recordKey)
      let entry = empty
      let failure: unknown
      request.onsuccess = () => {
        entry = request.result ?? empty
        try {
          const data = change(entry)
          if (data === undefined) return
          entry = { revision: entry.revision + 1, data }
          table.put(entry, recordKey)
        } catch (error) {
          failure = error
          transaction.abort()
        }
      }
      transaction.oncomplete = () => resolve(entry)
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('O navegador interrompeu a gravação.'))
    })
  }

  return {
    async read() {
      const db = await open()
      return new Promise<Entry<T>>((resolve, reject) => {
        const request = db.transaction(store).objectStore(store).get(recordKey)
        request.onsuccess = () => resolve(request.result ?? empty)
        request.onerror = () => reject(request.error)
      })
    },
    async write(data: T | null, expectedRevision: number) {
      const entry = await update(({ revision }) => {
        if (revision !== expectedRevision) throw new Error('Outra aba alterou seus dados. Recarregue a página antes de continuar.')
        return data
      })
      return entry.revision
    },
    update,
  }
}

export function indexedRepository(name = 'vigor-fit-v1'): LocalDataRepository {
  return indexedRecords<Snapshot>(name)
}

export function readBackup(raw: string): Snapshot {
  const data = snapshotSchema.parse(JSON.parse(raw))
  if (data.profile.demo) throw new Error('Use um backup de um perfil pessoal.')
  return data
}

export function downloadBackup(data: Snapshot) {
  const file = new Blob([JSON.stringify(data)], { type: 'application/json' })
  const url = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `vigor-fit-${new Date().toISOString().slice(0, 10)}.json`
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}

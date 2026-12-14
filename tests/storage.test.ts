import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { indexedRepository, readBackup } from '../src/storage'
import { createDemo, startDraft } from '../src/training'

function personalData() {
  const data = createDemo()
  data.profile.demo = undefined
  return data
}

test('persiste perfil, treino, cronômetro e histórico entre conexões e permite excluir', async () => {
  const data = personalData()
  data.draft = startDraft(data.plan.workouts[0], Date.now())
  data.draft.rest = { remaining: 45, total: 90, endsAt: null }
  const name = 'roundtrip-' + crypto.randomUUID()
  const repo = indexedRepository(name)
  expect(await repo.read()).toEqual({ revision: 0, data: null })
  expect(await repo.write(data, 0)).toBe(1)
  const reopened = indexedRepository(name)
  expect(await reopened.read()).toEqual({ revision: 1, data })
  await reopened.write(null, 1)
  expect(await repo.read()).toEqual({ revision: 2, data: null })
})

test('evita perda silenciosa em escritas concorrentes de abas diferentes', async () => {
  const name = 'race-' + crypto.randomUUID()
  const first = indexedRepository(name)
  const second = indexedRepository(name)
  const data = personalData()
  const results = await Promise.allSettled([first.write(data, 0), second.write(null, 0)])
  expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected'])
  const rejected = results.find((result) => result.status === 'rejected')
  expect(rejected?.reason?.message).toContain('Outra aba')
  expect((await first.read()).revision).toBe(1)
})

test('valida versões, preferências e fotos em um backup antes de gravar', () => {
  const data = personalData()
  expect(readBackup(JSON.stringify(data)).profile.name).toBe(data.profile.name)
  expect(() => readBackup(JSON.stringify(createDemo()))).toThrow()
  expect(() => readBackup(JSON.stringify({ ...data, version: 8 }))).toThrow()
  expect(() => readBackup(JSON.stringify({ ...data, profile: { ...data.profile, equipment: [] } }))).toThrow()
  expect(() => readBackup(JSON.stringify({ ...data, measures: [{ ...data.measures[0], photo: 'https://example.com/image' }] }))).toThrow()
})

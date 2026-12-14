import { describe, expect, test } from 'vitest'
import { catalog, exercisesById } from '../src/catalog'
import { createDemo, eligible, equivalent, generatePlan, progression, safeImportedSnapshot, secondsLeft, startDraft, toggleWorkoutPause } from '../src/training'
import type { Prescription, Profile, Session } from '../src/model'

const demo = createDemo()
const profile: Profile = { ...demo.profile, demo: undefined, level: 'advanced', pauseWeeks: 0,
  equipment: ['machine', 'cable', 'dumbbell', 'barbell', 'bodyweight'],
}

describe('ficha de treino', () => {
  test('respeita estoque, exclusões individuais, barras livres e músculos secundários', () => {
    const custom: Profile = { ...profile, equipment: ['machine', 'cable', 'barbell'],
      noBarbell: true, machines: ['leg-press', 'low-row', 'calf-machine', 'leg-extension'],
      excluded: ['low-row'], limitedAreas: ['glutes'], days: 2,
    }
    const plan = generatePlan(custom)
    expect(plan.workouts).toHaveLength(2)
    const ids = plan.workouts.flatMap(({ exercises }) => exercises.map(({ exerciseId }) => exerciseId))
    expect(new Set(ids)).toEqual(new Set(['calf-machine', 'leg-extension']))
    expect(ids.every((id) => eligible(exercisesById.get(id)!, custom))).toBe(true)
    expect(equivalent('barbell-squat', profile).map(({ id }) => id)).toContain('leg-press')
    expect(equivalent('barbell-squat', custom)).toEqual([])
  })

  test('considera frequência, objetivo, duração, experiência e recuperação', () => {
    const plan = generatePlan({ ...profile, goal: 'strength', days: 4, minutes: 35 })
    expect(plan.name).toBe('Superior / inferior')
    expect(plan.workouts.map(({ day }) => day)).toEqual([0, 1, 3, 4])
    expect(plan.workouts.every(({ minutes, exercises }) => minutes <= 35
      && exercises.every(({ min, rest }) => min === 5 && rest === 120))).toBe(true)
    const returning = generatePlan({ ...profile, level: 'returning', pauseWeeks: 18, days: 6, minutes: 25 })
    expect(returning.phase).toBe('Readaptação')
    expect(returning.workouts.map(({ day }) => day)).toEqual([0, 2, 4])
    expect(returning.workouts.flatMap(({ exercises }) => exercises).every(({ sets, reserve }) => sets <= 2 && reserve >= 3)).toBe(true)
  })

  test('suspende a ficha quando a pessoa informa uma condição em texto', () => {
    const plan = generatePlan({ ...profile, restrictions: 'Dor ao elevar o braço' })
    expect(plan.workouts).toEqual([])
    expect(plan.note).toContain('profissional')
  })

  test('gera resultados determinísticos e exercita padrões distintos com sessões curtas', () => {
    const custom = { ...profile, days: 3, minutes: 15 }
    expect(generatePlan(custom)).toEqual(generatePlan(custom))
    const ids = generatePlan(custom).workouts.map(({ exercises }) => exercises[0].exerciseId)
    expect(new Set(ids).size).toBe(3)
    expect(catalog.length).toBeGreaterThan(30)
  })
})

describe('progressão de cargas', () => {
  const prescription: Prescription = { exerciseId: 'leg-press', sets: 2, min: 8, max: 12, reserve: 3, rest: 90 }
  function session(date: number, kg = 20, reserve = 3, technique = true): Session {
    const workout = { id: 'a', name: 'Treino A', day: 0, exercises: [prescription], minutes: 15 }
    return { id: String(date), workout, startedAt: date - 1000, endedAt: date, elapsedMs: 1000, complete: true, skipped: [],
      sets: [1, 2].map((offset) => ({ exerciseId: 'leg-press', at: date - offset, kg, reps: 12, reserve, technique })) }
  }

  test('sugere aumento apenas após desempenho consistente com a mesma carga', () => {
    const old = session(1001)
    const last = session(1002)
    expect(progression(prescription, []).increase).toBe(false)
    expect(progression(prescription, [last]).increase).toBe(false)
    expect(progression(prescription, [old, last]).increase).toBe(true)
    expect(progression(prescription, [old, session(1002, 22)]).increase).toBe(false)
    expect(progression(prescription, [old, session(1002, 20, 2)]).increase).toBe(false)
    expect(progression(prescription, [old, session(1002, 20, 3, false)]).increase).toBe(false)
    expect(progression(prescription, [session(1001, 0), session(1002, 0)]).increase).toBe(false)
    expect(progression(prescription, [old, { ...last, sets: last.sets.slice(0, 1) }]).increase).toBe(false)
    expect(progression(prescription, [old, { ...last, complete: false }]).increase).toBe(false)
    expect(progression(prescription, [old, { ...last, skipped: ['leg-press'] }]).increase).toBe(false)
    expect(progression(prescription, [old, last, { ...session(1003), sets: [], complete: false }]).increase).toBe(false)
    expect(progression({ ...prescription, min: 10 }, [old, last]).increase).toBe(false)
  })
})

test('preserva a pausa manual do descanso e retoma somente uma pausa do treino', () => {
  const draft = startDraft(demo.plan.workouts[0], 1000)
  const manuallyPaused = { ...draft, rest: { total: 90, remaining: 60, endsAt: null } }
  expect(toggleWorkoutPause(toggleWorkoutPause(manuallyPaused, 2000), 3000).rest?.endsAt).toBeNull()
  const runningRest = { ...draft, rest: { total: 90, remaining: 90, endsAt: 91000 } }
  const paused = toggleWorkoutPause(runningRest, 31000)
  expect(paused.rest?.remaining).toBe(60)
  expect(toggleWorkoutPause(paused, 35000).rest?.endsAt).toBe(95000)
})

test('a importação corrige exercícios proibidos sem descartar séries já registradas', () => {
  const data = createDemo()
  const draft = startDraft(data.plan.workouts[0], 1000)
  const exerciseId = draft.workout.exercises[0].exerciseId
  const imported = safeImportedSnapshot({ ...data, profile: { ...data.profile, excluded: [exerciseId] },
    draft: { ...draft, sets: [{ exerciseId, at: 1100, kg: 15, reps: 8, reserve: 3, technique: true }] } })
  expect(imported.draft).toBeNull()
  expect(imported.plan.workouts.flatMap(({ exercises }) => exercises).some((item) => item.exerciseId === exerciseId)).toBe(false)
  expect(imported.sessions.find(({ id }) => id === draft.id)?.sets).toHaveLength(1)
})

test('o descanso usa um prazo real para sobreviver a aba inativa e retomada', () => {
  const draft = startDraft(demo.plan.workouts[0], 1000)
  expect(draft.runningSince).toBe(1000)
  expect(secondsLeft({ total: 90, remaining: 90, endsAt: 91000 }, 31200)).toBe(60)
  expect(secondsLeft({ total: 90, remaining: 60, endsAt: null }, 50000)).toBe(60)
  expect(secondsLeft({ total: 90, remaining: 90, endsAt: 91000 }, 112000)).toBe(0)
})

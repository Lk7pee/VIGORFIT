import { catalog, exercisesById, type Exercise } from './catalog'
import { goals, type Draft, type Muscle, type Plan, type Prescription, type Profile, type Session, type Snapshot, type Workout } from './model'

const whole: Muscle[] = ['quads', 'chest', 'back', 'hamstrings', 'glutes', 'shoulders', 'core', 'calves', 'biceps', 'triceps', 'adductors']
const upper: Muscle[] = ['chest', 'back', 'shoulders', 'triceps', 'biceps', 'core']
const lower: Muscle[] = ['quads', 'hamstrings', 'glutes', 'calves', 'core', 'adductors']
const push: Muscle[] = ['chest', 'shoulders', 'triceps', 'core']
const pull: Muscle[] = ['back', 'biceps', 'core']
const weekdays = [[], [0], [0, 3], [0, 2, 4], [0, 1, 3, 4], [0, 1, 2, 4, 5], [0, 1, 2, 3, 4, 5]]

export function eligible(item: Exercise, profile: Profile) {
  return profile.equipment.includes(item.equipment)
    && !(item.equipment === 'barbell' && profile.noBarbell)
    && !profile.excluded.includes(item.id)
    && (!(item.equipment === 'machine' || item.equipment === 'cable') || profile.machines.includes(item.id))
    && ![item.muscle, ...item.secondary].some((muscle) => profile.limitedAreas.includes(muscle))
}

export function allowedWorkout(workout: Workout, profile: Profile) {
  return !profile.restrictions && workout.exercises.every(({ exerciseId }) => {
    const item = exercisesById.get(exerciseId)
    return !!item && eligible(item, profile)
  })
}

export function safeImportedSnapshot(data: Snapshot): Snapshot {
  const draft = data.draft
  const keepDraft = draft && allowedWorkout(draft.workout, data.profile)
  const sessions = !keepDraft && draft?.sets.length && !data.sessions.some(({ id }) => id === draft.id)
    ? [...data.sessions, {
      id: draft.id, workout: draft.workout, startedAt: draft.startedAt,
      endedAt: Math.max(draft.startedAt, ...draft.sets.map(({ at }) => at)),
      sets: draft.sets, skipped: draft.skipped, elapsedMs: draft.elapsedMs, complete: false,
    }] : data.sessions
  return { ...data, draft: keepDraft ? draft : null, sessions,
    plan: data.plan.workouts.every((workout) => allowedWorkout(workout, data.profile))
      ? data.plan : generatePlan(data.profile, sessions) }
}

export function equivalent(exerciseId: string, profile: Profile, otherIds: string[] = []) {
  const original = exercisesById.get(exerciseId)
  if (!original) return []
  return catalog.filter((item) => item.id !== exerciseId && !otherIds.includes(item.id)
    && item.pattern === original.pattern && item.muscle === original.muscle && eligible(item, profile))
    .sort((a, b) => profile.equipment.indexOf(a.equipment) - profile.equipment.indexOf(b.equipment))
}

export function generatePlan(profile: Profile, history: Session[] = []): Plan {
  const now = Date.now()
  const recent = history.filter((session) => session.endedAt >= now - 28 * 86400000 && session.endedAt <= now && session.complete)
  const easyDays = new Set(recent.filter(({ sets, workout }) => sets.length === plannedSets(workout)
    && sets.every((set) => set.technique && set.reserve >= 2)).map(({ endedAt }) => new Date(endedAt).toDateString()))
  const latestCompleted = Math.max(0, ...history.filter(({ complete }) => complete).map(({ endedAt }) => endedAt))
  const resumedAfterGap = latestCompleted > 0 && Date.now() - latestCompleted >= 21 * 86400000
  const returning = profile.level === 'returning' || profile.pauseWeeks >= 4 || resumedAfterGap
  const familiarized = easyDays.size >= (profile.pauseWeeks >= 12 ? 6 : 4)
  const readapting = returning && !familiarized
  const beginner = profile.level === 'beginner' || returning
  const phase = readapting ? 'Readaptação' : beginner ? 'Base técnica' : 'Desenvolvimento'
  if (profile.restrictions) {
    return { name: 'Aguardando validação', phase, workouts: [], note: 'Você informou dor, lesão ou outra restrição. Procure um profissional habilitado para validar o treino e orientar quais movimentos evitar.' }
  }
  const days = Math.min(profile.days, readapting ? 3 : (beginner ? 4 : 6))
  const automatic = days <= 3 ? 'full' : days === 6 ? 'ppl' : 'upperLower'
  const split = readapting || (profile.split === 'ppl' && days !== 6)
    || (profile.split === 'upperLower' && days < 4) || (profile.split === 'full' && days > 3)
    ? automatic : profile.split === 'auto' ? automatic : profile.split
  const name = split === 'full' ? 'Corpo inteiro' : split === 'upperLower' ? 'Superior / inferior' : 'Empurrar / puxar / pernas'
  const candidates = catalog.filter((item) => eligible(item, profile))
  const preferredSets = readapting ? (profile.minutes <= 20 ? 1 : 2) : beginner || profile.minutes < 40 ? 2 : 3
  const heavy = profile.goal === 'strength' && !readapting && !beginner
  const [min, max] = heavy ? [5, 8] : profile.goal === 'fitness' && !readapting ? [12, 15] : [8, 12]
  const reserve = readapting || beginner || profile.age >= 65 ? 3 : 2
  const rest = heavy ? 120 : profile.age >= 65 ? 105 : 90
  const setSeconds = max * 3 + 10
  const warmup = profile.age >= 65 ? 7 : 5
  const exerciseCost = (setCount: number) => Math.ceil((setCount * setSeconds + (setCount - 1) * rest + 65) / 60)
  const sets = Array.from({ length: preferredSets }, (_, index) => preferredSets - index)
    .find((setCount) => warmup + exerciseCost(setCount) <= profile.minutes) ?? 1
  const cost = exerciseCost(sets)
  const maxExercises = Math.min(readapting ? 5 : 8, Math.floor((profile.minutes - warmup) / cost))

  const workouts = weekdays[days].flatMap((day, i): Workout[] => {
    const trainingBlock = split === 'ppl' ? [push, pull, lower][i % 3] : split === 'upperLower' ? [upper, lower][i % 2] : whole
    const focus = profile.focus
    const priorities = [...trainingBlock]
    if (split === 'full' && i % 2 === 1) {
      priorities.splice(3, 2, 'glutes', 'hamstrings')
    }
    if (split === 'full' && maxExercises < 3 && i > 0) {
      const first = priorities.shift()!
      priorities.splice(i === 2 ? 2 : 3, 0, first)
      if (i === 2) priorities.unshift(priorities.splice(priorities.indexOf('back'), 1)[0])
    }
    if (focus && priorities.includes(focus) && maxExercises >= 4 && priorities.indexOf(focus) > 2) {
      priorities.splice(priorities.indexOf(focus), 1)
      priorities.splice(3, 0, focus)
    }

    const used = new Set<string>()
    const exercises = priorities.flatMap((muscle): Prescription[] => {
      if (used.size >= maxExercises) return []
      const group = candidates.filter((item) => item.muscle === muscle && !used.has(item.pattern))
        .sort((a, b) => {
          const score = (item: Exercise) => (['push', 'pull', 'vertical', 'squat', 'hinge', 'overhead'].includes(item.pattern) ? 0 : 10)
            + profile.equipment.indexOf(item.equipment)
            + (profile.functional && item.equipment === 'bodyweight' ? -2 : 0)
          return score(a) - score(b)
        })
      const item = group[i % 2 && group.length > 1 && group[0].pattern === group[1].pattern
        && group[0].equipment === group[1].equipment ? 1 : 0]
      if (!item) return []
      used.add(item.pattern)
      return [{ exerciseId: item.id, sets, min, max, reserve, rest }]
    })
    if (!exercises.length) return []
    const label = split === 'full' ? 'Corpo inteiro' : split === 'upperLower'
      ? ['Membros superiores', 'Membros inferiores'][i % 2] : ['Empurrar', 'Puxar', 'Pernas'][i % 3]
    return [{ id: `${split}-${day}`, day, name: `${label} ${String.fromCharCode(65 + i)}`,
      minutes: warmup + cost * exercises.length, exercises }]
  })
  let note = workouts.length < days ? 'O equipamento e as exclusões disponíveis limitaram a ficha. Revise suas preferências para preencher a semana.'
    : readapting ? 'Comece com margem de esforço e técnica controlada. A fase pode avançar após sessões recentes bem toleradas.'
    : 'Ajuste a carga pela técnica e pela margem de repetições planejada.'
  if (profile.limitedAreas.length && workouts.length) note += ' Valide os movimentos com um profissional habilitado.'
  if (!workouts.length) note = 'Nenhum exercício disponível respeita suas preferências. Revise os equipamentos ou as exclusões no perfil.'
  return { name, phase, workouts, note }
}

export function progression(exercise: Prescription, sessions: Session[]) {
  const performances = [...sessions].sort((a, b) => b.endedAt - a.endedAt)
    .flatMap((session) => {
      const prescription = session.workout.exercises.find(({ exerciseId }) => exerciseId === exercise.exerciseId)
      return prescription ? [{ session, prescription, sets: session.sets.filter(({ exerciseId }) => exerciseId === exercise.exerciseId) }] : []
    })
  const last = performances.find(({ sets }) => sets.length)?.sets
  if (!last) return { previous: undefined, increase: false, message: 'Use uma carga que permita a técnica indicada e a margem de esforço planejada.' }
  const previous = last.at(-1)!
  const pair = performances.slice(0, 2)
  const increase = previous.kg > 0 && pair.length === 2 && pair[0].session.id !== pair[1].session.id && pair
    .every(({ session, prescription, sets }) => session.complete && !session.skipped.includes(exercise.exerciseId)
      && sets.length === exercise.sets && new Set(sets.map(({ at }) => at)).size === sets.length
      && ['sets', 'min', 'max', 'reserve', 'rest'].every((field) => {
        const key = field as Exclude<keyof Prescription, 'exerciseId'>
        return prescription[key] === exercise[key]
      })
      && sets.every((set) => set.at >= session.startedAt && set.at <= session.endedAt
        && set.kg === previous.kg && set.technique && set.reserve >= exercise.reserve && set.reps >= exercise.max))
  return { previous, increase, message: increase
    ? 'Você atingiu o topo da faixa em dois treinos. Se estiver recuperado, experimente o menor incremento disponível e confirme a técnica.'
    : 'Mantenha a carga se a técnica e a margem estiverem adequadas. Se precisou compensar ou ficou sem margem, considere reduzir.' }
}

export const startDraft = (workout: Workout, now = Date.now()): Draft => ({
  id: crypto.randomUUID(), workout, startedAt: now, sets: [], skipped: [], elapsedMs: 0, runningSince: now, rest: null,
})
export const elapsed = (draft: Draft, now = Date.now()) => draft.elapsedMs + (draft.runningSince === null ? 0 : Math.max(0, now - draft.runningSince))
export const secondsLeft = (rest: Draft['rest'], now = Date.now()) =>
  !rest ? 0 : rest.endsAt === null ? rest.remaining : Math.max(0, Math.ceil((rest.endsAt - now) / 1000))
export function toggleWorkoutPause(draft: Draft, now = Date.now()): Draft {
  const working = draft.runningSince !== null
  const rest = draft.rest
  const remaining = secondsLeft(rest, now)
  let nextRest = rest
  if (rest && working && rest.endsAt !== null) {
    nextRest = { ...rest, remaining, endsAt: null, pausedWithWorkout: remaining > 0 }
  } else if (rest && !working && rest.pausedWithWorkout) {
    nextRest = { ...rest, endsAt: now + remaining * 1000, pausedWithWorkout: false }
  }
  return { ...draft, elapsedMs: elapsed(draft, now), runningSince: working ? null : now, rest: nextRest }
}
export const countSets = (draft: Pick<Draft, 'sets'>, id: string) => draft.sets.filter((set) => set.exerciseId === id).length
export const completedExercises = (draft: Pick<Draft, 'sets' | 'workout'>) =>
  draft.workout.exercises.filter((item) => countSets(draft, item.exerciseId) >= item.sets).length
export const plannedSets = (workout: Workout) => workout.exercises.reduce((total, item) => total + item.sets, 0)
export const volume = (session: Pick<Session, 'sets'>) => session.sets.reduce((total, item) => total + item.kg * item.reps, 0)

export function weekStart(date = new Date()) {
  const copy = new Date(date)
  copy.setHours(0, 0, 0, 0)
  copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7))
  return copy
}
export function dayOffset(date: Date, days: number) {
  const copy = new Date(date)
  copy.setDate(copy.getDate() + days)
  return copy
}
export const dateLabel = (time: number) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(time)
export const fullDate = (time: number) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' }).format(time)
export const distanceLabel = (value: number) => new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(value)
export const clock = (seconds: number) => [Math.floor(seconds / 60), seconds % 60].map((part) => String(part).padStart(2, '0')).join(':')

export function trainingSummary(data: Snapshot, now = new Date()) {
  const start = +weekStart(now)
  const weekSessions = data.sessions.filter(({ endedAt }) => endedAt >= start && endedAt <= +now)
  const completed = new Set(weekSessions.filter(({ complete }) => complete).map(({ workout }) => workout.id))
  const tally = data.plan.workouts.filter(({ id }) => completed.has(id)).length
  const weekdays = data.plan.workouts
  const day = (now.getDay() + 6) % 7
  const upcoming = weekdays.find((item) => item.day === day && !completed.has(item.id))
    ?? weekdays.find((item) => item.day >= day && !completed.has(item.id))
    ?? weekdays.find((item) => !completed.has(item.id)) ?? weekdays[0]
  const activeDays = new Set([...data.sessions.filter((session) => session.sets.length).map((session) => session.endedAt),
    ...data.cardio.map(({ at }) => at), ...data.mobility.map(({ at }) => at)]
    .filter((at) => at <= +now).map((at) => new Date(at).toDateString()))
  let cursor = activeDays.has(now.toDateString()) ? now : dayOffset(now, -1)
  let streak = 0
  while (activeDays.has(cursor.toDateString())) {
    streak++
    cursor = dayOffset(cursor, -1)
  }
  return { tally, upcoming, completed, streak, start, weekSessions }
}

export function cardioTarget(profile: Profile) {
  if (!profile.cardio || profile.restrictions) return 0
  if (profile.level === 'returning' || profile.pauseWeeks >= 4) return Math.min(20, profile.days * 5)
  return ['fitness', 'loss'].includes(profile.goal) ? Math.min(90, profile.days * 15) : Math.min(45, profile.days * 10)
}

export function createSnapshot(profile: Profile): Snapshot {
  return { version: 1, profile, plan: generatePlan(profile), sessions: [], draft: null,
    measures: [{ id: crypto.randomUUID(), at: Date.now(), weight: profile.weight, height: profile.height }],
    cardio: [], mobility: [] }
}

export function createDemo() {
  const profile: Profile = {
    name: 'Usuário de demonstração', demo: true, age: 28, height: 178, weight: 60, goal: 'definition',
    focus: 'chest', level: 'returning', pauseWeeks: 6, days: 3, minutes: 45, shift: 'morning',
    gym: 'Selfit', equipment: ['machine', 'cable'], machines: catalog.filter((item) => ['machine', 'cable'].includes(item.equipment)).map(({ id }) => id),
    excluded: [], noBarbell: true, cardio: true, functional: false, restrictions: '', limitedAreas: [], consent: true, split: 'auto',
  }
  const data = createSnapshot(profile)
  const now = Date.now()
  const monday = +weekStart()
  const previousDays = 5 * 86400000
  data.measures = [59.1, 59.4, 59.3, 59.8, 59.7, 60].map((weight, index, values) =>
    ({ id: `demo-medida-${index}`, at: now - (values.length - 1 - index) * previousDays, weight, height: 178 }))
  data.sessions = data.plan.workouts.slice(0, 2).map((workout, index) => {
    const at = Math.max(monday, now - (2 - index) * 86400000)
    return {
      id: `demo-treino-${index}`, workout, startedAt: at - 27 * 60000, endedAt: at, elapsedMs: 27 * 60000, skipped: [], complete: true,
      sets: workout.exercises.flatMap((item, ix) => Array.from({ length: item.sets }, (_, set) => ({
        exerciseId: item.exerciseId, at: at - 500 + set, kg: [40, 20, 24, 15, 25][ix] ?? 15, reps: 10 + index,
        technique: true, reserve: 3,
      }))),
    }
  })
  data.cardio = [{ id: 'demo-cardio', at: now, type: 'walk', minutes: 10, distance: 0.8, intensity: 'light' }]
  return data
}

export const goalDescription = (profile: Profile) => goals[profile.goal]

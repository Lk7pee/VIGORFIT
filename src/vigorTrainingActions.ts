import { exercisesById } from './catalog'
import { profileSchema, type Snapshot } from './model'
import { allowedWorkout, equivalent, generatePlan, trainingSummary } from './training'
import { normalize, safetyQuestion } from './vigorContext'

type Schedule = { days?: number; minutes?: number }
type Command = { type: 'rebuild'; schedule: Schedule } | { type: 'replace'; from: string; to?: string }
type Result = { reply: string; next?: Snapshot }
const name = (value: string) => normalize(value).replace(/^(?:o|a)\s+/, '').trim()
const rebuild = /^(?:recalcul[ea]|atualiz[ea]|ajust[ea]|adapte|refac[ao])\s+(?:(?:o|a|minha|meu)\s+)?(?:treino|ficha)(?:\s+(?:com (?:meu|o) historico|com base (?:no|em meu) historico|com minhas preferencias))?$/
const schedule = /^(?:recalcul[ea]|atualiz[ea]|ajust[ea]|adapte|refac[ao]|mude)\s+(?:(?:o|a|minha|meu)\s+)?(?:treino|ficha|rotina)\s+(?:para|em)\s+(?:(\d+)\s+(?:dias?|vezes)(?:\s+por semana)?(?:\s+e\s+(\d+)\s+min(?:utos?)?(?:\s+por sessao)?)?|(\d+)\s+min(?:utos?)?(?:\s+por sessao)?)$/
const replace = /^(?:troqu[ea]|substitu[ai])\s+(.+?)\s+(?:por|pelo|pela)\s+(.+)$/

export function parseTrainingCommand(question: string): Command | undefined {
  if (question.includes('?') || safetyQuestion(question)) return
  const text = normalize(question).trim().replace(/\s+/g, ' ')
    .replace(/^(?:por favor[,]?\s+|vigor(?: ai)?,\s*)/, '').replace(/(?:(?:[, ]+por favor)?[!.]+|[, ]+por favor)$/, '')
  if (rebuild.test(text)) return { type: 'rebuild', schedule: {} }
  const frequency = text.match(schedule)
  if (frequency) {
    const [, days, pairedMinutes, minutes] = frequency
    return { type: 'rebuild', schedule: {
      days: days === undefined ? undefined : Number(days),
      minutes: pairedMinutes === undefined && minutes === undefined ? undefined : Number(pairedMinutes ?? minutes),
    } }
  }
  const exchange = text.match(replace)
  if (exchange) {
    const target = name(exchange[2])
    return { type: 'replace', from: name(exchange[1]),
      to: /^(?:(?:um|uma|outra|outro)\s+)?(?:(?:exercicio|alternativa)\s+)?(?:equivalente|similar)$/.test(target) ? undefined : target }
  }
}

function matchExercise(label: string, input: string) {
  return [label, label.split(' (')[0]].some((candidate) => name(candidate) === input)
}

export function applyTrainingCommand(data: Snapshot, command: Command): Result {
  if (data.draft) return { reply: 'Encerre a sessão em andamento antes de alterar a ficha.' }
  if (data.profile.restrictions) return { reply: 'Seu perfil registra uma restrição. Procure um profissional habilitado para revisar a ficha.' }
  if (command.type === 'rebuild') {
    const parsed = profileSchema.safeParse({ ...data.profile, days: command.schedule.days ?? data.profile.days,
      minutes: command.schedule.minutes ?? data.profile.minutes })
    if (!parsed.success) return { reply: 'Escolha de 1 a 6 dias por semana e de 15 a 120 minutos por sessão.' }
    const profile = parsed.data
    const plan = generatePlan(profile, data.sessions)
    if (!plan.workouts.length) return { reply: 'Revise os equipamentos e as exclusões do perfil para gerar uma ficha com exercícios disponíveis.' }
    return { next: { ...data, profile, plan },
      reply: `Atualizei sua ficha para ${plan.workouts.length} ${plan.workouts.length === 1 ? 'treino' : 'treinos'} por semana, com sessões de até ${profile.minutes} minutos, na fase ${plan.phase}.` }
  }

  const matches = data.plan.workouts.flatMap((workout) => workout.exercises.flatMap((entry) => {
    const exercise = exercisesById.get(entry.exerciseId)
    return exercise && matchExercise(exercise.name, command.from) ? [{ workout, exercise }] : []
  }))
  const upcoming = trainingSummary(data).upcoming
  const selected = matches.find(({ workout }) => workout.id === upcoming?.id) ?? matches[0]
  if (!selected) return { reply: 'Confira o nome do exercício na ficha e peça a troca usando esse nome.' }
  const { workout, exercise } = selected
  const alternatives = equivalent(exercise.id, data.profile, workout.exercises.map(({ exerciseId }) => exerciseId))
  const { to } = command
  const target = to ? alternatives.find(({ name }) => matchExercise(name, to)) : alternatives[0]
  if (!target) return { reply: alternatives.length
    ? `Escolha um equivalente disponível: ${alternatives.map(({ name }) => name).join(', ')}.`
    : 'Nenhuma alternativa equivalente está disponível com os equipamentos e preferências do perfil.' }
  const updated = { ...workout, exercises: workout.exercises.map((entry) => entry.exerciseId === exercise.id
    ? { ...entry, exerciseId: target.id } : entry) }
  if (!allowedWorkout(updated, data.profile)) return { reply: 'Peça para recalcular a ficha para aplicar as preferências atuais do perfil.' }
  return { next: { ...data, plan: { ...data.plan, workouts: data.plan.workouts.map((item) => item.id === workout.id ? updated : item) } },
    reply: `Troquei ${exercise.name} por ${target.name} em ${workout.name}.` }
}

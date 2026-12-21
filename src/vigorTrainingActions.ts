import { catalog, exercisesById } from './catalog'
import { profileSchema, type Snapshot } from './model'
import { allowedWorkout, eligible, equivalent, generatePlan, trainingSummary } from './training'
import { normalize, safetyQuestion } from './vigorContext'

type Schedule = { days?: number; minutes?: number }
type EquipmentPreference = { avoidDumbbells: boolean; prioritizeMachines: boolean }
type Command = { type: 'rebuild'; schedule: Schedule } | { type: 'replace'; from: string; to?: string }
  | { type: 'equipment'; preference: EquipmentPreference }
type Result = { reply: string; next?: Snapshot }
const name = (value: string) => normalize(value).replace(/^(?:o|a)\s+/, '').trim()
const rebuild = /^(?:recalcul[ea]|atualiz[ea]|ajust[ea]|adapte|refac[ao])\s+(?:(?:o|a|minha|meu)\s+)?(?:treino|ficha)(?:\s+(?:com (?:meu|o) historico|com base (?:no|em meu) historico|com minhas preferencias))?$/
const schedule = /^(?:recalcul[ea]|atualiz[ea]|ajust[ea]|adapte|refac[ao]|mude)\s+(?:(?:o|a|minha|meu)\s+)?(?:treino|ficha|rotina)\s+(?:para|em)\s+(?:(\d+)\s+(?:dias?|vezes)(?:\s+por semana)?(?:\s+e\s+(\d+)\s+min(?:utos?)?(?:\s+por sessao)?)?|(\d+)\s+min(?:utos?)?(?:\s+por sessao)?)$/
const replace = /^(?:troqu[ea]|substitu[ai])\s+(.+?)\s+(?:por|pelo|pela)\s+(.+)$/

export function equipmentPreference(question: string): EquipmentPreference | undefined {
  const text = normalize(question)
  const avoidDumbbells = /\b(?:evit(?:e|ar)|sem|nao (?:use|usar|quero|utilize|utilizar|coloque)|retir(?:e|ar)|remov(?:a|er))\b[^.!?]{0,45}\bhalter(?:es|s)?\b/.test(text)
    && !/\bnao\s+(?:quero\s+)?(?:evit(?:e|ar)|retir(?:e|ar)|remov(?:a|er))\b[^.!?]{0,45}\bhalter(?:es|s)?\b/.test(text)
    && !/\bnao\s+(?:quero|pretendo)\b[^.!?]{0,40}\b(?:sem|parar de usar|deixar de usar)\b[^.!?]{0,20}\bhalter(?:es|s)?\b/.test(text)
  const prioritizeMachines = /\b(?:prioriz(?:e|ar|o)|prefir(?:a|o)|foqu(?:e|em)|foc(?:ar|o))\b[^.!?]{0,35}\bmaquinas?\b/.test(text)
    && !/\bnao\s+(?:quero\s+)?(?:prioriz(?:e|ar|o)|prefir(?:a|o)|foqu(?:e|em)|foc(?:ar|o))\b[^.!?]{0,35}\bmaquinas?\b/.test(text)
  if (avoidDumbbells || prioritizeMachines) return { avoidDumbbells, prioritizeMachines }
}

export function parseTrainingCommand(question: string): Command | undefined {
  if (safetyQuestion(question)) return
  const text = normalize(question).trim().replace(/\s+/g, ' ')
    .replace(/^(?:por favor[,]?\s+|vigor(?: ai)?,\s*)/, '').replace(/(?:(?:[, ]+por favor)?[!.]+|[, ]+por favor)$/, '')
  const preference = equipmentPreference(text)
  const asksForInformation = /^(?:(?:voce|vc)\s+)?(?:gostaria de|quero|pode(?:ria)?(?: me)?)\s+(?:saber|entender|explicar|dizer|informar)\b/.test(text)
  if (preference && !asksForInformation && /^(?:gostaria|quero|prefiro|pode|poderia|(?:voce|vc) pode|evite|sem|priorize|foque|sempre|nao (?:use|quero|utilize)|troque|substitua|retire|remova|ajuste|atualize)\b/.test(text)) {
    return { type: 'equipment', preference }
  }
  if (question.includes('?')) return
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
  if (command.type === 'equipment') {
    const { avoidDumbbells, prioritizeMachines } = command.preference
    let available = data.profile.equipment.filter((item) => !avoidDumbbells || item !== 'dumbbell')
    if (prioritizeMachines) {
      if (!available.includes('machine') || !catalog.some((item) => item.equipment === 'machine' && eligible(item, data.profile))) {
        return { reply: 'Informe as máquinas disponíveis no seu perfil para que eu possa priorizá-las na ficha.' }
      }
      available = ['machine', ...available.filter((item) => item !== 'machine')]
    }
    const parsed = profileSchema.safeParse({ ...data.profile, equipment: available })
    if (!parsed.success) return { reply: 'Cadastre outro equipamento disponível no perfil antes de retirar os halteres.' }
    const profile = parsed.data
    const plan = generatePlan(profile, data.sessions)
    if (!plan.workouts.length) return { reply: 'Não encontrei um treino compatível. Revise os equipamentos e as exclusões do perfil.' }
    const changes = [avoidDumbbells && 'Retirei os halteres.', prioritizeMachines && 'Priorizei as máquinas disponíveis.'].filter(Boolean)
    return { next: { ...data, profile, plan }, reply: `Atualizei suas preferências e a ficha. ${changes.join(' ')}` }
  }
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

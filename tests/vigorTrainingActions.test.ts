import { expect, test } from 'vitest'
import { allowedWorkout, createDemo, startDraft } from '../src/training'
import { applyTrainingCommand, parseTrainingCommand } from '../src/vigorTrainingActions'
import { exercisesById } from '../src/catalog'

test('recalcula a ficha com disponibilidade nova e mantém o histórico e as preferências', () => {
  const data = createDemo()
  const result = applyTrainingCommand(data, parseTrainingCommand('Ajuste meu treino para 2 dias por semana e 30 minutos')!)
  expect(result.next?.profile).toEqual({ ...data.profile, days: 2, minutes: 30 })
  expect(result.next?.plan.workouts).toHaveLength(2)
  expect(result.next?.plan.workouts.every((workout) => workout.minutes <= 30 && allowedWorkout(workout, result.next!.profile))).toBe(true)
  expect(result.next?.sessions).toBe(data.sessions)
  expect(result.next?.measures).toBe(data.measures)
})

test('aplica um equivalente permitido na próxima ficha e preserva séries, repetições e descanso', () => {
  const data = createDemo()
  const result = applyTrainingCommand(data, parseTrainingCommand('Troque o Leg press por Agachamento hack')!)
  const changed = result.next!.plan.workouts.find((workout, index) => workout !== data.plan.workouts[index])!
  const previous = data.plan.workouts.find(({ id }) => id === changed.id)!
  expect(changed.exercises.find(({ exerciseId }) => exerciseId === 'hack'))
    .toEqual({ ...previous.exercises.find(({ exerciseId }) => exerciseId === 'leg-press'), exerciseId: 'hack' })
  expect(previous.exercises.some(({ exerciseId }) => exerciseId === 'hack')).toBe(false)
  expect(result.next?.sessions).toBe(data.sessions)
})

test('perguntas, restrições, sessão em andamento e opções fora do perfil não alteram a ficha', () => {
  expect(parseTrainingCommand('Posso trocar Leg press por Agachamento hack?')).toBeUndefined()
  expect(parseTrainingCommand('Troque o Leg press por Agachamento hack porque sinto dor')).toBeUndefined()
  const data = createDemo()
  const command = parseTrainingCommand('Recalcule meu treino')!
  expect(applyTrainingCommand({ ...data, draft: startDraft(data.plan.workouts[0]) }, command).next).toBeUndefined()
  expect(applyTrainingCommand({ ...data, profile: { ...data.profile, restrictions: 'Dor no joelho' } }, command).next).toBeUndefined()
  const excluded = { ...data, profile: { ...data.profile, excluded: [...data.profile.excluded, 'hack'] } }
  expect(applyTrainingCommand(excluded, parseTrainingCommand('Troque Leg press por Agachamento hack')!).next).toBeUndefined()
  expect(applyTrainingCommand(data, parseTrainingCommand('Ajuste meu treino para 9 dias')!).next).toBeUndefined()
})

test('interpreta o pedido natural da captura e salva a preferência para as próximas fichas', () => {
  const demo = createDemo()
  const data = { ...demo, profile: { ...demo.profile, equipment: ['dumbbell', 'machine', 'cable'] as const } }
  const snapshot = { ...data, profile: { ...data.profile, equipment: [...data.profile.equipment] } }
  const command = parseTrainingCommand('Gostaria que substituísse alguns treinos evite colocar com Halters sempre foque mais em máquinas')
  expect(command).toEqual({ type: 'equipment', preference: { avoidDumbbells: true, prioritizeMachines: true } })
  const result = applyTrainingCommand(snapshot, command!)
  expect(result.reply).toContain('Retirei os halteres. Priorizei as máquinas')
  expect(result.next?.profile.equipment).toEqual(['machine', 'cable'])
  expect(result.next?.profile.machines).toEqual(snapshot.profile.machines)
  expect(result.next?.profile.excluded).toEqual(snapshot.profile.excluded)
  expect(result.next?.sessions).toBe(snapshot.sessions)
  expect(result.next?.plan.workouts).toHaveLength(snapshot.plan.workouts.length)
  const exercises = result.next!.plan.workouts.flatMap(({ exercises }) => exercises)
  expect(exercises.every(({ exerciseId }) => exercisesById.get(exerciseId)?.equipment !== 'dumbbell')).toBe(true)
  expect(exercises.some(({ exerciseId }) => exercisesById.get(exerciseId)?.equipment === 'machine')).toBe(true)
})

test('não ativa máquinas sem estoque cadastrado e não altera preferências em perguntas informativas', () => {
  const data = createDemo()
  const command = parseTrainingCommand('Evite halteres e priorize máquinas')!
  expect(applyTrainingCommand({ ...data, profile: { ...data.profile, equipment: ['dumbbell'], machines: [] } }, command).next)
    .toBeUndefined()
  expect(parseTrainingCommand('Gostaria de saber como evitar halteres')).toBeUndefined()
  expect(parseTrainingCommand('Você pode me explicar como priorizar máquinas?')).toBeUndefined()
  expect(parseTrainingCommand('Quero manter meu treino, não quero retirar os halteres')).toBeUndefined()
  expect(parseTrainingCommand('Não quero ficar sem halteres')).toBeUndefined()
})

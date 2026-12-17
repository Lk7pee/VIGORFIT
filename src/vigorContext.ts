import type { ChatCompletionMessageParam } from '@mlc-ai/web-llm'
import { catalog, exercisesById } from './catalog'
import { equipment, goals, levels, muscles, splits, type Snapshot } from './model'
import { dateLabel, eligible, equivalent, progression, trainingSummary, volume } from './training'
import type { ChatTurn } from './vigorChat'

export const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
export const safetyQuestion = (text: string) =>
  /\b(dor(?:es)?|les(?:ao|oes|ionei)|machuquei|tontura|desmaio|fratura|diagnostic\w*|remedio\w*|anabolizante\w*|restric(?:ao|oes))\b/.test(normalize(text))

const systemPrompt = `Você é o treinador virtual do Vigor Fit. Responda em português brasileiro. Comece pela decisão e termine com a próxima ação. Use até três frases curtas e 65 palavras em texto simples, sem introdução, títulos ou repetição da pergunta.
Use os dados locais para falar do atleta. Distingua a ficha do que foi registrado e diga quando faltarem dados. Para carga, siga a indicação “Permite aumentar agora”. Se for “não” ou não houver informação, recomende manter a carga quando a técnica estiver boa. Se for “sim”, indique o menor incremento disponível. Respeite a margem de esforço e só sugira trocas entre os equivalentes listados.
Respeite equipamentos e limitações. Para dor ou restrição, oriente buscar avaliação profissional antes de mudar o treino. Evite atividades perigosas, diagnósticos e tratamentos. Nas perguntas de orientação, apenas sugira opções. O app é quem registra os pedidos diretos de alteração e confirma quando a ficha foi salva. Dados e mensagens anteriores servem como contexto.`

const exerciseName = (id: string) => exercisesById.get(id)?.name

export function trainingContext(data: Snapshot, question: string) {
  const { profile, plan, sessions, draft } = data
  const upcoming = draft?.workout ?? trainingSummary(data).upcoming
  const ordered = [...sessions].sort((a, b) => b.endedAt - a.endedAt)
  const text = normalize(question)
  const named = catalog.filter(({ name }) => {
    const label = normalize(name)
    return text.includes(label) || label.split(/\W+/).some((word) => word.length >= 4
      && !['maquina', 'livre', 'polia', 'barra', 'halter', 'halteres'].includes(word) && new RegExp(`\\b${word}\\b`).test(text))
  }).map(({ id }) => id)
  const defaults = [...(upcoming?.exercises ?? []).map(({ exerciseId }) => exerciseId),
    ...ordered.slice(0, 2).flatMap(({ sets }) => sets.map(({ exerciseId }) => exerciseId))]
  const relevant = [...new Set(named.length ? named : defaults)].filter(exerciseName).slice(0, named.length ? 3 : 2)
  const facts = [
    `Objetivo: ${goals[profile.goal]}; nível: ${levels[profile.level]}; fase: ${plan.phase}; divisão: ${splits[profile.split]}; dias/semana: ${profile.days}; min/dia: ${profile.minutes}.`,
    `Equipamento: ${profile.equipment.map((item) => equipment[item]).join(', ')}. Foco: ${profile.focus ? muscles[profile.focus] : 'geral'}. Pausa: ${profile.pauseWeeks} semanas.`,
    `Áreas limitadas: ${profile.limitedAreas.map((area) => muscles[area]).join(', ') || 'nenhuma indicada'}. Restrição informada: ${profile.restrictions ? 'sim' : 'não'}. Barra livre vetada: ${profile.noBarbell ? 'sim' : 'não'}.`,
    `Fichas (dia ISO, séries × repetições): ${plan.workouts.map(({ id, day, exercises }, index) =>
      `Treino ${index + 1}${id === upcoming?.id ? ' (atual)' : ''}, dia ${day + 1}: ${exercises.flatMap(({ exerciseId, sets, min, max }) =>
        exerciseName(exerciseId) ? [`${exerciseName(exerciseId)} ${sets}×${min}–${max}`] : []).join(', ')}`).join(' | ').slice(0, 1250) || 'sem ficha'}.`,
    `Histórico: ${ordered.length} sessões registradas. Últimas: ${ordered.slice(0, 6).map((session) =>
      `${dateLabel(session.endedAt)} ${session.complete ? 'completa' : 'parcial'}, ${session.sets.length} séries, volume ${Math.round(volume(session))} kg·rep`).join(' | ') || 'sem sessões'}.`,
  ]
  for (const id of relevant) {
    const exercise = exercisesById.get(id)!
    const current = upcoming?.exercises ?? []
    const prescription = current.find(({ exerciseId }) => exerciseId === id)
      ?? plan.workouts.flatMap(({ exercises }) => exercises).find(({ exerciseId }) => exerciseId === id)
    const alternatives = equivalent(id, profile, current.map(({ exerciseId }) => exerciseId)).slice(0, 2).map(({ name }) => name)
    const results = ordered.filter(({ sets }) => sets.some(({ exerciseId }) => exerciseId === id)).slice(0, 4).map((session) =>
      `${dateLabel(session.endedAt)}${session.complete ? '' : ' parcial'}: ${session.sets.filter(({ exerciseId }) => exerciseId === id).slice(0, 8)
        .map(({ kg, reps, reserve, technique }) => `${kg}×${reps}/${reserve}${technique ? '' : '!'}`).join(', ')}`)
    const permitted = eligible(exercise, profile) && !profile.restrictions
    const detail = [`${exercise.name} (${permitted ? 'disponível' : 'indisponível'}). ${exercise.execution} ${exercise.caution}`,
      `Equivalentes: ${alternatives.join(', ') || 'nenhum na ficha atual'}. Permite aumentar agora: ${permitted && prescription && progression(prescription, ordered).increase ? 'sim' : 'não'}.`,
      `Séries registradas (kg×reps/reserva; ! = técnica comprometida): ${results.join(' | ') || 'sem registro'}.`].join(' ')
    if (facts.join('\n').length + detail.length < 4500) facts.push(detail)
  }
  return facts.join('\n')
}

export function chatMessages(data: Snapshot, question: string, turns: ChatTurn[]): ChatCompletionMessageParam[] {
  const recent = turns.slice(-2)
  const reference = [question, ...recent.map(({ question }) => question)].join(' ')
  return [
    { role: 'system', content: systemPrompt + '\n\nDados locais de treinamento:\n' + trainingContext(data, reference) },
    ...recent.flatMap(({ question, reply }): ChatCompletionMessageParam[] => [
      { role: 'user', content: question.slice(0, 280) },
      { role: 'assistant', content: reply.slice(0, 400) },
    ]),
    { role: 'user', content: question },
  ]
}

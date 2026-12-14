import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Send, Sparkles } from 'lucide-react'
import { exercisesById } from './catalog'
import type { RecommendationService } from './model'
import type { Snapshot } from './model'
import { equivalent, progression, trainingSummary } from './training'
import { PageTitle } from './ui'

const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const prompts = [
  'Hoje estou cansado. Posso adaptar o treino?', 'Qual exercício posso substituir?',
  'Quando devo aumentar a carga?', 'Como treinar pernas duas vezes por semana?', 'Como retornar após uma pausa?',
]

export const localRecommendations: RecommendationService = {
  reply(question, data) {
    const text = normalize(question)
    const workout = data.draft?.workout ?? trainingSummary(data).upcoming
    const planned = workout?.exercises ?? []
    if (data.profile.restrictions || /\b(dor|lesao|machuquei|tontura|restricao)\b/.test(text)) {
      return 'Se houver dor ou outra limitação, interrompa o movimento que a provoca e procure um profissional habilitado para avaliar o retorno. Você pode atualizar suas restrições no perfil.'
    }
    if (/cans|fadig|exaus/.test(text)) {
      return workout ? `Hoje você tem ${workout.name}. Se o cansaço estiver acima do habitual, adie a sessão ou reduza séries e carga. Mantenha a amplitude em que consegue controlar o movimento e registre o esforço após cada série.`
        : 'Considere adiar a sessão se o cansaço estiver acima do habitual e retome conforme sua recuperação.'
    }
    if (/substit|gosto|alternativ|troca|lugar/.test(text)) {
      const named = planned.find(({ exerciseId }) => text.includes(normalize(exercisesById.get(exerciseId)?.name ?? exerciseId)))
      const entry = named ?? planned.find(({ exerciseId }) => equivalent(exerciseId, data.profile, planned.map((item) => item.exerciseId)).length > 0)
      if (!entry) return 'Não encontrei um equivalente para a ficha atual. Confira os equipamentos da sua unidade ou abra a biblioteca no painel de treinos.'
      const alternate = equivalent(entry.exerciseId, data.profile, planned.map((item) => item.exerciseId))[0]
      return alternate ? `${alternate.name} trabalha o mesmo grupo e padrão de ${exercisesById.get(entry.exerciseId)?.name}. Abra esse exercício na ficha para confirmar a troca.`
        : 'Nenhuma alternativa equivalente está disponível para esse exercício com as preferências atuais.'
    }
    if (/carga|levant|peso|progre/.test(text)) {
      const results = planned.map((item) => ({ item, advice: progression(item, data.sessions) }))
      const match = results.find(({ item }) => text.includes(normalize(exercisesById.get(item.exerciseId)?.name ?? item.exerciseId)))
        ?? results.find(({ advice }) => advice.increase) ?? results.find(({ advice }) => advice.previous)
      return match ? `${exercisesById.get(match.item.exerciseId)?.name}: ${match.advice.message}`
        : 'Registre carga, repetições, técnica e margem de esforço. O Vigor Fit precisa de duas sessões comparáveis no topo da faixa para sugerir um incremento.'
    }
    if (/perna|duas vezes/.test(text)) {
      return data.profile.days >= 2
        ? 'Distribua as sessões de pernas em dias separados. A divisão Corpo inteiro ou Superior / inferior pode distribuir o trabalho de pernas por dois dias, conforme a disponibilidade e a fase. Confira a programação antes de mudar a divisão.'
        : 'Seu perfil tem um dia disponível por semana. Atualize a disponibilidade para planejar duas sessões em dias separados.'
    }
    if (/retorn|volta|pausa|sem trein/.test(text)) {
      return `Sua fase atual é ${data.plan.phase}. Depois de uma pausa, volte com séries leves, margem para mais repetições e espaço para recuperação. Registre o tempo de afastamento no perfil para recalcular a ficha.`
    }
    return 'Posso consultar sua ficha e seu histórico para sugerir adaptações por cansaço, equivalentes permitidos, progressão de carga ou retorno após uma pausa. O que você gostaria de ajustar?'
  },
}

export function Recommend({ data, service = localRecommendations }: { data: Snapshot; service?: RecommendationService }) {
  const [field, setField] = useState('')
  const [messages, setMessages] = useState<{ question: string; reply: string }[]>([])
  const [loading, setLoading] = useState(false)
  async function send(question: string) {
    const text = question.trim()
    if (!text || loading) return
    setField('')
    setLoading(true)
    try {
      const reply = await service.reply(text, data)
      setMessages((history) => [...history, { question: text, reply }])
    } finally { setLoading(false) }
  }
  function submit(event: FormEvent) { event.preventDefault(); void send(field) }
  return <>
    <PageTitle title="Vigor AI" subtitle="Consulte recomendações locais com base na sua ficha e no seu histórico." />
    <section className="panel form-panel ai-panel">
      <div className="ai-intro"><span className="tile-icon violet"><Sparkles size={22} /></span><div><h2>Como posso ajudar com seu treino?</h2>
        <p className="muted">As respostas usam regras de treinamento e funcionam offline. Para validar um treino com limitações, fale com um profissional habilitado.</p></div></div>
      <div className="actions prompts">{prompts.map((prompt) => <button key={prompt} className="button outline" disabled={loading} onClick={() => void send(prompt)}>{prompt}</button>)}</div>
      <div className="messages" role="log" aria-live="polite">{messages.map((message, index) => <div className="exchange" key={index}>
        <p className="bubble user">{message.question}</p><p className="bubble">{message.reply}</p></div>)}</div>
      <form className="chat-form" onSubmit={submit}><label className="sr-only" htmlFor="question">Sua pergunta</label>
        <input id="question" maxLength={400} placeholder="Escreva sua pergunta sobre o treino…" value={field} onChange={(event) => setField(event.target.value)} />
        <button className="button primary" type="submit" disabled={!field.trim() || loading} aria-label="Enviar pergunta"><Send size={18} /></button></form>
      <Link className="text-link" to="/treinos">Abrir programação</Link>
    </section>
  </>
}

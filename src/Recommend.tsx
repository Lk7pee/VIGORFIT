import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Send, Sparkles, Trash2 } from 'lucide-react'
import { exercisesById } from './catalog'
import type { RecommendationService } from './model'
import type { Snapshot } from './model'
import { equivalent, progression, trainingSummary } from './training'
import { PageTitle } from './ui'
import { chatRepository, messagesLeft, type ChatTurn } from './vigorChat'
import { chatMessages, normalize, safetyQuestion } from './vigorContext'
import { browserCanUseModel, models, type EngineStatus, type VigorEngine } from './vigorEngine'
import type { Save } from './ProfilePage'
import { applyTrainingCommand, equipmentPreference, parseTrainingCommand } from './vigorTrainingActions'

const prompts = [
  'Como está minha evolução recente?', 'Qual exercício posso substituir?',
  'Quando devo aumentar a carga?', 'Recalcule meu treino',
]

export const localRecommendations: RecommendationService = {
  reply(question, data) {
    const text = normalize(question)
    const workout = data.draft?.workout ?? trainingSummary(data).upcoming
    const planned = workout?.exercises ?? []
    if (data.profile.restrictions || safetyQuestion(text)) {
      return 'Se houver dor ou outra limitação, interrompa o movimento que a provoca e procure um profissional habilitado para avaliar o retorno. Você pode atualizar suas restrições no perfil.'
    }
    const preference = equipmentPreference(question)
    if (preference) {
      return 'Posso aplicar essa preferência na ficha. Envie um pedido direto, como “Evite halteres e priorize máquinas”.'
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

const fallbackLabels = {
  unsupported: 'O WebGPU compatível está indisponível neste navegador ou dispositivo.',
  hardware: 'A GPU não conseguiu carregar o modelo.',
  storage: 'O navegador está com pouco espaço para guardar o modelo. Libere espaço para tentar novamente.',
  network: 'O download está indisponível ou foi interrompido. Confira a conexão e tente novamente.',
  offline: 'Conecte-se à internet para baixar os arquivos do modelo.',
  cancelled: 'A operação foi cancelada.',
  engine: 'O modelo encontrou um erro. Você pode tentar inicializá-lo novamente.',
  'cache-miss': 'Prepare a IA para usar o modelo neste navegador.',
}

const turnLabels = { ai: 'IA local', rules: 'Regras de treino', plan: 'Ficha de treino' }

export function Recommend({ data, save, engine, scope, owner, limit }: {
  data: Snapshot; save: Save; engine: VigorEngine; scope: string; owner: string; limit: number
}) {
  const modelKey = 'vigor-fit-ai:model:' + scope
  const repository = useMemo(() => chatRepository(scope, owner), [scope, owner])
  const [field, setField] = useState('')
  const [history, setHistory] = useState<Awaited<ReturnType<typeof repository.read>>>()
  const [status, setStatus] = useState<EngineStatus>(() => engine.status.type === 'idle' && !browserCanUseModel()
    ? { type: 'rules', reason: 'unsupported' } : engine.status)
  const [pending, setPending] = useState<ChatTurn>()
  const [loading, setLoading] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const operation = useRef<AbortController | null>(null)
  const log = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const remaining = history ? messagesLeft(history, limit) : 0
  const canSend = !!history && remaining > 0 && !loading
  const preparing = status.type === 'checking' || status.type === 'alternate' || status.type === 'loading'

  useEffect(() => {
    let alive = true
    const refresh = async (initial = false) => {
      try {
        const state = await repository.read()
        if (alive && (initial || !operation.current)) { setHistory(state); setError('') }
      } catch {
        if (alive) setError('O histórico local está indisponível. Verifique se o navegador permite o armazenamento.')
      }
    }
    void refresh(true)
    const sync = () => void refresh()
    const timer = window.setInterval(sync, 60_000)
    window.addEventListener('focus', sync)
    return () => {
      alive = false
      operation.current?.abort()
      operation.current = null
      window.clearInterval(timer)
      window.removeEventListener('focus', sync)
    }
  }, [repository, reload])

  useEffect(() => {
    if (engine.status.type !== 'idle' || !browserCanUseModel() || operation.current) return
    let preferred
    try { preferred = models.find(({ id }) => id === localStorage.getItem(modelKey)) } catch { return }
    if (!preferred) return
    const control = new AbortController()
    operation.current = control
    setLoading(true)
    const update = (next: EngineStatus) => { if (!control.signal.aborted) setStatus(next) }
    void engine.prepare(control.signal, update, false, preferred.id).finally(() => {
      if (operation.current === control) {
        operation.current = null
        setLoading(false)
      }
    })
    return () => control.abort()
  }, [engine, modelKey])

  useEffect(() => {
    if (status.type !== 'ready') return
    try {
      if (localStorage.getItem(modelKey) === status.model.id) return
      localStorage.setItem(modelKey, status.model.id)
    } catch { return }
    void navigator.storage?.persist?.().catch(() => undefined)
  }, [modelKey, status])

  useEffect(() => {
    const node = log.current
    if (node && atBottom.current) node.scrollTop = node.scrollHeight
  }, [history?.turns.length, pending])

  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (operation.current) return
    const control = new AbortController()
    operation.current = control
    setLoading(true)
    setError('')
    try {
      await action(control.signal)
    } catch {
      if (operation.current === control) setError('Não foi possível salvar ou ler a conversa. Tente novamente.')
    } finally {
      if (operation.current === control) {
        operation.current = null
        setPending(undefined)
        setLoading(false)
      }
    }
  }

  function send(question: string) {
    const text = question.trim()
    if (!text || !canSend) return
    void run(async (signal) => {
      const { accepted, state } = await repository.reserve(limit)
      if (!operation.current) return
      setHistory(state)
      if (!accepted) return
      setField('')
      setConfirmClear(false)
      atBottom.current = true
      let turn: ChatTurn = { question: text, reply: '', mode: 'rules' }
      setPending(turn)
      const command = parseTrainingCommand(text)
      if (command) {
        let change: ReturnType<typeof applyTrainingCommand> | undefined
        const applied = await save((latest) => {
          change = applyTrainingCommand(latest, command)
          return change.next
        })
        turn = { question: text, mode: 'plan', reply: change && (applied || !change.next) ? change.reply
          : 'A ficha não foi salva. Tente novamente.' }
      } else if (!safetyQuestion(text) && !data.profile.restrictions && !equipmentPreference(text)) {
        const next = await engine.prepare(signal, setStatus)
        if (next.type === 'ready') {
          try {
            const reply = await engine.generate(chatMessages(data, text, state.turns), signal, (piece) => {
              if (operation.current) setPending({ question: text, reply: piece, mode: 'ai' })
            })
            turn = { question: text, reply, mode: 'ai' }
          } catch { if (operation.current) setStatus(engine.status) }
        }
      }
      if (turn.mode === 'rules') turn.reply = await localRecommendations.reply(text, data)
      const saved = await repository.append(state.epoch, turn)
      if (operation.current) setHistory(saved)
    })
  }

  function submit(event: FormEvent) { event.preventDefault(); send(field) }
  return <>
    <PageTitle title="Vigor AI" subtitle="Seu treinador virtual para entender a ficha, acompanhar a evolução e planejar o próximo treino." />
    <section className="panel form-panel ai-panel">
      <div className="ai-intro"><span className="tile-icon violet"><Sparkles size={22} /></span><div><h2>Como posso ajudar com seu treino?</h2>
        <p className="muted">Pergunte sobre seu treino ou peça uma alteração na ficha. As mensagens ficam neste navegador.</p></div></div>
      <div className="ai-status">
        <div role="status">
          {status.type === 'idle' && <><strong>IA local</strong><p>A primeira preparação usa internet. Depois, o mesmo navegador reutiliza o modelo guardado.</p></>}
          {status.type === 'ready' && <strong>IA local pronta · {status.model.label}</strong>}
          {status.type === 'rules' && <><strong>Modo de contingência · regras de treino</strong><p>{fallbackLabels[status.reason]}</p></>}
          {status.type === 'checking' && <strong>Verificando dispositivo e cache</strong>}
          {status.type === 'alternate' && <strong>Tentando o modelo mais leve · {status.model.label}</strong>}
          {status.type === 'loading' && <strong>{status.phase === 'download' ? 'Baixando' : 'Inicializando'} {status.model.label}</strong>}
        </div>
        {status.type === 'idle' && <button className="button outline" disabled={loading}
          onClick={() => void run(async (signal) => { await engine.prepare(signal, setStatus) })}>Preparar IA neste dispositivo</button>}
        {status.type === 'loading' && <progress aria-label="Progresso do modelo" max={100} value={status.value || undefined} />}
        {preparing && <button className="button outline" onClick={() => operation.current?.abort()}>Cancelar carregamento</button>}
        {status.type === 'rules' && status.reason !== 'unsupported' && <button className="button outline" disabled={loading}
          onClick={() => void run(async (signal) => { await engine.prepare(signal, setStatus, true) })}>Tentar carregar a IA novamente</button>}
      </div>
      {error && <div className="notice error" role="alert">{error} {!history && <button className="button outline" disabled={loading} onClick={() => setReload((value) => value + 1)}>Reabrir histórico</button>}</div>}
      <div className="actions prompts">{prompts.map((prompt) => <button key={prompt} className="button outline" disabled={!canSend} onClick={() => send(prompt)}>{prompt}</button>)}</div>
      <div className="messages" ref={log} onScroll={(event) => {
        const node = event.currentTarget
        atBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 40
      }}>
        <div className="chat-log" role="log" aria-label="Conversa com Vigor AI">{history?.turns.map((turn, index) => <div className="exchange" key={index}>
          <p className="bubble user">{turn.question}</p>
          <div className="bubble"><small>{turnLabels[turn.mode]}</small><p>{turn.reply}</p></div>
        </div>)}</div>
        {pending && <div className="exchange">
          <p className="bubble user">{pending.question}</p>
          <div className="bubble">{pending.reply
            ? <><small>IA local</small><p>{pending.reply}</p></>
            : <p role="status">{preparing ? 'Preparando o modelo…' : 'Preparando a resposta…'}</p>}</div>
        </div>}
      </div>
      <form className="chat-form" onSubmit={submit}>
        <label className="sr-only" htmlFor="question">Sua pergunta</label>
        <input id="question" maxLength={400} placeholder="Escreva sua pergunta sobre o treino…" value={field}
          onChange={(event) => setField(event.target.value)} disabled={!history || remaining === 0} />
        <button className="button primary" type="submit" disabled={!field.trim() || !canSend} aria-label="Enviar pergunta"><Send size={18} /></button>
      </form>
      <div className="ai-footer">
        <small className="muted" aria-live="polite">{history ? (remaining
          ? `${remaining} de ${limit} mensagens disponíveis hoje` : 'Limite diário atingido. Volte amanhã.') : 'Carregando histórico local…'}</small>
        <Link className="text-link" to="/treinos">Abrir programação</Link>
        {!!history?.turns.length && <button className="button outline" disabled={loading} onClick={() => setConfirmClear(true)}>
          <Trash2 size={16} />Limpar conversa</button>}
      </div>
      {confirmClear && <div className="actions ai-clear">
        <span>Apagar o histórico desta conversa neste navegador?</span>
        <button className="button danger" disabled={loading} onClick={() => void run(async () => {
          setHistory(await repository.clear())
          setConfirmClear(false)
        })}>Apagar histórico</button>
        <button className="button outline" onClick={() => setConfirmClear(false)}>Manter conversa</button>
      </div>}
    </section>
  </>
}

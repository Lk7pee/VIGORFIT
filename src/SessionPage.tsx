import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowRight, Bell, Check, Clock3, Dumbbell, Flag, Pause, Play, Plus, SkipForward } from 'lucide-react'
import { exercisesById } from './catalog'
import { equipment, muscles, type Draft, type Prescription, type Session, type Snapshot } from './model'
import type { Save } from './ProfilePage'
import { allowedWorkout, clock, completedExercises, countSets, distanceLabel, elapsed, plannedSets, progression, secondsLeft, toggleWorkoutPause, volume } from './training'
import { Back, Empty, PageTitle, Ring } from './ui'
import { ExerciseNotes } from './Workouts'

function RestTimer({ draft, change, now }: { draft: Draft; change(next: Draft): Promise<boolean>; now: number }) {
  const rest = draft.rest
  const remaining = secondsLeft(rest, now)
  if (!rest) return null
  const switchTimer = () => change({ ...draft, rest: { ...rest, remaining, pausedWithWorkout: false, endsAt: rest.endsAt === null ? Date.now() + remaining * 1000 : null } })
  function addTime() {
    const add = Math.min(15, 86400 - rest!.total)
    void change({ ...draft, rest: { ...rest!, remaining: remaining + add, total: rest!.total + add,
      endsAt: rest!.endsAt === null ? null : Date.now() + (remaining + add) * 1000 } })
  }
  return <section className="rest-card">
    <div className="rest-top"><Bell size={18} /><h3>{remaining ? 'Descanso entre séries' : 'Descanso concluído'}</h3>
      <strong className="mono" aria-label={`${remaining} segundos restantes`}>{clock(remaining)}</strong></div>
    <progress max={rest.total} value={rest.total - remaining} aria-label="Andamento do descanso" />
    {remaining > 0 ? <div className="actions">
      <button className="button outline" type="button" onClick={() => void switchTimer()} disabled={draft.runningSince === null}>
        {rest.endsAt === null ? <Play size={16} /> : <Pause size={16} />}{rest.endsAt === null ? 'Retomar descanso' : 'Pausar descanso'}</button>
      <button className="button outline" type="button" onClick={addTime}><Plus size={16} />15 segundos</button>
      <button className="button outline" type="button" onClick={() => void change({ ...draft, rest: null })}>Pular descanso</button>
    </div> : <p role="status">Próxima série liberada.</p>}
  </section>
}

function SetForm({ exercise, draft, data, change, restActive }: {
  exercise: Prescription; draft: Draft; data: Snapshot; change(next: Draft): Promise<boolean>; restActive: boolean
}) {
  const advice = progression(exercise, data.sessions)
  const previous = draft.sets.filter((set) => set.exerciseId === exercise.exerciseId).at(-1) ?? advice.previous
  const [kg, setKg] = useState(previous?.kg ?? NaN)
  const [reps, setReps] = useState(exercise.min)
  const [reserve, setReserve] = useState(exercise.reserve)
  const [technique, setTechnique] = useState(false)
  const [error, setError] = useState('')
  const log = (event: FormEvent) => {
    event.preventDefault()
    if (draft.runningSince === null || restActive) return
    if (![kg, reps, reserve].every(Number.isFinite)) { setError('Preencha carga, repetições e esforço antes de salvar.'); return }
    const now = Date.now()
    void change({ ...draft, sets: [...draft.sets, { exerciseId: exercise.exerciseId, kg, reps, reserve, technique, at: now }],
      rest: { total: exercise.rest, remaining: exercise.rest, endsAt: now + exercise.rest * 1000 } })
  }
  return <form onSubmit={log} className="set-form">
    <div className="fields set-fields">
      <label>Carga usada (kg)<input type="number" inputMode="decimal" step="any" min={0} max={1500} required placeholder="0 para peso corporal"
        value={Number.isNaN(kg) ? '' : kg} onChange={(event) => setKg(event.target.valueAsNumber)} /></label>
      <label>Repetições feitas<input type="number" inputMode="numeric" step="1" min={1} max={150} required
        value={Number.isNaN(reps) ? '' : reps} onChange={(event) => setReps(event.target.valueAsNumber)} /></label>
      <label>Repetições em reserva<select value={reserve} onChange={(event) => setReserve(+event.target.value)}>
        {Array.from({ length: 11 }, (_, value) => <option key={value} value={value}>{value === 0 ? '0 · sem margem' : value}</option>)}</select></label>
    </div>
    <label className="check"><input type="checkbox" checked={technique} onChange={(event) => setTechnique(event.target.checked)} />Mantive a técnica em todas as repetições</label>
    <p className="muted">{advice.message}</p>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="button primary wide" type="submit" disabled={restActive || draft.runningSince === null}><Check size={19} /> Concluir série</button>
  </form>
}

export function SessionPage({ data, save }: { data: Snapshot; save: Save }) {
  const draft = data.draft
  const navigate = useNavigate()
  const [now, setNow] = useState(Date.now())
  const [ending, setEnding] = useState(false)
  const [skipping, setSkipping] = useState(false)
  const changing = useRef(false)
  const restActive = secondsLeft(draft?.rest ?? null, now) > 0
  const lastRestActive = useRef(false)

  useEffect(() => {
    const tick = () => setNow(Date.now())
    const interval = window.setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => { window.clearInterval(interval); document.removeEventListener('visibilitychange', tick) }
  }, [])

  useEffect(() => {
    if (lastRestActive.current && !restActive && draft?.rest?.endsAt != null && navigator.vibrate) navigator.vibrate([80, 80, 80])
    lastRestActive.current = restActive
  }, [restActive, draft?.rest?.endsAt])

  if (!draft) return <><Back /><PageTitle title="Modo treino" subtitle="Acompanhe as séries em tempo real." /><Empty>Escolha um treino na programação para começar.</Empty></>

  const active = draft.workout.exercises.find((item) => !draft.skipped.includes(item.exerciseId) && countSets(draft, item.exerciseId) < item.sets)
  const exercise = active && exercisesById.get(active.exerciseId)
  const position = active ? draft.workout.exercises.indexOf(active) + 1 : draft.workout.exercises.length
  const working = draft.runningSince !== null
  const done = completedExercises(draft)
  const total = draft.workout.exercises.length
  const seriesDone = draft.sets.length
  const target = plannedSets(draft.workout)
  const justCompleted = draft.rest && draft.sets.at(-1)?.exerciseId !== active?.exerciseId
  async function commit(next: Snapshot) {
    if (changing.current) return false
    changing.current = true
    try { return await save(next) } finally { changing.current = false }
  }
  const change = (next: Draft) => commit({ ...data, draft: next })
  const pause = () => { void change(toggleWorkoutPause(draft)) }
  async function finish() {
    if (!draft) return
    const time = Math.max(Date.now(), draft.startedAt)
    const session: Session = { id: draft.id, workout: draft.workout, sets: draft.sets, skipped: draft.skipped,
      startedAt: draft.startedAt, endedAt: time, elapsedMs: elapsed(draft, time), complete: done === total }
    const sessions = data.sessions.some(({ id }) => id === session.id) ? data.sessions : [...data.sessions, session]
    if (await commit({ ...data, draft: null, sessions })) navigate(`/progresso/${session.id}`)
  }
  if (!allowedWorkout(draft.workout, data.profile)) return <><Back /><Empty>Esta sessão contém exercícios fora das suas preferências atuais.
    <button className="button outline" onClick={() => void finish()}>Salvar registros e encerrar</button></Empty></>
  return <>
    <Back /><PageTitle title={draft.workout.name} subtitle="Sessão de força"
      action={<button className="button outline" onClick={pause}>{working ? <Pause size={17} /> : <Play size={17} />}{working ? 'Pausar treino' : 'Retomar treino'}</button>} />
    <div className="session-grid">
      <section className="panel session-status"><div className="tile-icon violet"><Dumbbell size={22} /></div>
        <h2>Progresso da sessão</h2><Ring value={seriesDone / target * 100} size={180} stroke={5} caption="das séries" />
        <p><strong>{seriesDone}/{target}</strong> séries · <strong>{done}/{total}</strong> exercícios</p>
        <span className="meta"><Clock3 size={16} />Tempo ativo <strong className="mono">{clock(Math.floor(elapsed(draft, now) / 1000))}</strong></span>
      </section>
      <section className="panel session-main">
        {working ? null : <p className="notice">Treino pausado.</p>}
        {justCompleted && <p className="notice set-finished" role="status"><Check size={18} />Exercício concluído!</p>}
        {active && exercise ? <>
          <p className="eyebrow tag-violet">EXERCÍCIO {String(position).padStart(2, '0')} DE {String(total).padStart(2, '0')}</p>
          <h2>{exercise.name}</h2><p className="muted">{muscles[exercise.muscle]} · {equipment[exercise.equipment]}</p>
          <div className="session-plan"><span><small>Série</small><strong>{countSets(draft, active.exerciseId) + 1}/{active.sets}</strong></span>
            <span><small>Repetições</small><strong>{active.min}–{active.max}</strong></span><span><small>Descanso</small><strong>{active.rest} s</strong></span></div>
          <RestTimer draft={draft} change={change} now={now} />
          <SetForm exercise={active} draft={draft} data={data} change={change} restActive={restActive}
            key={active.exerciseId + ':' + countSets(draft, active.exerciseId)} />
          <details className="exercise-row"><summary>Como executar</summary><ExerciseNotes id={active.exerciseId} prescription={active} profile={data.profile} /></details>
          {skipping ? <div className="notice"><p>Ir ao próximo exercício? As séries já feitas serão mantidas.</p><div className="actions">
            <button className="button outline" onClick={() => setSkipping(false)}>Cancelar</button>
            <button className="button primary" onClick={async () => {
              if (await change({ ...draft, rest: null, skipped: [...draft.skipped, active.exerciseId] })) setSkipping(false)
            }}>Pular exercício</button></div></div> :
            <button className="button outline" onClick={() => setSkipping(true)}><SkipForward size={16} />Próximo exercício</button>}
        </> : <><h2>{done === total ? 'Treino concluído!' : 'Você chegou ao fim da ficha'}</h2>
          <p className="muted">Salve a sessão para ver seu desempenho no histórico.</p>
          <button className="button primary" onClick={() => void finish()}>Salvar e ver resumo<ArrowRight size={17} /></button></>}
        {active && <div className="finish">
          {ending ? <div className="notice"><p>Encerrar agora e salvar as séries registradas?</p><div className="actions">
            <button className="button outline" onClick={() => setEnding(false)}>Continuar treino</button>
            <button className="button danger" onClick={() => void finish()}>Encerrar e salvar</button></div></div>
            : <button className="button danger" onClick={() => setEnding(true)}><Flag size={17} />Encerrar sessão</button>}
        </div>}
      </section>
    </div>
  </>
}

export function SessionSummary({ data, id }: { data: Snapshot; id: string }) {
  const session = data.sessions.find((item) => item.id === id)
  if (!session) return <><Back to="/progresso">Voltar ao histórico</Back><Empty>Sessão não encontrada.</Empty></>
  const sameExercises = (item: Session) => item.workout.exercises.map(({ exerciseId }) => exerciseId).join() === session.workout.exercises.map(({ exerciseId }) => exerciseId).join()
  const prior = [...data.sessions].filter((item) => item.endedAt < session.endedAt && item.complete && item.workout.id === session.workout.id && sameExercises(item))
    .sort((a, b) => b.endedAt - a.endedAt)[0]
  const delta = prior ? volume(session) - volume(prior) : 0
  const done = completedExercises(session)
  return <>
    <Back to="/progresso">Voltar ao histórico</Back>
    <PageTitle title={session.workout.name} subtitle={session.complete ? 'Sessão concluída' : 'Sessão parcial salva'} />
    <section className="panel form-panel"><div className="workout-head"><div>
      <h2>Resumo do treino</h2><p className="muted">{session.complete && prior && volume(prior) > 0 && volume(session) > 0
        ? `Sessão anterior equivalente · ${delta > 0 ? '+' : ' '}${distanceLabel(delta)} kg de diferença`
        : 'A comparação de volume aparece após duas sessões completas com os mesmos exercícios e cargas registradas.'}</p></div>
      <Ring value={session.sets.length / plannedSets(session.workout) * 100} caption="concluído" /></div>
      <div className="session-plan">
        <span><small>Duração total</small><strong>{clock(Math.floor((session.endedAt - session.startedAt) / 1000))}</strong></span>
        <span><small>Tempo ativo</small><strong>{clock(Math.floor(session.elapsedMs / 1000))}</strong></span>
        <span><small>Exercícios</small><strong>{done}/{session.workout.exercises.length}</strong></span>
        <span><small>Séries</small><strong>{session.sets.length}</strong></span>
        <span><small>Volume externo</small><strong>{volume(session) > 0 ? distanceLabel(volume(session)) + ' kg' : '—'}</strong></span>
      </div>
      {session.workout.exercises.map(({ exerciseId }) => {
        const sets = session.sets.filter((set) => set.exerciseId === exerciseId)
        return <div key={exerciseId} className="history-row"><span>{exercisesById.get(exerciseId)?.name ?? exerciseId}</span>
          <strong>{sets.map((set) => `${set.reps} × ${distanceLabel(set.kg)} kg`).join(' · ') || 'Sem séries'}</strong></div>
      })}
      <Link className="button primary" to="/progresso">Ver histórico<ArrowRight size={17} /></Link>
    </section>
  </>
}

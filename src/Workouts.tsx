import { useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Check, Clock3, Dumbbell, Library, Play, Repeat2 } from 'lucide-react'
import { catalog, exercisesById } from './catalog'
import { equipment, muscles, type Prescription, type Profile, type Snapshot, type Workout } from './model'
import { equivalent, generatePlan, progression, trainingSummary } from './training'
import { Empty, PageTitle } from './ui'
import type { Save } from './ProfilePage'

export function ExerciseNotes({ id, prescription, profile }: { id: string; prescription?: Prescription; profile: Profile }) {
  const item = exercisesById.get(id)
  if (!item) return <p>O exercício foi removido da biblioteca.</p>
  const alternative = equivalent(id, profile)[0]
  return <dl className="exercise-notes">
    <div><dt>Grupo principal</dt><dd>{muscles[item.muscle]}</dd></div>
    <div><dt>Músculos secundários</dt><dd>{item.secondary.map((muscle) => muscles[muscle]).join(', ') || '—'}</dd></div>
    <div><dt>Equipamento</dt><dd>{equipment[item.equipment]}</dd></div>
    <div><dt>Execução</dt><dd>{item.execution}</dd></div>
    <div><dt>Respiração</dt><dd>{item.breathing}</dd></div>
    <div><dt>Cuidados técnicos</dt><dd>{item.caution}</dd></div>
    {prescription && <div><dt>Progressão</dt><dd>Some repetições com técnica consistente, deixando pelo menos {prescription.reserve} repetições de reserva. Registre duas sessões no topo da faixa antes de avaliar um aumento.</dd></div>}
    <div><dt>Alternativa equivalente</dt><dd>{alternative?.name ?? 'Nenhuma disponível com suas preferências.'}</dd></div>
  </dl>
}

const weekdays = ['SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÁBADO', 'DOMINGO']

export function Workouts({ data, save, start }: { data: Snapshot; save: Save; start(workout: Workout): void }) {
  const { completed } = trainingSummary(data)
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('')
  const [tab, changeTab] = useState<'plan' | 'library'>('plan')
  const [message, setMessage] = useState('')
  const [recalculate, setRecalculate] = useState(false)
  return <>
    <PageTitle title="Seus treinos" subtitle={`${data.plan.name} · ${data.plan.phase}`} action={data.draft &&
      <Link className="button primary" to="/sessao"><Play size={16} />Retomar sessão</Link>} />
    <div className="tabs" aria-label="Seções de treino">
      <button aria-pressed={tab === 'plan'} onClick={() => changeTab('plan')}><Dumbbell size={17} />Programação</button>
      <button aria-pressed={tab === 'library'} onClick={() => changeTab('library')}><Library size={17} />Biblioteca</button>
    </div>
    {tab === 'plan' ? <>
      <p className="notice">{data.plan.note}</p>
      <div className="actions area-links"><Link className="button outline" to="/treinos/cardio">Registrar cardio<ArrowRight size={16} /></Link>
        <Link className="button outline" to="/treinos/mobilidade">Fazer mobilidade<ArrowRight size={16} /></Link>
        <button className="button outline" onClick={() => setRecalculate(true)} disabled={!!data.draft}>Recalcular ficha</button></div>
      {recalculate && <div className="notice"><p>Gerar a ficha com seu histórico recente? As substituições manuais serão redefinidas.</p>
        <div className="actions"><button className="button outline" onClick={() => setRecalculate(false)}>Cancelar</button>
          <button className="button primary" disabled={!!data.draft} onClick={async () => {
            if (await save({ ...data, plan: generatePlan(data.profile, data.sessions) })) {
              setRecalculate(false)
              setMessage('Ficha recalculada.')
            }
          }}>Gerar ficha atualizada</button></div></div>}
      {message && <p className="notice" role="status">{message}</p>}
      <div className="workout-list">{data.plan.workouts.map((item) => <section className="panel workout-card" key={item.id}>
        <div className="workout-head"><div><span className="eyebrow tag-violet">{weekdays[item.day]}</span><h2>{item.name}</h2>
          <p className="meta"><Clock3 size={15} /> {item.minutes} min <Dumbbell size={16} /> {item.exercises.length} exercícios
          {completed.has(item.id) && <><Check size={16} /> Feito nesta semana</>}</p></div>
          <button className="button primary" disabled={!!data.draft && data.draft.workout.id !== item.id}
            onClick={() => start(item)}><Play size={16} />{data.draft?.workout.id === item.id ? 'Continuar' : 'Iniciar'}</button></div>
        {item.exercises.map((rx, i) => {
          const exercise = exercisesById.get(rx.exerciseId)
          const alternatives = equivalent(rx.exerciseId, data.profile, item.exercises.map(({ exerciseId }) => exerciseId))
          return <details className="exercise-row" key={rx.exerciseId}>
            <summary><span className="exercise-index">{String(i + 1).padStart(2, '0')}</span><span><strong>{exercise?.name ?? rx.exerciseId}</strong>
              <small>{rx.sets} séries · {rx.min}–{rx.max} reps · {rx.rest} s</small></span></summary>
            <ExerciseNotes id={rx.exerciseId} prescription={rx} profile={data.profile} />
            <p className="notice">{progression(rx, data.sessions).message}</p>
            {alternatives.length > 0 && <div className="actions">{alternatives.map((alternative) => <button className="button outline" key={alternative.id}
              disabled={!!data.draft} onClick={async () => {
                const next = { ...data, plan: { ...data.plan, workouts: data.plan.workouts.map((workout) => workout.id === item.id
                  ? { ...workout, exercises: workout.exercises.map((entry) => entry.exerciseId === rx.exerciseId ? { ...entry, exerciseId: alternative.id } : entry) } : workout) } }
                if (await save(next)) setMessage(`Substituído por ${alternative.name}.`)
              }}><Repeat2 size={16} />Usar {alternative.name}</button>)}</div>}
          </details>
        })}
      </section>)}</div>
      {!data.plan.workouts.length && <Empty><Link className="button primary" to="/perfil">Revisar meu perfil</Link></Empty>}
    </> : <section className="panel form-panel"><h2>Biblioteca de exercícios</h2>
      <div className="fields"><label>Exercício<input type="search" value={search} placeholder="Buscar exercício" onChange={(event) => setSearch(event.target.value)} /></label>
        <label>Grupo muscular<select value={group} onChange={(event) => setGroup(event.target.value)}><option value="">Todos</option>
          {Object.entries(muscles).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label></div>
      {catalog.filter((item) => (!group || item.muscle === group) && item.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')))
        .map((item) => <details key={item.id} className="exercise-row"><summary><Dumbbell size={17} /><strong>{item.name}</strong></summary>
          <ExerciseNotes id={item.id} profile={data.profile} /></details>)}
    </section>}
  </>
}

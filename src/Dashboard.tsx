import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, ChevronRight, Clock3, Dumbbell, Flame, Footprints, MoveUpRight, Play, Scale, Sparkles, Target } from 'lucide-react'
import { Link } from 'react-router'
import { goals, muscles, type Snapshot, type Workout } from './model'
import { cardioTarget, completedExercises, dateLabel, distanceLabel, trainingSummary } from './training'
import { Go, Ring, Sparkline } from './ui'

export function Dashboard({ data, start, offline }: { data: Snapshot; start(workout: Workout): void; offline: boolean }) {
  const { profile } = data
  const { tally, upcoming, completed, streak, start: monday } = trainingSummary(data)
  const workout = data.draft?.workout ?? upcoming
  const total = data.plan.workouts.length
  const percent = total ? Math.round(tally / total * 100) : 0
  const cardio = cardioTarget(profile)
  const now = Date.now()
  const cardioMinutes = data.cardio.filter(({ at }) => at >= monday && at <= now).reduce((sum, item) => sum + item.minutes, 0)
  const sortedMeasures = [...data.measures].sort((a, b) => a.at - b.at)
  const weight = sortedMeasures.at(-1)?.weight ?? profile.weight
  const delta = weight - (sortedMeasures.at(-2)?.weight ?? weight)
  const last = [...data.sessions].filter(({ sets }) => sets.length).sort((a, b) => b.endedAt - a.endedAt)[0]
  const lastMobility = data.mobility.filter(({ at }) => at >= monday && at <= now).length
  const name = profile.demo ? 'atleta' : profile.name.split(/\s+/)[0]
  const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }).format(Date.now())
  const hour = new Date().getHours()
  const greeting = profile.demo ? 'Olá' : hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite'

  return <div className="dashboard">
    <header className="dashboard-head">
      <div><p className="eyebrow today"><CalendarDays size={16} aria-hidden="true" />{weekday}</p>
      <h1>{greeting}, <span>{name}!</span></h1>
      <p>{profile.demo ? 'Explore uma ficha de exemplo ou monte a sua.' : `Seu plano de treino · ${data.plan.phase}`}</p></div>
      <div className="head-actions">{profile.demo ? <Link to="/criar-conta" className="button primary">Criar minha conta<ArrowRight size={17} /></Link>
        : <span className="status-tag"><i />{offline ? 'MODO OFFLINE' : 'PERFIL PESSOAL'}</span>}</div>
    </header>

    <div className="hero-grid">
      <section className="hero">
        <div className="hero-content">
          <div className="hero-kicker"><Dumbbell size={17} /> {data.draft ? 'SESSÃO EM ANDAMENTO' : 'SEU TREINO'}</div>
          <h2>Treino de<br />força<span>.</span></h2>
          <p>{workout ? workout.name + ' · ' + data.plan.phase : 'Configure sua ficha de treino'}</p>
          <div className="hero-meta">{workout && <><span><Clock3 size={15} />{workout.minutes} min</span><span><Dumbbell size={15} />{workout.exercises.length} exercícios</span></>}</div>
          {workout ? <button type="button" className="button primary hero-button" onClick={() => start(workout)}>
            <Play size={16} fill="currentColor" />{data.draft ? 'Continuar treino' : 'Iniciar treino'}<ArrowRight className="button-arrow" size={17} />
          </button> : <Link className="button primary hero-button" to="/perfil">Revisar perfil<ArrowRight size={16} /></Link>}
        </div>
        <div className="hero-ring">{workout && <Ring value={data.draft ? completedExercises(data.draft) / workout.exercises.length * 100 : completed.has(workout.id) ? 100 : 0}
          label={`${data.draft ? completedExercises(data.draft) : completed.has(workout.id) ? workout.exercises.length : 0}/${workout.exercises.length}`}
          caption="exercícios" size={77} stroke={4} color="#d1bbff" />}</div>
      </section>
      <section className="week panel">
        <div className="week-head"><div className="tile-icon violet"><Activity size={19} /></div><h2>Progresso da semana</h2></div>
        <Ring value={percent} size={141} stroke={6} caption="da meta semanal" />
        <p><strong>{tally} de {total}</strong> treinos concluídos</p>
        <div className="weekdays" aria-label="Dias planejados">{['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((label, index) => {
          const item = data.plan.workouts.find(({ day }) => day === index)
          const status = item && completed.has(item.id) ? 'done' : item ? 'planned' : ''
          const day = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'][index]
          return <span key={index} className={status} title={day + (status === 'done' ? ', concluído' : item ? ', planejado' : ', descanso')}>{label}</span>
        })}</div>
      </section>
    </div>

    <div className="section-heading"><div><h2>Sua rotina</h2><p>As atividades que completam o seu treino.</p></div><Go to="/treinos">Ver programação</Go></div>
    <div className="routine-grid">
      <Link to="/treinos/cardio" className="panel routine-card">
        <div className="routine-top"><span className="tile-icon mint"><Footprints size={21} /></span><MoveUpRight size={17} className="card-arrow" /></div>
        <p className="eyebrow tag-mint">CONDICIONAMENTO</p><h3>Cardio</h3>
        <div className="routine-bottom"><div><strong>{cardioMinutes} min</strong><small>{cardio ? `Meta semanal · ${cardio} min` : 'Tempo nesta semana'}</small></div>
          <Ring size={50} stroke={7} color="var(--mint)" value={cardio ? cardioMinutes / cardio * 100 : 0}
            label={cardio ? `${Math.min(100, Math.round(cardioMinutes / cardio * 100))}%` : '—'} /></div>
      </Link>
      <Link to="/treinos/mobilidade" className="panel routine-card">
        <div className="routine-top"><span className="tile-icon violet"><Sparkles size={20} /></span><MoveUpRight size={17} className="card-arrow" /></div>
        <p className="eyebrow tag-violet">PREPARAÇÃO E RECUPERAÇÃO</p><h3>Mobilidade</h3>
        <div className="routine-bottom"><div><strong>{lastMobility ? `${lastMobility} ${lastMobility === 1 ? 'sessão' : 'sessões'}` : '5 min'}</strong>
          <small>{lastMobility ? 'Nesta semana' : 'Aquecimento sugerido'}</small></div>
          <span className="routine-end violet"><Activity size={22} /></span></div>
      </Link>
      <Link to="/progresso/corpo" className="panel routine-card">
        <div className="routine-top"><span className="tile-icon pink"><Scale size={20} /></span><MoveUpRight size={17} className="card-arrow" /></div>
        <p className="eyebrow tag-pink">MEDIDAS E REGISTROS</p><h3>Evolução corporal</h3>
        <div className="routine-bottom"><div><strong>{distanceLabel(weight)} kg</strong><small><span className="delta">{delta > 0 ? <ArrowUpRight size={13} /> : delta < 0 ? <ArrowDownRight size={13} /> : null}{delta !== 0 ? `${delta > 0 ? '+' : '−'}${distanceLabel(Math.abs(delta))} kg` : 'Última pesagem'}</span></small></div>
          <Sparkline values={sortedMeasures.slice(-7).map((item) => item.weight)} label="Registros recentes de peso" /></div>
      </Link>
    </div>
    <div className="dashboard-foot">
      <Link className="panel focus-card" to="/perfil"><span className="tile-icon violet"><Target size={20} /></span><div><p className="eyebrow tag-violet">FOCO DA SEMANA</p>
        <h3>{goals[profile.goal]}</h3><p>{profile.focus ? `Prioridade · ${muscles[profile.focus]}` : 'Distribuição equilibrada'}</p></div><ChevronRight size={20} className="card-arrow" /></Link>
      <Link className="panel focus-card" to="/progresso"><span className="tile-icon pink"><Flame size={20} /></span><div><p className="eyebrow tag-pink">HISTÓRICO DE ATIVIDADES</p>
        <h3>{last ? last.workout.name : 'Primeiro treino a caminho'}</h3><p>{last ? `Último treino · ${dateLabel(last.endedAt)}${streak ? ` · Sequência de ${streak} ${streak === 1 ? 'dia' : 'dias'}` : ''}` : 'Acompanhe suas sessões registradas'}</p></div><ChevronRight size={20} className="card-arrow" /></Link>
    </div>
  </div>
}

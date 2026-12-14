import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Activity, ArrowRight, CalendarDays, Camera, ChevronLeft, ChevronRight, ClipboardList, Dumbbell, Scale, TrendingUp } from 'lucide-react'
import { exercisesById } from './catalog'
import type { Measurement, Snapshot } from './model'
import type { Save } from './ProfilePage'
import { dateLabel, dayOffset, distanceLabel, fullDate, trainingSummary, volume, weekStart } from './training'
import { Back, Empty, PageTitle } from './ui'

type Point = { title: string; value: number }

function Bars({ points, unit, title }: { points: Point[]; unit: string; title: string }) {
  if (!points.length) return <Empty>Registre atividades para começar a acompanhar sua evolução.</Empty>
  const max = Math.max(1, ...points.map((item) => item.value))
  return <figure className="chart">
    <figcaption>{title}</figcaption>
    <ol className="bars">{points.map((item, index) => <li key={index}>
      <span className="bar-column"><strong>{distanceLabel(item.value)}</strong><span className="bar" style={{ height: `${item.value / max * 88 + 2}%` }} /></span>
      <span className="bar-label">{item.title}</span><span className="sr-only">{distanceLabel(item.value)} {unit}</span>
    </li>)}</ol>
  </figure>
}

export function Progress({ data }: { data: Snapshot }) {
  const [chart, setChart] = useState('frequency')
  const [chosen, setChosen] = useState('')
  const [week, setWeek] = useState(0)
  const ids = [...new Set(data.sessions.flatMap(({ sets }) => sets.map(({ exerciseId }) => exerciseId)))]
  const exerciseId = chosen || ids[0]
  const recent = [...data.sessions].filter(({ sets }) => sets.length).sort((a, b) => b.endedAt - a.endedAt)
  const mondays = Array.from({ length: 6 }, (_, index) => dayOffset(weekStart(), (index - 5) * 7))
  const weekly = mondays.map((date) => {
    const next = dayOffset(date, 7)
    const sessions = recent.filter(({ endedAt }) => endedAt >= +date && endedAt < +next)
    return { title: dateLabel(+date), frequency: sessions.length, volume: sessions.reduce((sum, item) => sum + volume(item), 0) }
  })
  const el = recent.filter((item) => item.sets.some((set) => set.exerciseId === exerciseId)).slice(0, 8).reverse()
  const monthStart = new Date()
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)
  const consistency = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(monthStart.getFullYear(), monthStart.getMonth() - 5 + index, 1)
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 1)
    return { title: new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(date), value: new Set(recent.filter(({ endedAt }) => endedAt >= +date && endedAt < +end)
      .map(({ endedAt }) => new Date(endedAt).toDateString())).size }
  })
  const metric = chart === 'weight' || chart === 'reps'
  const points = metric ? el.map(({ sets, endedAt }) => ({
    title: dateLabel(endedAt),
    value: Math.max(...sets.filter((set) => set.exerciseId === exerciseId).map((set) => chart === 'weight' ? set.kg : set.reps)),
  })) : chart === 'monthly' ? consistency : weekly.map(({ title, frequency, volume }) => ({ title, value: chart === 'volume' ? volume : frequency }))
  const title = { frequency: 'Sessões com séries registradas por semana', volume: 'Volume externo por semana (kg)',
    monthly: 'Dias com treino de força por mês', weight: 'Maior carga registrada por sessão (kg)', reps: 'Maior número de repetições por série' }[chart] ?? ''
  const { tally, streak } = trainingSummary(data)
  const calendarStart = dayOffset(weekStart(), week * 7)
  const calendarEnd = dayOffset(calendarStart, 7)
  const within = (at: number) => at >= +calendarStart && at < +calendarEnd
  const calendarStrength = recent.filter(({ endedAt }) => within(endedAt))
  const calendarCardio = data.cardio.filter(({ at }) => within(at))
  const calendarMobility = data.mobility.filter(({ at }) => within(at))
  return <>
    <PageTitle title="Seu progresso" subtitle="Acompanhe sua frequência e o desempenho de cada exercício."
      action={<Link className="button outline" to="/progresso/corpo"><Scale size={18} />Evolução corporal<ArrowRight size={16} /></Link>} />
    <div className="stats-grid">
      <div className="panel stat"><Dumbbell size={21} /><strong>{recent.length}</strong><span>Sessões registradas</span></div>
      <div className="panel stat"><TrendingUp size={21} /><strong>{tally}/{data.plan.workouts.length}</strong><span>Planejadas concluídas na semana</span></div>
      <div className="panel stat"><Activity size={21} /><strong>{streak}</strong><span>Dias seguidos com atividade</span></div>
    </div>
    <section className="panel form-panel"><h2>Evolução do treino</h2>
      <div className="fields">
        <label>Indicador<select value={chart} onChange={(event) => setChart(event.target.value)}>
          <option value="frequency">Frequência semanal</option><option value="monthly">Consistência mensal</option>
          <option value="volume">Volume de treino</option><option value="weight">Cargas</option><option value="reps">Repetições</option></select></label>
        {metric && <label>Exercício<select value={exerciseId ?? ''} onChange={(event) => setChosen(event.target.value)}>
          {!ids.length && <option value="">Sem registros</option>}
          {ids.map((id) => <option key={id} value={id}>{exercisesById.get(id)?.name ?? id}</option>)}</select></label>}
      </div>
      <Bars points={metric || recent.length ? points : []} title={title} unit={chart === 'volume' || chart === 'weight' ? 'kg' : chart === 'reps' ? 'repetições' : 'registros'} />
    </section>
    <section className="panel form-panel"><h2>Calendário de treino</h2>
      <div className="calendar-controls">
        <button type="button" className="button outline" aria-label="Semana anterior" onClick={() => setWeek(week - 1)}><ChevronLeft size={17} /></button>
        <strong><CalendarDays size={16} /> {dateLabel(+calendarStart)} a {dateLabel(+dayOffset(calendarStart, 6))}</strong>
        <button type="button" className="button outline" aria-label="Próxima semana" disabled={week === 0} onClick={() => setWeek(week + 1)}><ChevronRight size={17} /></button>
      </div>
      <ol className="calendar-days">
        {Array.from({ length: 7 }, (_, index) => {
          const date = dayOffset(calendarStart, index)
          const sameDay = (at: number) => new Date(at).toDateString() === date.toDateString()
          const strength = calendarStrength.filter(({ endedAt }) => sameDay(endedAt)).length
          const cardio = calendarCardio.filter(({ at }) => sameDay(at)).length
          const mobility = calendarMobility.filter(({ at }) => sameDay(at)).length
          return <li key={+date} aria-label={`${fullDate(+date)}, ${strength} de força, ${cardio} de cardio, ${mobility} de mobilidade`}>
            <small>{['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'][index]}</small><strong>{date.getDate()}</strong>
            <span className="calendar-dots" aria-hidden="true">{!!strength && <i />}{!!cardio && <i className="dot-mint" />}{!!mobility && <i className="dot-pink" />}</span>
          </li>
        })}
      </ol>
      <p className="muted"><span className="tag-violet">{calendarStrength.length} força</span> · <span className="tag-mint">{calendarCardio.reduce((sum, item) => sum + item.minutes, 0)} min de cardio</span> · <span className="tag-pink">{calendarMobility.reduce((sum, item) => sum + item.minutes, 0)} min de mobilidade</span></p>
    </section>
    <section className="panel form-panel"><h2>Histórico</h2>
      {data.sessions.length === 0 && <Empty>Suas sessões de força aparecerão aqui depois do primeiro treino.</Empty>}
      {[...data.sessions].sort((a, b) => b.endedAt - a.endedAt).map((item) =>
        <Link className="history-row" key={item.id} to={`/progresso/${item.id}`}><ClipboardList size={18} /><span>
          <strong>{item.workout.name}</strong><small>{fullDate(item.endedAt)} · {item.complete ? 'Concluído' : 'Parcial'}</small></span>
          <span className="history-end">{item.sets.length} séries<ChevronRight size={17} /></span></Link>)}
    </section>
  </>
}

async function compressPhoto(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 15_000_000) {
    throw new Error('Escolha uma foto JPEG, PNG ou WebP de até 15 MB.')
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    const loaded = new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('Não foi possível ler a foto.'))
    })
    img.src = url
    await loaded
    const factor = Math.min(1, 850 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * factor))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * factor))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Não foi possível preparar a foto.')
    context.fillStyle = '#15171d'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.76)
  } finally {
    URL.revokeObjectURL(url)
  }
}

const bodyFields = { waist: 'Abdômen', arm: 'Braço', chest: 'Peito', leg: 'Perna' } as const
export function Body({ data, save }: { data: Snapshot; save: Save }) {
  const [metric, setMetric] = useState<keyof typeof bodyFields | 'weight' | 'height' | 'custom'>('weight')
  const [period, setPeriod] = useState(90)
  const [chosenMeasure, setChosenMeasure] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [deletePhoto, setDeletePhoto] = useState<string>()
  const ordered = [...data.measures].sort((a, b) => b.at - a.at)
  const labels = { ...bodyFields, weight: 'Peso', height: 'Altura', custom: 'Medida personalizada' }
  const chartRows = ordered.filter((entry) => !period || entry.at >= Date.now() - period * 86400000)
  const customNames = [...new Set(chartRows.flatMap((entry) => entry.custom ? [entry.custom.name] : []))]
  const customName = customNames.includes(chosenMeasure) ? chosenMeasure : customNames[0]
  const points = chartRows.filter((entry) => metric === 'custom' ? entry.custom?.name === customName && !!entry.custom : entry[metric] !== undefined)
    .slice(0, 8).reverse().map((entry) => ({ title: dateLabel(entry.at), value: metric === 'custom' ? entry.custom!.cm : entry[metric]! }))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const values = new FormData(form)
    const value = (key: string) => values.get(key) ? Number(values.get(key)) : undefined
    const name = String(values.get('customName')).trim()
    const cm = value('customCm')
    const file = values.get('photo')
    setError('')
    if (Boolean(name) !== (cm !== undefined)) { setError('Preencha o nome e o valor da medida personalizada.'); return }
    setPending(true)
    try {
      const photo = file instanceof File && file.size ? await compressPhoto(file) : undefined
      const weight = Number(values.get('weight'))
      const height = Number(values.get('height'))
      const entry: Measurement = { id: crypto.randomUUID(), at: Date.now(), weight, height, waist: value('waist'), arm: value('arm'),
        chest: value('chest'), leg: value('leg'), custom: name && cm ? { name, cm } : undefined, photo }
      if (await save({ ...data, profile: { ...data.profile, weight, height }, measures: [...data.measures, entry] })) form.reset()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a medida.') }
    finally { setPending(false) }
  }

  return <>
    <Back to="/progresso">Voltar ao progresso</Back><PageTitle title="Evolução corporal" subtitle="Veja suas medidas e seus registros ao longo do tempo." />
    <section className="panel form-panel">
      <h2>Registrar medidas</h2><form onSubmit={submit}>
        <div className="fields">
          <label>Peso (kg)<input name="weight" required type="number" step="0.1" min="25" max="350" defaultValue={data.profile.weight} /></label>
          <label>Altura (cm)<input name="height" required type="number" step="0.1" min="100" max="250" defaultValue={data.profile.height} /></label>
          {Object.entries(bodyFields).map(([id, label]) =>
            <label key={id}>{label} (cm, opcional)<input name={id} type="number" step="0.1" min="10" max="300" /></label>)}
          <label>Nome de outra medida (opcional)<input name="customName" maxLength={50} /></label>
          <label>Valor da medida (cm)<input name="customCm" type="number" step="0.1" min="1" max="300" /></label>
        </div>
        <label className="file-plain"><span><Camera size={18} />Foto privada (opcional)</span><input name="photo" type="file" accept="image/jpeg,image/png,image/webp" /></label>
        <p className="muted">{data.profile.demo ? 'A foto fica somente nesta demonstração.' : 'A foto é salva em uma área privada da sua conta, com uma cópia offline neste aparelho, e pode fazer parte do backup.'}</p>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button primary" disabled={pending}>{pending ? 'Salvando…' : 'Salvar medidas'}</button>
      </form>
    </section>
    <section className="panel form-panel"><h2>Evolução das medidas</h2>
      <div className="fields"><label>Medida<select value={metric} onChange={(event) => setMetric(event.target.value as typeof metric)}>
        {Object.entries(labels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      <label>Período<select value={period} onChange={(event) => setPeriod(+event.target.value)}><option value={30}>30 dias</option>
        <option value={90}>90 dias</option><option value={365}>12 meses</option><option value={0}>Todo o histórico</option></select></label>
      {metric === 'custom' && <label>Medida registrada<select value={customName ?? ''} onChange={(event) => setChosenMeasure(event.target.value)}>
        {!customNames.length && <option value="">Sem medidas neste período</option>}
        {customNames.map((name) => <option key={name}>{name}</option>)}</select></label>}</div>
      <Bars points={points} title={metric === 'custom' ? customName ?? labels.custom : labels[metric]} unit={metric === 'weight' ? 'kg' : 'cm'} />
      <p className="muted">Observe as medidas junto com sua técnica, sua frequência e seu desempenho no treino.</p>
      <div className="measurements">{ordered.map((entry) => <details className="exercise-row" key={entry.id}>
        <summary><span><strong>{fullDate(entry.at)}</strong><small>{distanceLabel(entry.weight)} kg · {distanceLabel(entry.height)} cm{entry.photo ? ' · Foto' : ''}</small></span></summary>
        <p className="muted">{Object.entries(bodyFields).flatMap(([key, label]) => {
          const value = entry[key as keyof typeof bodyFields]
          return value === undefined ? [] : [`${label} ${distanceLabel(value)} cm`]
        }).concat(entry.custom ? [`${entry.custom.name} ${distanceLabel(entry.custom.cm)} cm`] : []).join(' · ') || 'Sem medidas adicionais.'}</p>
        {entry.photo && <><img className="progress-photo" src={entry.photo} alt="Foto de evolução registrada" loading="lazy" />
          {deletePhoto === entry.id ? <div className="actions"><button className="button outline" onClick={() => setDeletePhoto(undefined)}>Cancelar</button>
            <button className="button danger" onClick={async () => {
              if (await save({ ...data, measures: data.measures.map((item) => item.id === entry.id ? { ...item, photo: undefined } : item) })) setDeletePhoto(undefined)
            }}>Confirmar exclusão da foto</button></div>
            : <button className="button danger" onClick={() => setDeletePhoto(entry.id)}>Excluir foto</button>}</>}
      </details>)}</div>
    </section>
    <section className="panel form-panel"><h2>Alimentação e treino</h2><p className="muted">Use alimentos in natura ou minimamente processados, como frutas, feijões e legumes, como base de suas refeições.</p><a className="text-link" href="https://www.gov.br/saude/pt-br/assuntos/saude-brasil/publicacoes-para-promocao-a-saude/guia_alimentar_populacao_brasileira_2ed.pdf/view" target="_blank" rel="noreferrer">Guia Alimentar para a População Brasileira <ArrowRight size={15} /></a></section>
  </>
}

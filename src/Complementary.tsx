import { useState, type FormEvent } from 'react'
import { Activity, Check, Clock3, Footprints } from 'lucide-react'
import { exercisesById } from './catalog'
import { cardioTypes, intensityLabels, type Cardio, type Snapshot } from './model'
import type { Save } from './ProfilePage'
import { cardioTarget, distanceLabel, fullDate, trainingSummary } from './training'
import { Back, Empty, PageTitle } from './ui'

export function CardioPage({ data, save }: { data: Snapshot; save: Save }) {
  const target = cardioTarget(data.profile)
  const [feedback, setFeedback] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const entry: Cardio = {
      id: crypto.randomUUID(), at: Date.now(), type: values.get('type') as Cardio['type'],
      minutes: Number(values.get('minutes')), intensity: values.get('intensity') as Cardio['intensity'],
      distance: values.get('distance') ? Number(values.get('distance')) : undefined,
    }
    if (await save({ ...data, cardio: [...data.cardio, entry] })) { setFeedback('Atividade registrada.'); form.reset() }
  }
  return <>
    <Back /><PageTitle title="Cardio" subtitle="Registre suas atividades cardiovasculares." />
    <section className="panel form-panel"><h2>Nova atividade</h2>
      <p className="notice"><Footprints size={19} />{target ? `Planejamento complementar inicial: até ${target} min por semana, ajustáveis conforme sua recuperação.`
        : data.profile.restrictions ? 'Valide qualquer atividade com o profissional que acompanha sua restrição.' : 'Você pode registrar atividades que já realizou.'}</p>
      <form onSubmit={submit}><div className="fields">
        <label>Atividade<select name="type">{Object.entries(cardioTypes).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label>Tempo (min)<input name="minutes" type="number" min="1" max="600" required /></label>
        <label>Distância (km, opcional)<input name="distance" type="number" min="0" max="500" step="0.01" /></label>
        <label>Intensidade<select name="intensity">{Object.entries(intensityLabels).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      </div><button className="button primary"><Check size={17} />Registrar cardio</button></form>
      {feedback && <p className="notice" role="status">{feedback}</p>}
    </section>
    <section className="panel form-panel"><h2>Histórico de cardio</h2>
      {!data.cardio.length && <Empty>Nenhuma atividade registrada.</Empty>}
      {[...data.cardio].sort((a, b) => b.at - a.at).map((item) => <div className="history-row" key={item.id}><Activity size={18} />
        <span><strong>{cardioTypes[item.type]}</strong><small>{fullDate(item.at)} · {intensityLabels[item.intensity]}{item.distance !== undefined && ` · ${distanceLabel(item.distance)} km`}</small></span>
        <span className="meta"><Clock3 size={16} />{item.minutes} min</span></div>)}
    </section>
  </>
}

export function Mobility({ data, save }: { data: Snapshot; save: Save }) {
  const [feedback, setFeedback] = useState('')
  const workout = trainingSummary(data).upcoming
  const groups = workout?.exercises.map(({ exerciseId }) => exercisesById.get(exerciseId)?.muscle) ?? []
  const suggestions = [
    groups.some((group) => group === 'chest' || group === 'back' || group === 'shoulders') && ['Ombros e braços', 'Faça círculos curtos com os ombros e mova os braços em uma amplitude confortável.'],
    groups.some((group) => group === 'quads' || group === 'glutes' || group === 'hamstrings') && ['Quadris e tornozelos', 'Use um apoio estável e alterne movimentos suaves dos tornozelos e do quadril.'],
    workout && ['Séries leves de preparação', 'Antes do primeiro exercício de força, experimente o movimento com pouca carga e amplitude controlada.'],
  ].filter(Boolean) as [string, string][]
  return <>
    <Back /><PageTitle title="Mobilidade" subtitle="Prepare os movimentos usados na sua próxima sessão." />
    <section className="panel form-panel"><h2>{workout?.name ?? 'Aquecimento'}</h2>
      {data.profile.restrictions || data.profile.limitedAreas.length > 0 ? <p className="notice">Valide os movimentos de aquecimento com um profissional conforme suas limitações.</p>
        : suggestions.map(([title, description]) => <div className="history-row" key={title}><Activity size={18} /><span><strong>{title}</strong><small>{description}</small></span></div>)}
      {!workout && <p className="muted">Configure uma ficha de treino para receber sugestões de aquecimento por grupo muscular.</p>}
      <form onSubmit={async (event) => {
        event.preventDefault()
        const form = event.currentTarget
        const minutes = Number(new FormData(form).get('minutes'))
        if (await save({ ...data, mobility: [...data.mobility, { id: crypto.randomUUID(), at: Date.now(), minutes }] })) setFeedback('Mobilidade registrada.')
      }}>
        <label className="short-field">Tempo realizado (min)<input name="minutes" type="number" min="1" max="90" defaultValue="5" required /></label>
        <button className="button primary"><Check size={17} />Registrar mobilidade</button></form>
      {feedback && <p className="notice" role="status">{feedback}</p>}
    </section>
  </>
}

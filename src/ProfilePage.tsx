import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowLeft, ArrowRight, Check, Download, LockKeyhole, Upload } from 'lucide-react'
import { catalog, exercisesById, gymEquipment } from './catalog'
import { equipment, goals, levels, muscles, profileSchema, splits, type Muscle, type Profile, type Snapshot } from './model'
import { createSnapshot, generatePlan, eligible } from './training'
import { downloadBackup, readBackup } from './storage'
import { PageTitle } from './ui'

export type Save = (data: Snapshot | null) => Promise<boolean>
const steps = ['Seus dados', 'Seu treino', 'Equipamentos', 'Privacidade'] as const
const initial = {
  name: '', age: NaN, height: NaN, weight: NaN, goal: 'mass', level: 'beginner',
  pauseWeeks: 0, days: 3, minutes: 40, shift: 'morning', gym: '', equipment: [], machines: [],
  excluded: [], noBarbell: false, cardio: false, functional: false, restrictions: '',
  limitedAreas: [], consent: false, split: 'auto',
} satisfies Omit<Profile, 'consent'> & { consent: boolean }
type InputProfile = Omit<Profile, 'consent'> & { consent: boolean }
const fields: (keyof InputProfile)[][] = [
  ['name', 'age', 'height', 'weight'], ['goal', 'level', 'pauseWeeks', 'days', 'minutes', 'shift'],
  ['equipment', 'machines', 'excluded'], ['restrictions', 'limitedAreas', 'consent'],
]

function toggle<T>(list: T[], value: T) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}
function checkStep(profile: InputProfile, step: number) {
  if (step === 2 && profile.equipment.length > 0 && profile.equipment.every((item) => item === 'machine' || item === 'cable')
    && !gymEquipment.some((item) => profile.equipment.includes(item.equipment) && profile.machines.includes(item.id))) {
    return 'Marque pelo menos um movimento disponível na sua academia.'
  }
  const errors = profileSchema.safeParse(profile)
  if (errors.success) return ''
  const issue = errors.error.issues.find(({ path }) => fields[step].includes(path[0] as keyof InputProfile))
  if (!issue) return ''
  if (issue.path[0] === 'consent') return 'Confirme que você deseja salvar os dados no navegador.'
  if (issue.path[0] === 'equipment' || issue.path[0] === 'name') return issue.message
  return 'Confira os campos obrigatórios e os limites indicados.'
}

export function ProfilePage({ data, save, setup = false }: { data: Snapshot; save: Save; setup?: boolean }) {
  const navigate = useNavigate()
  const personal = !data.profile.demo
  const [form, setForm] = useState<InputProfile>(personal && !setup ? data.profile : initial)
  const [step, setStep] = useState(0)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [remove, setRemove] = useState(false)
  const [backup, setBackup] = useState<Snapshot | null>(null)
  const editing = personal && !setup
  const put = <K extends keyof InputProfile>(key: K, value: InputProfile[K]) => setForm((before) => ({ ...before, [key]: value }))
  const setNumber = (key: 'age' | 'height' | 'weight' | 'days' | 'minutes' | 'pauseWeeks', min: number, max: number, label: string, increment = '1') =>
    <label>{label}<input type="number" step={increment} min={min} max={max} required
      value={Number.isNaN(form[key]) ? '' : form[key]} onChange={(event) => put(key, event.currentTarget.valueAsNumber)} /></label>
  const options = gymEquipment.filter((item) => form.equipment.includes(item.equipment))
  const listed = catalog.filter((item) => item.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')))

  async function submit(event: FormEvent) {
    event.preventDefault()
    setNotice('')
    const validation = checkStep(form, step)
    if (validation) { setError(validation); return }
    setError('')
    if (step !== 3) { setStep(step + 1); return }
    const result = profileSchema.safeParse({ ...form, demo: undefined })
    if (!result.success) { setError('Revise as informações preenchidas nas etapas anteriores.'); return }
    const profile = result.data
    let next = createSnapshot(profile)
    if (editing) {
      const changed = data.profile.weight !== profile.weight || data.profile.height !== profile.height
      const old = data.profile
      const workoutInputsChanged = (['age', 'goal', 'focus', 'level', 'pauseWeeks', 'days', 'minutes', 'equipment', 'machines', 'excluded', 'noBarbell', 'functional', 'restrictions', 'limitedAreas', 'split'] as const)
        .some((key) => JSON.stringify(old[key]) !== JSON.stringify(profile[key]))
      next = { ...data, profile, plan: workoutInputsChanged ? generatePlan(profile, data.sessions) : data.plan,
        measures: changed ? [...data.measures, ...next.measures] : data.measures }
      if (workoutInputsChanged && data.draft) {
        setError('Encerre a sessão em andamento em Treinos antes de alterar a ficha.')
        return
      }
    }
    if (await save(next)) navigate('/')
  }

  async function loadFile(file: File | undefined) {
    setError(''); setNotice(''); setBackup(null)
    if (!file) return
    try {
      if (file.size > 50_000_000) { setError('O backup deve ter até 50 MB.'); return }
      setBackup(readBackup(await file.text()))
    } catch { setError('Este arquivo não é um backup pessoal válido do Vigor Fit.') }
  }

  return <>
    <PageTitle title={editing ? 'Seu perfil' : 'Crie seu perfil'} subtitle={editing ? 'Atualize suas preferências e gerencie seus dados.' : 'Monte uma ficha que combine com sua rotina e sua academia.'}
      action={editing ? undefined : <Link to="/" className="button outline">Explorar demonstração</Link>} />
    <section className="panel form-panel">
      <ol className="stepper">{steps.map((label, index) => <li key={label}>
        <button type="button" aria-current={index === step ? 'step' : undefined} disabled={index > step}
          onClick={() => { setStep(index); setError('') }}>
          <span>{index < step ? <Check size={14} /> : index + 1}</span><small>{label}</small>
        </button></li>)}</ol>
      <form onSubmit={submit}>
        {step === 0 && <><h2>Como podemos chamar você?</h2>
          <div className="fields"><label>Nome ou apelido<input autoComplete="nickname" required minLength={2} maxLength={50}
            value={form.name} onChange={(event) => put('name', event.target.value)} placeholder="Seu nome" /></label>
          {setNumber('age', 18, 100, 'Idade (18 anos ou mais)')}{setNumber('height', 100, 250, 'Altura (cm)', '0.1')}{setNumber('weight', 25, 350, 'Peso (kg)', '0.1')}</div></>}
        {step === 1 && <><h2>Qual é o seu objetivo?</h2><div className="fields">
          <label>Objetivo<select value={form.goal} onChange={(event) => put('goal', event.target.value as Profile['goal'])}>
            {Object.entries(goals).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label>Experiência<select value={form.level} onChange={(event) => put('level', event.target.value as Profile['level'])}>
            {Object.entries(levels).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          {setNumber('pauseWeeks', form.level === 'returning' ? 1 : 0, 520, 'Semanas sem treinar')}
          {setNumber('days', 1, 6, 'Dias disponíveis por semana')}{setNumber('minutes', 15, 120, 'Minutos por sessão')}
          <label>Melhor horário<select value={form.shift} onChange={(event) => put('shift', event.target.value as Profile['shift'])}>
            <option value="morning">Manhã</option><option value="afternoon">Tarde</option><option value="night">Noite</option></select></label>
          <label>Grupo prioritário<select value={form.focus ?? ''} onChange={(event) => put('focus', (event.target.value || undefined) as Muscle | undefined)}>
            <option value="">Equilibrado</option>{Object.entries(muscles).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label>Divisão de treino<select value={form.split} onChange={(event) => put('split', event.target.value as Profile['split'])}>
            {Object.entries(splits).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          </div></>}
        {step === 2 && <><h2>Com o que você pode treinar?</h2>
          <label>Academia (opcional)<input maxLength={60} placeholder="Ex.: Selfit" value={form.gym}
            onChange={(event) => put('gym', event.target.value)} /></label>
          <fieldset><legend>Preferências</legend><div className="checks">
            {Object.entries(equipment).map(([id, name]) => <label className="check" key={id}><input type="checkbox"
              checked={form.equipment.includes(id as Profile['equipment'][number])} disabled={id === 'barbell' && form.noBarbell}
              onChange={() => put('equipment', toggle(form.equipment, id as Profile['equipment'][number]))} />{id === 'dumbbell' ? 'Aceito usar halteres' : name}</label>)}
            <label className="check"><input type="checkbox" checked={form.cardio} onChange={(event) => put('cardio', event.target.checked)} />Cardio</label>
            <label className="check"><input type="checkbox" checked={form.functional} onChange={(event) => put('functional', event.target.checked)} />Exercícios funcionais</label>
            <label className="check"><input type="checkbox" checked={form.noBarbell} onChange={(event) => {
              const noBarbell = event.target.checked
              setForm((before) => ({ ...before, noBarbell, equipment: noBarbell ? before.equipment.filter((item) => item !== 'barbell') : before.equipment }))
            }} />Não incluir barras livres</label>
          </div></fieldset>
          {options.length > 0 && <fieldset><legend>Máquinas e polias disponíveis</legend>
            <p className="muted">Marque os movimentos que consegue realizar com os equipamentos da sua unidade.</p>
            <div className="checks list-check">{options.map((item) => <label className="check" key={item.id}><input type="checkbox"
              checked={form.machines.includes(item.id)} onChange={() => put('machines', toggle(form.machines, item.id))} />{item.name}</label>)}</div>
          </fieldset>}
          <fieldset><legend>Exercícios que você quer evitar</legend>
            <input type="search" aria-label="Buscar exercícios para excluir" placeholder="Buscar exercício" value={search} onChange={(event) => setSearch(event.target.value)} />
            <div className="checks list-check">{listed.map((item) => <label className="check" key={item.id}><input type="checkbox"
              checked={form.excluded.includes(item.id)} onChange={() => put('excluded', toggle(form.excluded, item.id))} />{item.name}</label>)}</div>
          </fieldset></>}
        {step === 3 && <><h2>Limitações e privacidade</h2>
          <label>Dor, lesão ou restrição que exige avaliação (opcional)<textarea maxLength={400}
            placeholder="Descreva em poucas palavras, se quiser." value={form.restrictions} onChange={(event) => put('restrictions', event.target.value)} /></label>
          {form.restrictions.trim() && <p className="notice">A ficha automática fica suspensa até validação profissional.</p>}
          <fieldset><legend>Grupos musculares a evitar</legend><div className="checks">{Object.entries(muscles).map(([id, name]) =>
            <label className="check" key={id}><input type="checkbox" checked={form.limitedAreas.includes(id as Muscle)}
              onChange={() => put('limitedAreas', toggle(form.limitedAreas, id as Muscle))} />{name}</label>)}</div></fieldset>
          <p className="notice"><LockKeyhole size={18} /> Seus dados ficam neste navegador e podem ser acessados por quem usa o mesmo perfil do dispositivo. Você pode copiar ou apagar seus registros aqui.</p>
          <label className="check"><input type="checkbox" required checked={form.consent}
            onChange={(event) => put('consent', event.target.checked)} />Autorizo o armazenamento local dos dados do treino e das medidas que eu registrar.</label>
        </>}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          {step > 0 && <button type="button" className="button outline" onClick={() => { setStep(step - 1); setError('') }}><ArrowLeft size={17} /> Etapa anterior</button>}
          <button className="button primary" type="submit">{step < 3 ? 'Continuar' : editing ? 'Salvar alterações' : 'Gerar minha ficha'}<ArrowRight size={18} /></button>
        </div>
      </form>
    </section>
    <section className="panel form-panel data-controls"><h2>Seus dados</h2>
      <p className="muted">O backup inclui os registros corporais e as fotos opcionais. Guarde o arquivo em um local privado.</p>
      <div className="actions">
        {personal && <button type="button" className="button outline" onClick={() => { downloadBackup(data); setNotice('Backup preparado. Confira os downloads do navegador.') }}><Download size={17} />Exportar backup</button>}
        <label className="button outline file-button"><Upload size={17} />Selecionar backup<input type="file" aria-label="Selecionar backup"
          accept=".json,application/json" onChange={(event) => { void loadFile(event.currentTarget.files?.[0]); event.currentTarget.value = '' }} /></label>
        {personal && <button type="button" className="button danger" onClick={() => setRemove(true)}>Excluir dados</button>}
      </div>
      {notice && <p role="status">{notice}</p>}
      {backup && <div className="notice" role="group" aria-label="Confirmar restauração">
        <p>Restaurar o perfil de {backup.profile.name}? {personal && 'Os registros deste perfil serão substituídos.'}</p>
        <div className="actions"><button className="button outline" onClick={() => setBackup(null)}>Cancelar</button>
          <button className="button primary" onClick={async () => {
            const safeExercise = ({ exerciseId }: { exerciseId: string }) => {
              const item = exercisesById.get(exerciseId)
              return item && eligible(item, backup.profile)
            }
            const safeProfile = !backup.profile.restrictions
            const safeToResume = safeProfile && backup.draft?.workout.exercises.every(safeExercise)
            const safePlan = safeProfile && backup.plan.workouts.every((workout) => workout.exercises.every(safeExercise))
            const refreshed = { ...backup, draft: safeToResume ? backup.draft : null,
              plan: safePlan ? backup.plan : generatePlan(backup.profile, backup.sessions) }
            if (await save(refreshed)) navigate('/')
          }}>Restaurar backup</button></div></div>}
      {remove && <div className="notice" role="group" aria-label="Confirmar exclusão">
        <p>Apagar perfil, histórico, sessão em andamento e medidas deste navegador?</p>
        <div className="actions"><button className="button outline" onClick={() => setRemove(false)}>Cancelar</button>
          <button className="button danger" onClick={async () => { if (await save(null)) navigate('/') }}>Apagar meus dados</button></div></div>}
    </section>
  </>
}

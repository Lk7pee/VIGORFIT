import { useEffect, useRef, useState } from 'react'
import { Activity, BarChart3, CircleUserRound, Dumbbell, House, Sparkles, UserRound, WifiOff, Zap } from 'lucide-react'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router'
import { Body, Progress } from './Progress'
import { CardioPage, Mobility } from './Complementary'
import { Recommend } from './Recommend'
import { Dashboard } from './Dashboard'
import { ProfilePage } from './ProfilePage'
import { SessionPage, SessionSummary } from './SessionPage'
import { Workouts } from './Workouts'
import { Brand } from './ui'
import { snapshotSchema, type Snapshot, type Workout } from './model'
import { indexedRepository } from './storage'
import { createDemo, startDraft } from './training'

const repo = indexedRepository('vigor-fit-v1:' + new URL('.', document.baseURI).pathname)
const links = [
  { to: '/', label: 'Início', icon: House },
  { to: '/treinos', label: 'Treinos', icon: Dumbbell },
  { to: '/progresso', label: 'Progresso', icon: BarChart3 },
  { to: '/vigor-ai', label: 'Vigor AI', icon: Sparkles },
  { to: '/perfil', label: 'Perfil', icon: UserRound },
]

function SummaryRoute({ data }: { data: Snapshot }) {
  const { id } = useParams()
  return <SessionSummary data={data} id={id ?? ''} />
}

export default function App() {
  const [data, setData] = useState(createDemo)
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [storageError, setStorageError] = useState('')
  const [offline, setOffline] = useState(!navigator.onLine)
  const revision = useRef(0)
  const saving = useRef(false)
  const navigate = useNavigate()
  const { pathname } = useLocation()

  useEffect(() => {
    let cancelled = false
    repo.read().then((record) => {
      if (cancelled) return
      if (record.data) setData(snapshotSchema.parse(record.data))
      revision.current = record.revision
    }).catch(() => {
      if (cancelled) return
      setUnavailable(true)
      setStorageError('Não foi possível abrir seus dados. Recarregue a página ou confira as permissões de armazenamento.')
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    const onStatus = () => setOffline(!navigator.onLine)
    window.addEventListener('online', onStatus)
    window.addEventListener('offline', onStatus)
    return () => { window.removeEventListener('online', onStatus); window.removeEventListener('offline', onStatus) }
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
    document.getElementById('conteudo')?.focus({ preventScroll: true })
  }, [pathname])

  async function save(next: Snapshot | null) {
    if (next?.profile.demo) { setData(next); return true }
    if (unavailable || saving.current) return false
    saving.current = true
    setStorageError('')
    try {
      const record = next ? snapshotSchema.parse(next) : null
      revision.current = await repo.write(record, revision.current)
      setData(record ?? createDemo())
      return true
    } catch (error) {
      setStorageError(error instanceof Error && /Outra aba/.test(error.message) ? error.message
        : 'Não foi possível salvar seus dados. Confira o espaço do navegador e tente novamente.')
      return false
    } finally { saving.current = false }
  }

  async function start(workout: Workout) {
    if (data.draft || await save({ ...data, draft: startDraft(workout) })) navigate('/sessao')
  }

  const initials = data.profile.demo ? 'VF' : data.profile.name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toLocaleUpperCase('pt-BR')).join('')
  return <>
    <a href="#conteudo" className="skip-link" onClick={(event) => { event.preventDefault(); document.getElementById('conteudo')?.focus() }}>Pular para o conteúdo</a>
    <aside className="sidebar">
      <Brand />
      <div className="nav-wrap"><p className="eyebrow muted nav-label">MENU PRINCIPAL</p>
        <nav aria-label="Navegação principal">{links.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to}
          end={to === '/'} className={({ isActive }) => isActive || (to === '/treinos' && pathname === '/sessao') ? 'active' : ''}>
          <Icon size={20} aria-hidden="true" /><span>{label}</span></NavLink>)}</nav>
      </div>
      <div className="sidebar-bottom">
        <div className="local-pill">{offline ? <WifiOff size={16} /> : <Activity size={17} />} {offline ? 'Você está offline' : 'Dados no dispositivo'}</div>
        <Link to="/perfil" className="sidebar-profile"><span className="avatar">{initials}</span><span><strong>{data.profile.demo ? 'Perfil demonstração' : data.profile.name}</strong>
          <small>{data.profile.demo ? 'Explore o Vigor Fit' : 'Perfil local'}</small></span><CircleUserRound size={17} className="profile-icon" /></Link>
      </div>
    </aside>
    <header className="mobile-head"><Brand /><Link to="/perfil" className="avatar" aria-label="Abrir perfil">{initials}</Link></header>
    <main className="main" id="conteudo" tabIndex={-1}>
      {storageError && <p className="notice error" role="alert">{storageError}</p>}
      {loading ? <div className="loading" role="status"><Zap size={26} />Carregando Vigor Fit…</div> : <Routes>
        <Route index element={<Dashboard data={data} start={start} offline={offline} />} />
        <Route path="configurar" element={data.profile.demo ? <ProfilePage key="setup" data={data} save={save} setup /> : <Navigate to="/" replace />} />
        <Route path="perfil" element={<ProfilePage key={data.profile.demo ? 'profile-demo' : 'profile-personal'} data={data} save={save} />} />
        <Route path="treinos" element={<Workouts data={data} start={start} save={save} />} />
        <Route path="treinos/cardio" element={<CardioPage data={data} save={save} />} />
        <Route path="treinos/mobilidade" element={<Mobility data={data} save={save} />} />
        <Route path="sessao" element={<SessionPage data={data} save={save} />} />
        <Route path="progresso" element={<Progress data={data} />} />
        <Route path="progresso/corpo" element={<Body data={data} save={save} />} />
        <Route path="progresso/:id" element={<SummaryRoute data={data} />} />
        <Route path="vigor-ai" element={<Recommend data={data} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>}
    </main>
  </>
}

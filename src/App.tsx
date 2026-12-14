import { useEffect, useState, type ReactNode } from 'react'
import { Activity, BarChart3, CircleUserRound, Dumbbell, House, Sparkles, UserRound, WifiOff, Zap } from 'lucide-react'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router'
import { AccountPanel, LogoutButton, Migration } from './AccountPanel'
import { AuthPage, PublicFrame, Resend, Welcome } from './AuthPage'
import { Body, Progress } from './Progress'
import { CardioPage, Mobility } from './Complementary'
import { Recommend } from './Recommend'
import { Dashboard } from './Dashboard'
import { ProfilePage, type Save } from './ProfilePage'
import { SessionPage, SessionSummary } from './SessionPage'
import { Workouts } from './Workouts'
import { Brand, PageTitle } from './ui'
import type { Snapshot, Workout } from './model'
import { allowedWorkout, createDemo, startDraft } from './training'
import { useAccess, type Account } from './useAccess'
import { useAccountData } from './useAccountData'
import { downloadBackup } from './storage'
import { appBase, emailAuthAvailable } from './supabase'

const links = [
  { to: '/', label: 'Início', icon: House },
  { to: '/treinos', label: 'Treinos', icon: Dumbbell },
  { to: '/progresso', label: 'Progresso', icon: BarChart3 },
  { to: '/vigor-ai', label: 'Vigor AI', icon: Sparkles },
  { to: '/perfil', label: 'Perfil', icon: UserRound },
]
const demoKey = `vigor-fit-demo:${appBase.pathname}`

function demoPreference(value?: boolean) {
  try {
    if (value === undefined) return sessionStorage.getItem(demoKey) === 'yes'
    if (value) sessionStorage.setItem(demoKey, 'yes')
    else sessionStorage.removeItem(demoKey)
  } catch { /* Demo remains available in memory. */ }
  return false
}

function SummaryRoute({ data }: { data: Snapshot }) {
  const { id } = useParams()
  return <SessionSummary data={data} id={id ?? ''} />
}

function Loading({ children }: { children: ReactNode }) {
  return <PublicFrame><div className="loading" role="status"><Zap size={26} />{children}</div></PublicFrame>
}

function DemoEntrance({ open }: { open(): void }) {
  const navigate = useNavigate()
  useEffect(() => { open(); navigate('/', { replace: true }) }, [open, navigate])
  return <Loading>Abrindo a demonstração…</Loading>
}

function DemoWorkspace({ close }: { close(): void }) {
  const [data, setData] = useState(createDemo)
  return <Workspace data={data} save={async (next) => {
    if (!next?.profile.demo) return false
    setData(next)
    return true
  }} demoExit={close} profile={<section className="panel form-panel">
    <h2>Perfil de demonstração</h2><p className="muted">Experimente os treinos e registros com os dados fictícios desta sessão.</p>
    {emailAuthAvailable ? <Link className="button primary" to="/criar-conta">Criar minha conta</Link> : <p className="notice">O cadastro será habilitado após a validação do envio de e-mails.</p>}
  </section>} />
}

function AccountWorkspace({ account, accessError }: { account: Account; accessError: string }) {
  const state = useAccountData(account.id, !account.offline)
  const { pathname } = useLocation()
  const syncInfo = <>
    {(state.storageError || state.syncError || accessError) && <p role="status" className="notice">{state.storageError || state.syncError || accessError}</p>}
    {state.conflict && <section className="panel form-panel"><h2>Duas versões dos seus dados</h2>
      <p className="muted">Outro aparelho mudou seus registros. Escolha a versão que deseja manter. Exporte uma cópia antes de substituir registros.</p>
      <div className="actions">
        {state.data && <button className="button outline" onClick={() => downloadBackup(state.data!)}>Exportar dados deste aparelho</button>}
        <button className="button outline" disabled={account.offline || state.busy} onClick={() => void state.reconcile('cloud')}>Usar versão da nuvem</button>
        <button className="button primary" disabled={account.offline || state.busy} onClick={() => void state.reconcile('local')}>Usar versão deste aparelho</button>
      </div>
    </section>}
  </>
  if (!state.ready) {
    if (!state.syncError && !state.storageError && !account.offline) return <Loading>Carregando sua conta…</Loading>
    return <PublicFrame><div className="access-content"><PageTitle title="Carregar meus dados" subtitle="Conecte-se para acessar sua conta pela primeira vez neste aparelho." />
      {syncInfo}<div className="actions"><button className="button primary" disabled={state.busy || account.offline}
        onClick={() => void state.reconcile()}>Tentar novamente</button><LogoutButton /></div></div></PublicFrame>
  }
  const migration = <Migration data={state.data} save={state.save} account={account} />
  const accountPanel = <AccountPanel account={account} pending={state.pending} />
  if (!state.data) {
    if (pathname !== '/configurar' && pathname !== '/perfil') return <Navigate to="/configurar" replace />
    return <PublicFrame><div className="access-content wide-access">
      {syncInfo}{migration}<ProfilePage name={account.name} data={null} save={state.save} />{accountPanel}
    </div></PublicFrame>
  }
  return <Workspace data={state.data} save={state.save}
    cloudStatus={state.pending ? 'Alterações pendentes' : 'Conta sincronizada'}
    feedback={syncInfo} profile={<>{migration}<ProfilePage data={state.data} save={state.save} />{accountPanel}</>} />
}

function Workspace({ data, save, demoExit, profile, cloudStatus, feedback }: {
  data: Snapshot; save: Save; demoExit?(): void; profile: ReactNode; cloudStatus?: string; feedback?: ReactNode
}) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [offline, setOffline] = useState(!navigator.onLine)
  const [startError, setStartError] = useState('')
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

  async function start(workout: Workout) {
    setStartError('')
    if (!allowedWorkout(data.draft?.workout ?? workout, data.profile)) {
      setStartError('A ficha tem exercícios fora das suas preferências atuais. Recalcule-a antes de iniciar.')
      return
    }
    if (data.draft || await save({ ...data, draft: startDraft(workout) })) navigate('/sessao')
  }

  const initials = data.profile.demo ? 'VF' : data.profile.name.split(/\s+/).slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase('pt-BR')).join('')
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
        <div className="local-pill">{offline ? <WifiOff size={16} /> : <Activity size={17} />} {offline ? 'Você está offline' : cloudStatus ?? 'Demonstração'}</div>
        <Link to="/perfil" className="sidebar-profile"><span className="avatar">{initials}</span><span><strong>{data.profile.demo ? 'Perfil demonstração' : data.profile.name}</strong>
          <small>{data.profile.demo ? 'Explore o Vigor Fit' : 'Seu perfil de atleta'}</small></span><CircleUserRound size={17} className="profile-icon" /></Link>
      </div>
    </aside>
    <header className="mobile-head"><Brand /><Link to="/perfil" className="avatar" aria-label="Abrir perfil">{initials}</Link></header>
    <main className="main" id="conteudo" tabIndex={-1}>
      {demoExit && <div className="demo-banner"><span className="status-tag"><i />MODO DEMONSTRAÇÃO</span>
        <button className="button outline" onClick={demoExit}>Sair da demonstração</button></div>}
      {feedback}
      {startError && <p className="notice error" role="alert">{startError}</p>}
      <Routes>
        <Route index element={<Dashboard data={data} start={start} offline={offline} />} />
        <Route path="configurar" element={<Navigate to="/" replace />} />
        <Route path="perfil" element={profile} />
        <Route path="treinos" element={<Workouts data={data} start={start} save={save} />} />
        <Route path="treinos/cardio" element={<CardioPage data={data} save={save} />} />
        <Route path="treinos/mobilidade" element={<Mobility data={data} save={save} />} />
        <Route path="sessao" element={<SessionPage data={data} save={save} />} />
        <Route path="progresso" element={<Progress data={data} />} />
        <Route path="progresso/corpo" element={<Body data={data} save={save} />} />
        <Route path="progresso/:id" element={<SummaryRoute data={data} />} />
        <Route path="vigor-ai" element={<Recommend data={data} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </main>
  </>
}

export default function App() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { account, loading, accessError } = useAccess()
  const [demo, setDemo] = useState(() => demoPreference())
  const clearDemo = () => { demoPreference(false); setDemo(false) }
  const authRoute = ['/criar-conta', '/entrar', '/recuperar', '/confirmar', '/redefinir', '/reenviar'].includes(pathname)
  useEffect(() => {
    if (account || authRoute) { demoPreference(false); setDemo(false) }
  }, [account, authRoute])

  if (authRoute) return <Routes>
    <Route path="/criar-conta" element={account ? <Navigate to="/" replace /> : <AuthPage key={pathname} mode="signup" />} />
    <Route path="/entrar" element={account ? <Navigate to="/" replace /> : <AuthPage key={pathname} mode="login" />} />
    <Route path="/recuperar" element={<AuthPage key={pathname} mode="forgot" />} />
    <Route path="/confirmar" element={<AuthPage key={pathname} mode="confirm" />} />
    <Route path="/redefinir" element={<AuthPage key={pathname} mode="reset" />} />
    <Route path="/reenviar" element={<Resend />} />
  </Routes>
  if (loading) return <Loading>Verificando a sessão…</Loading>
  if (account) return <AccountWorkspace key={account.id} account={account} accessError={accessError} />
  if (pathname === '/demonstracao') return <DemoEntrance open={() => { demoPreference(true); setDemo(true) }} />
  if (demo) return <DemoWorkspace close={() => { clearDemo(); navigate('/', { replace: true }) }} />
  return pathname === '/' ? <Welcome /> : <Navigate to="/" replace />
}

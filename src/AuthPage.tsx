import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, Dumbbell, Eye, EyeOff, KeyRound, Play, ShieldCheck, UserRound } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router'
import { appBase, authMessage, emailAuthAvailable, supabase } from './supabase'
import { Back, Brand } from './ui'

export function PublicFrame({ children }: { children: ReactNode }) {
  return <div className="access-shell"><header><Brand /></header><main>{children}</main></div>
}

export function Welcome() {
  return <PublicFrame>
    <section className="welcome" aria-labelledby="welcome-title">
      <div className="welcome-copy">
        <p className="hero-kicker"><Dumbbell size={18} /> TREINAMENTO E PROGRESSO</p>
        <h1 id="welcome-title">Seu treino.<br />Sua evolução.<br /><span>Seu ritmo.</span></h1>
        <p>Seu treinador digital para acompanhar sua jornada, personalizar seus treinos e conquistar seus objetivos.</p>
        <div className="welcome-actions">
          {emailAuthAvailable ? <Link className="button primary" to="/criar-conta"><UserRound size={18} />Criar minha conta<ArrowRight size={17} /></Link> :
            <button className="button primary" type="button" disabled aria-describedby="email-auth-status"><UserRound size={18} />Cadastro temporariamente indisponível</button>}
          {!emailAuthAvailable && <p className="notice" id="email-auth-status" role="status">O envio de confirmação e recuperação de e-mail ainda não foi validado para produção.</p>}
          <Link className="button outline" to="/entrar"><KeyRound size={18} />Já tenho uma conta — entrar</Link>
          <Link className="button outline" to="/demonstracao"><Play size={17} />Conhecer o aplicativo — modo demonstração</Link>
        </div>
      </div>
    </section>
  </PublicFrame>
}

export function DataTerms() {
  return <section className="data-terms"><h2>Termos de uso e privacidade</h2>
    <p>O Vigor Fit oferece acompanhamento de treino para adultos. Valide a ficha com um profissional habilitado se tiver dores ou restrições.</p>
    <p>A conta usa seu e-mail para autenticação e recuperação de acesso. Com sua autorização, o aplicativo guarda preferências, registros de treino, medidas e fotos opcionais em uma área privada do Supabase e em uma cópia offline neste aparelho.</p>
    <p>No perfil, você pode exportar ou excluir seus registros, retirar sua autorização apagando a conta e sair deste aparelho. Em dispositivos compartilhados, encerre a sessão ao terminar. A cópia offline permanece vinculada à conta que a criou até a limpeza local ou exclusão confirmada.</p>
  </section>
}

const pages = {
  signup: { title: 'Crie sua conta', subtitle: 'Confirme seu e-mail para configurar seu perfil de atleta.' },
  login: { title: 'Entre no Vigor Fit', subtitle: 'Acesse sua ficha, seus treinos e seu histórico.' },
  forgot: { title: 'Recupere sua senha', subtitle: 'Informe o e-mail usado na sua conta.' },
  confirm: { title: 'Confirme seu e-mail', subtitle: 'Abra seu acesso ao Vigor Fit.' },
  reset: { title: 'Redefina sua senha', subtitle: 'Escolha uma nova senha para sua conta.' },
}
type Mode = keyof typeof pages

export function PasswordField({ label, name, autoComplete, minimum = 1 }: { label: string; name: string; autoComplete: string; minimum?: number }) {
  const [visible, setVisible] = useState(false)
  return <label>{label}<span className="password-field">
    <input name={name} type={visible ? 'text' : 'password'} autoComplete={autoComplete} minLength={minimum} maxLength={128} required />
    <button type="button" className="icon-button" aria-label={visible ? `Ocultar ${label.toLowerCase()}` : `Mostrar ${label.toLowerCase()}`}
      aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button>
  </span></label>
}

export function AuthPage({ mode }: { mode: Mode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const [token] = useState(() => new URLSearchParams(location.search).get('token_hash'))
  const [resetReady, setResetReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const { title, subtitle } = pages[mode]
  const backend = supabase
  const emailAction = mode === 'signup' || mode === 'forgot'
  const submitAllowed = !!backend && !busy && (!emailAction || emailAuthAvailable)
  const needsToken = mode === 'confirm' || (mode === 'reset' && !resetReady)

  useEffect(() => {
    if (location.search && (mode === 'confirm' || mode === 'reset')) navigate(location.pathname, { replace: true })
  }, [location.pathname, location.search, mode, navigate])

  async function verify() {
    if (!backend || !token || busy) return
    setError('')
    setBusy(true)
    try {
      const { error } = await backend.auth.verifyOtp({ token_hash: token, type: mode === 'confirm' ? 'email' : 'recovery' })
      if (error) setError(authMessage(error))
      else if (mode === 'confirm') navigate('/', { replace: true })
      else setResetReady(true)
    } catch { setError('Não foi possível verificar o link. Confira a conexão e tente novamente.') }
    finally { setBusy(false) }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!backend || busy) return
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) ?? '')
    const email = text('email').trim().toLowerCase()
    const password = text('password')
    setError(''); setMessage('')
    if ((mode === 'signup' || mode === 'reset') && password !== text('confirmation')) {
      setError('As duas senhas devem ser iguais.')
      return
    }
    const name = text('name').trim()
    if (mode === 'signup' && (name.length < 2 || !form.has('terms') || !form.has('consent'))) {
      setError('Informe seu nome e confirme os dois aceites abaixo.')
      return
    }
    setBusy(true)
    try {
      if (mode === 'signup') {
        const response = await backend.auth.signUp({ email, password, options: { emailRedirectTo: appBase.href,
          data: { display_name: name, terms_version: '1.1', privacy_version: '1.1', consent: true } } })
        if (response.error && !['user_already_exists', 'email_exists'].includes(response.error.code ?? '')) setError(authMessage(response.error))
        else if (response.data.session) {
          await backend.auth.signOut({ scope: 'local' })
          setError('A confirmação de e-mail precisa estar habilitada para concluir o cadastro.')
        } else setMessage('Se o endereço puder ser cadastrado, você receberá a mensagem de confirmação. Se já tiver conta, entre ou recupere a senha.')
      } else if (mode === 'login') {
        const response = await backend.auth.signInWithPassword({ email, password })
        if (response.error) setError(authMessage(response.error))
      } else if (mode === 'forgot') {
        const response = await backend.auth.resetPasswordForEmail(email, { redirectTo: appBase.href })
        if (response.error) setError(authMessage(response.error))
        else setMessage('Se houver uma conta para esse endereço, você receberá um e-mail para redefinir a senha.')
      } else if (mode === 'reset' && resetReady) {
        const response = await backend.auth.updateUser({ password })
        if (response.error) setError(authMessage(response.error))
        else {
          await backend.auth.signOut({ scope: 'local' })
          navigate('/entrar', { replace: true, state: { reset: true } })
        }
      }
    } catch { setError('Não foi possível concluir. Confira a conexão e tente novamente.') }
    finally { setBusy(false) }
  }

  return <PublicFrame><div className="access-content">
    <Back to="/">Voltar à entrada</Back>
    <section className="panel form-panel access-panel">
      <div className="tile-icon violet"><ShieldCheck size={21} /></div>
      <h1>{title}</h1><p className="muted">{subtitle}</p>
      {mode === 'login' && location.state?.reset && <p className="notice" role="status">Senha atualizada. Entre com sua nova senha.</p>}
      {!backend && <p className="notice" role="status">A autenticação do Vigor Fit ainda não está configurada. Você pode conhecer o aplicativo pelo modo demonstração.</p>}
      {emailAction && !emailAuthAvailable && <p className="notice" role="status">Este recurso será habilitado após a validação do envio real de e-mails. O login de contas existentes continua disponível.</p>}
      {mode === 'login' && !emailAuthAvailable && <p className="notice" role="status">A recuperação de senha está temporariamente indisponível enquanto o envio de e-mails não for validado.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="notice" role="status">{message}</p>}
      {emailAction && !emailAuthAvailable ? null : needsToken ? (token ?
        <button className="button primary" type="button" disabled={!submitAllowed} onClick={() => void verify()}>
          {busy ? 'Verificando…' : mode === 'confirm' ? 'Confirmar e-mail' : 'Verificar link de recuperação'}
        </button> : <p className="notice">Abra o link enviado ao seu e-mail. Se o link venceu, solicite outro.</p>
      ) : <form onSubmit={submit} aria-busy={busy}>
        {mode === 'signup' && <label>Nome ou apelido<input name="name" autoComplete="nickname" required minLength={2} maxLength={50} /></label>}
        {mode !== 'reset' && <label>E-mail<input type="email" name="email" autoComplete="email" required maxLength={254} /></label>}
        {mode !== 'forgot' && <PasswordField label={mode === 'reset' ? 'Nova senha' : 'Senha'} name="password"
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minimum={mode === 'login' ? 1 : 12} />}
        {(mode === 'signup' || mode === 'reset') && <>
          <p className="muted">Use pelo menos 12 caracteres.</p>
          <PasswordField label="Confirme a senha" name="confirmation" autoComplete="new-password" minimum={12} />
        </>}
        {mode === 'signup' && <>
          <details className="exercise-row"><summary>Leia os termos de uso e privacidade</summary><DataTerms /></details>
          <label className="check"><input type="checkbox" name="terms" required />Aceito os termos de uso.</label>
          <label className="check"><input type="checkbox" name="consent" required />Autorizo o tratamento dos dados descritos no aviso de privacidade.</label>
        </>}
        <button className="button primary wide" disabled={!submitAllowed} type="submit">{busy ? 'Aguarde…' :
          mode === 'signup' ? 'Criar minha conta' : mode === 'login' ? 'Entrar' : mode === 'forgot' ? 'Enviar link de recuperação' : 'Salvar nova senha'}</button>
      </form>}
      <nav className="actions" aria-label="Opções de acesso">
        {mode !== 'login' && <Link className="text-link" to="/entrar">Entrar</Link>}
        {emailAuthAvailable && mode !== 'signup' && <Link className="text-link" to="/criar-conta">Criar conta</Link>}
        {emailAuthAvailable && mode !== 'forgot' && <Link className="text-link" to="/recuperar">Esqueci minha senha</Link>}
        {emailAuthAvailable && mode === 'confirm' && <Link className="text-link" to="/reenviar">Reenviar confirmação</Link>}
      </nav>
    </section>
  </div></PublicFrame>
}

export function Resend() {
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  return <PublicFrame><div className="access-content"><Back to="/entrar">Voltar ao login</Back>
    <section className="panel form-panel access-panel"><h1>Reenviar confirmação</h1>
      {!emailAuthAvailable && <p className="notice" role="status">O envio de e-mails ainda não foi validado para produção. Tente novamente quando esse serviço estiver disponível.</p>}
      {emailAuthAvailable && <form onSubmit={async (event) => {
        event.preventDefault()
        if (!supabase || busy) return
        setBusy(true)
        try {
          const email = String(new FormData(event.currentTarget).get('email')).trim().toLowerCase()
          const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: appBase.href } })
          setNotice(error ? authMessage(error) : 'Se a conta aguarda confirmação, um novo link será enviado.')
        } catch { setNotice('Não foi possível reenviar agora. Confira a conexão.') }
        finally { setBusy(false) }
      }}><label>E-mail<input name="email" type="email" autoComplete="email" required /></label>
        <button className="button primary" disabled={busy || !supabase}>Reenviar confirmação</button></form>}
      {!supabase && <p className="notice">A autenticação ainda não está configurada.</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
    </section></div></PublicFrame>
}

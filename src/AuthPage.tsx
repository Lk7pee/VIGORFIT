import { useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, Dumbbell, Eye, EyeOff, KeyRound, Play, ShieldCheck, UserRound } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { authMessage, supabase } from './supabase'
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
          <Link className="button primary" to="/criar-conta"><UserRound size={18} />Criar minha conta<ArrowRight size={17} /></Link>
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
    <p>A conta usa seu e-mail e senha para autenticação. Com sua autorização, o aplicativo guarda preferências, registros de treino, medidas e fotos opcionais em uma área privada do Supabase e em uma cópia offline neste aparelho.</p>
      <p>O Vigor AI processa e guarda o histórico de conversa neste navegador. Você pode apagá-lo na tela do chat. A internet é usada pelo chat para baixar os arquivos do modelo quando necessário.</p>
    <p>No perfil, você pode exportar ou excluir seus registros, retirar sua autorização apagando a conta e sair deste aparelho. Em dispositivos compartilhados, encerre a sessão ao terminar. A cópia offline permanece vinculada à conta que a criou até a limpeza local ou exclusão confirmada.</p>
  </section>
}

export function PasswordField({ label, name, autoComplete, minimum = 1 }: { label: string; name: string; autoComplete: string; minimum?: number }) {
  const [visible, setVisible] = useState(false)
  return <label>{label}<span className="password-field">
    <input name={name} type={visible ? 'text' : 'password'} autoComplete={autoComplete} minLength={minimum} maxLength={128} required />
    <button type="button" className="icon-button" aria-label={visible ? `Ocultar ${label.toLowerCase()}` : `Mostrar ${label.toLowerCase()}`}
      aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button>
  </span></label>
}

export function AuthPage({ mode }: { mode: 'signup' | 'login' }) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const signup = mode === 'signup'
  const title = signup ? 'Crie sua conta' : 'Entre no Vigor Fit'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || busy) return
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email') ?? '').trim().toLowerCase()
    const password = String(form.get('password') ?? '')
    const confirmation = String(form.get('confirmation') ?? '')
    const name = String(form.get('name') ?? '').trim()
    setError('')
    if (signup && password !== confirmation) { setError('As duas senhas devem ser iguais.'); return }
    if (signup && (name.length < 2 || !form.has('terms') || !form.has('consent'))) {
      setError('Informe seu nome e confirme os dois aceites abaixo.')
      return
    }
    setBusy(true)
    try {
      if (signup) {
        const response = await supabase.auth.signUp({ email, password, options: {
          data: { display_name: name, terms_version: '1.1', privacy_version: '1.1', consent: true },
        } })
        if (response.error) {
          setError(['user_already_exists', 'email_exists'].includes(response.error.code ?? '')
            ? 'Este e-mail já possui uma conta. Entre com sua senha.' : authMessage(response.error))
          return
        }
        if (response.data.session) {
          navigate('/', { replace: true })
          return
        }
        const login = await supabase.auth.signInWithPassword({ email, password })
        if (login.error) setError('A conta foi criada, mas a sessão não abriu. Tente entrar com seu e-mail e senha.')
        else navigate('/', { replace: true })
      } else {
        const response = await supabase.auth.signInWithPassword({ email, password })
        if (response.error) setError(authMessage(response.error))
        else navigate('/', { replace: true })
      }
    } catch { setError('Não foi possível concluir. Confira a conexão e tente novamente.') }
    finally { setBusy(false) }
  }

  return <PublicFrame><div className="access-content">
    <Back to="/">Voltar à entrada</Back>
    <section className="panel form-panel access-panel">
      <div className="tile-icon violet"><ShieldCheck size={21} /></div>
      <h1>{title}</h1>
      <p className="muted">{signup ? 'Entre no Vigor Fit assim que sua conta for criada.' : 'Acesse sua ficha, seus treinos e seu histórico.'}</p>
      {!supabase && <p className="notice" role="status">A autenticação do Vigor Fit ainda não está configurada. Você pode conhecer o aplicativo pelo modo demonstração.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <form onSubmit={submit} aria-busy={busy}>
        {signup && <label>Nome ou apelido<input name="name" autoComplete="nickname" required minLength={2} maxLength={50} /></label>}
        <label>E-mail<input type="email" name="email" autoComplete="email" required maxLength={254} /></label>
        <PasswordField label="Senha" name="password" autoComplete={signup ? 'new-password' : 'current-password'} minimum={signup ? 12 : 1} />
        {signup && <>
          <p className="muted">Use pelo menos 12 caracteres.</p>
          <PasswordField label="Confirme a senha" name="confirmation" autoComplete="new-password" minimum={12} />
          <details className="exercise-row"><summary>Leia os termos de uso e privacidade</summary><DataTerms /></details>
          <label className="check"><input type="checkbox" name="terms" required />Aceito os termos de uso.</label>
          <label className="check"><input type="checkbox" name="consent" required />Autorizo o tratamento dos dados descritos no aviso de privacidade.</label>
        </>}
        <button className="button primary wide" disabled={!supabase || busy} type="submit">{busy ? 'Aguarde…' : signup ? 'Criar minha conta' : 'Entrar'}</button>
      </form>
      <nav className="actions" aria-label="Opções de acesso">
        {signup ? <Link className="text-link" to="/entrar">Já tenho uma conta</Link> : <>
          <Link className="text-link" to="/criar-conta">Criar conta</Link>
          <Link className="text-link" to="/recuperar">Esqueci minha senha</Link>
        </>}
      </nav>
    </section>
  </div></PublicFrame>
}

export function PasswordHelp() {
  return <PublicFrame><div className="access-content"><Back to="/entrar">Voltar ao login</Back>
    <section className="panel form-panel access-panel"><div className="tile-icon violet"><ShieldCheck size={21} /></div>
      <h1>Esqueceu a senha?</h1>
      <p>O Vigor Fit não envia e-mails de recuperação. Peça ao responsável pelo aplicativo para redefinir sua senha com segurança.</p>
      <p className="muted">Depois, entre com a nova senha e altere-a em Perfil → Alterar senha.</p>
    </section></div></PublicFrame>
}

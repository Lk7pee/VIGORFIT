import { useEffect, useState, type FormEvent } from 'react'
import { Download, LogOut, ShieldCheck } from 'lucide-react'
import { DataTerms, PasswordField } from './AuthPage'
import { snapshotSchema, type Snapshot } from './model'
import type { Save } from './ProfilePage'
import { downloadBackup } from './storage'
import { appBase, authMessage, sessionKey, supabase } from './supabase'
import { clearVerifiedSession, type Account } from './useAccess'
import { accountRepository, legacyClaimKey, legacyRepository, mergeLegacy } from './useAccountData'
import { safeImportedSnapshot } from './training'
import { accountChatKey, chatRepository } from './vigorChat'

export function Migration({ account, data, save }: { account: Account; data: Snapshot | null; save: Save }) {
  const [legacy, setLegacy] = useState<Snapshot | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    try {
      if (localStorage.getItem(legacyClaimKey)) return
    } catch { /* IndexedDB retrieval can still be available. */ }
    void legacyRepository.read().then(({ data }) => {
      const parsed = snapshotSchema.safeParse(data)
      if (active && parsed.success && !parsed.data.profile.demo) setLegacy(parsed.data)
    }).catch(() => { if (active) setError('Não foi possível verificar os dados da versão anterior neste aparelho.') })
    return () => { active = false }
  }, [account.id])

  async function importLegacy(old: Snapshot) {
    const candidate = data ? mergeLegacy(data, old) : old
    if (await save(safeImportedSnapshot(candidate))) {
      try { localStorage.setItem(legacyClaimKey, account.id) } catch { /* Data is already stored under the account. */ }
      setLegacy(null)
    }
  }

  if (dismissed || !legacy) return error ? <p className="notice" role="status">{error}</p> : null
  return <section className="panel form-panel data-controls"><h2>Dados da versão anterior</h2>
    <p className="muted">{data
      ? 'Encontramos registros antigos neste aparelho. Você pode incluir as atividades e medidas antigas, mantendo o perfil e a ficha desta conta.'
      : 'Encontramos um perfil antigo neste aparelho. Importe apenas se os dados forem seus.'}</p>
    <div className="actions">
      <button className="button primary" onClick={() => void importLegacy(legacy)}>{data ? 'Mesclar registros antigos' : 'Importar para minha conta'}</button>
      <button className="button outline" onClick={() => downloadBackup(legacy)}><Download size={16} />Baixar cópia</button>
      <button className="button outline" onClick={() => setDismissed(true)}>Agora não</button>
    </div>
  </section>
}

export function LogoutButton({ pending = false }: { pending?: boolean }) {
  const [busy, setBusy] = useState(false)
  async function logout() {
    if (!supabase || busy) return
    setBusy(true)
    clearVerifiedSession()
    try {
      const result = await supabase.auth.signOut({ scope: 'local' })
      if (result.error) throw result.error
    } catch {
      // Clear the SDK's persisted credentials even if the device cannot revoke the session over the network.
      try { localStorage.removeItem(sessionKey); localStorage.removeItem(sessionKey + '-code-verifier') } catch { /* SDK memory ends when reloading. */ }
      window.location.replace(new URL('./#/', document.baseURI).href)
    } finally { setBusy(false) }
  }
  return <div className="actions">
    <button className="button outline" onClick={() => void logout()} disabled={busy}><LogOut size={17} />Sair da conta</button>
    {pending && <small className="muted">Alterações pendentes ficam neste aparelho até o próximo acesso com essa conta.</small>}
  </div>
}

export function AccountPanel({ account, pending }: { account: Account; pending: boolean }) {
  const [form, setForm] = useState<'password' | 'delete' | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || busy || account.offline || !navigator.onLine) return
    setMessage(''); setError('')
    const values = new FormData(event.currentTarget)
    const current = String(values.get('current') ?? '')
    const next = String(values.get('next') ?? '')
    if (form === 'password' && next !== values.get('confirmation')) { setError('As duas senhas devem ser iguais.'); return }
    setBusy(true)
    try {
      if (form === 'password') {
        const verification = await supabase.auth.signInWithPassword({ email: account.email, password: current })
        if (verification.error || verification.data.user?.id !== account.id) {
          setError('Confira a senha atual e tente novamente.')
          return
        }
        const { error } = await supabase.auth.updateUser({ password: next })
        if (error) setError(authMessage(error))
        else { setMessage('Senha atualizada.'); setForm(null) }
      } else if (form === 'delete') {
        const response = await supabase.functions.invoke('delete-account', { body: { password: current, accountId: account.id } })
        if (response.error || response.data?.code !== 'deleted') {
          setError('A exclusão não foi confirmada. Confira a senha e tente novamente com conexão.')
          return
        }
        const repo = accountRepository(account.id)
        try {
          await Promise.all([
            repo.update(() => null),
            chatRepository(appBase.pathname, accountChatKey(account.id)).erase(),
          ])
        } finally {
          clearVerifiedSession()
          const signOut = await supabase.auth.signOut({ scope: 'local' })
          if (signOut.error) {
            try { localStorage.removeItem(sessionKey) } catch { /* Reload also clears SDK memory. */ }
            window.location.replace(new URL('./#/', document.baseURI).href)
          }
        }
      }
    } catch { setError('Não foi possível concluir. Confira a conexão e tente novamente.') }
    finally { setBusy(false) }
  }

  return <section className="panel form-panel data-controls">
    <h2>Sua conta</h2>
    <p><strong>{account.name}</strong></p><p className="muted">{account.email}</p>
    <details className="exercise-row"><summary><ShieldCheck size={17} />Termos de uso e privacidade</summary><DataTerms /></details>
    <div className="actions account-actions">
      <button className="button outline" disabled={busy || account.offline} onClick={() => { setForm('password'); setError(''); setMessage('') }}>Alterar senha</button>
      <button className="button danger" disabled={busy || account.offline} onClick={() => { setForm('delete'); setError(''); setMessage('') }}>Excluir conta definitivamente</button>
      <LogoutButton pending={pending} />
    </div>
    {account.offline && <p className="notice">Conecte-se para alterar a senha ou excluir a conta.</p>}
    {form && <form className="account-action-form" aria-label={form === 'delete' ? 'Confirmar exclusão da conta' : 'Alterar senha'} onSubmit={submit}>
      {form === 'delete' && <p className="notice">Esta ação apaga a conta, o perfil, o histórico e as fotos do servidor. Exporte um backup antes se quiser guardar seus registros.</p>}
      <PasswordField label="Senha atual" name="current" autoComplete="current-password" />
      {form === 'password' && <><PasswordField label="Nova senha" name="next" minimum={12} autoComplete="new-password" />
        <PasswordField label="Confirme a nova senha" name="confirmation" minimum={12} autoComplete="new-password" /></>}
      <div className="form-actions"><button type="button" className="button outline" disabled={busy} onClick={() => setForm(null)}>Cancelar</button>
        <button type="submit" className={`button ${form === 'delete' ? 'danger' : 'primary'}`} disabled={busy || account.offline}>
          {busy ? 'Aguarde…' : form === 'delete' ? 'Confirmar exclusão da conta' : 'Salvar nova senha'}</button></div>
    </form>}
    {message && <p className="notice" role="status">{message}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>
}

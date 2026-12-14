import { createClient, type AuthError } from '@supabase/supabase-js'

const rawUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()
export const emailAuthAvailable = import.meta.env.VITE_EMAIL_AUTH_VERIFIED === 'true'
export const appBase = new URL('.', document.baseURI)
export const sessionKey = `vigor-fit-auth:${appBase.pathname}`

function isPublicKey(value: string) {
  if (value.startsWith('sb_publishable_')) return true
  try {
    const [, payload] = value.split('.')
    return JSON.parse(atob(payload.replaceAll('-', '+').replaceAll('_', '/'))).role === 'anon'
  } catch { return false }
}

function validEndpoint(value: string) {
  try {
    const { protocol, hostname, username, password, pathname, search, hash } = new URL(value)
    return !username && !password && pathname === '/' && !search && !hash
      && (protocol === 'https:' || (protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(hostname)))
  } catch { return false }
}

export const supabase = rawUrl && key && validEndpoint(rawUrl) && isPublicKey(key)
  ? createClient(rawUrl, key, { auth: {
    storageKey: sessionKey, flowType: 'pkce', detectSessionInUrl: false,
    persistSession: true, autoRefreshToken: true,
  } }) : null

export function authMessage(error: AuthError | { code?: string; message: string }) {
  const messages: Record<string, string> = {
    invalid_credentials: 'Confira o e-mail e a senha informados.',
    email_not_confirmed: 'Confirme seu e-mail antes de entrar.',
    weak_password: 'Escolha uma senha mais forte, com pelo menos 12 caracteres.',
    otp_expired: 'O link expirou ou já foi usado. Solicite um novo link.',
    same_password: 'Escolha uma senha diferente da atual.',
    validation_failed: 'Confira os campos informados e tente novamente.',
    over_email_send_rate_limit: 'Aguarde antes de solicitar outro e-mail.',
    over_request_rate_limit: 'Muitas tentativas. Aguarde um pouco e tente novamente.',
    email_address_not_authorized: 'O envio para este endereço ainda está indisponível. Tente mais tarde.',
    session_expired: 'Sua sessão expirou. Entre novamente.',
    reauthentication_needed: 'Entre novamente antes de alterar a senha.',
  }
  return messages[error.code ?? ''] ?? 'Não foi possível concluir agora. Verifique a conexão e tente novamente.'
}

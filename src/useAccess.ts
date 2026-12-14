import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { sessionKey, supabase } from './supabase'

export type Account = { id: string; email: string; name: string; offline: boolean }
const verifiedKey = sessionKey + ':verified'
const maxOfflineAge = 7 * 86400000

function identity(session: Session, offline: boolean): Account {
  const { id, email, user_metadata } = session.user
  return { id, email: email ?? '', name: typeof user_metadata.display_name === 'string' ? user_metadata.display_name : '', offline }
}

export function clearVerifiedSession() {
  try { localStorage.removeItem(verifiedKey) } catch { /* Auth may be disabled in this browser. */ }
}

function cachedIdentity() {
  try {
    const session = JSON.parse(localStorage.getItem(sessionKey) ?? 'null') as Session | null
    const record = JSON.parse(localStorage.getItem(verifiedKey) ?? 'null') as { id: string; at: number } | null
    if (!session?.user || !record || !session.access_token || !session.refresh_token
      || session.user.id !== record.id || Date.now() - record.at > maxOfflineAge) return null
    return identity(session, true)
  } catch { return null }
}

export function useAccess() {
  const [account, setAccount] = useState<Account | null>(null)
  const [loading, setLoading] = useState(!!supabase)
  const [accessError, setAccessError] = useState('')
  useEffect(() => {
    const client = supabase
    if (!client) return
    let generation = 0
    let active = true
    let timer = 0
    const stillCurrent = (ticket: number) => active && ticket === generation
    const timeout = () => cachedIdentity()
    async function determine(session: Session | null, ticket: number) {
      let next: Account | null = null
      let errorText = ''
      if (session && navigator.onLine) {
        try {
          const response = await client!.auth.getUser(session.access_token)
          if (!stillCurrent(ticket)) return
          if (response.data.user?.id === session.user.id && response.data.user.email_confirmed_at) {
            next = identity({ ...session, user: response.data.user }, false)
            try { localStorage.setItem(verifiedKey, JSON.stringify({ id: next.id, at: Date.now() })) } catch { /* Online auth is still available. */ }
          } else if (response.error?.name === 'AuthRetryableFetchError') next = timeout()
          else clearVerifiedSession()
        } catch { next = timeout() }
      } else if (!navigator.onLine) next = timeout()
      if (!stillCurrent(ticket)) return
      if (next?.offline) errorText = 'Dados deste aparelho. A sincronização será retomada quando a sessão for verificada.'
      setAccount(next)
      setAccessError(errorText)
      setLoading(false)
    }
    function refresh(session: Session | null) {
      window.clearTimeout(timer)
      const ticket = ++generation
      timer = window.setTimeout(() => { void determine(session, ticket) }, 0)
    }
    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        generation++
        window.clearTimeout(timer)
        clearVerifiedSession()
        setAccount(null)
        setLoading(false)
        setAccessError('')
      } else refresh(session)
    })
    const reconnect = () => {
      const ticket = ++generation
      void client.auth.getSession().then(({ data }) => { if (stillCurrent(ticket)) void determine(data.session, ticket) })
        .catch(() => { if (stillCurrent(ticket)) void determine(null, ticket) })
    }
    // The SDK emits INITIAL_SESSION after restoring its session; offline entry can use only a previously verified session.
    if (!navigator.onLine) reconnect()
    window.addEventListener('online', reconnect)
    window.addEventListener('offline', reconnect)
    return () => {
      active = false
      window.clearTimeout(timer)
      subscription.unsubscribe()
      window.removeEventListener('online', reconnect)
      window.removeEventListener('offline', reconnect)
    }
  }, [])
  return { account, loading, accessError }
}

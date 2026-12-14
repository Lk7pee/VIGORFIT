import { createClient } from 'npm:@supabase/supabase-js@2'

const url = Deno.env.get('SUPABASE_URL') ?? ''
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const publicKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const allowedOrigins = new Set([
  'https://lk7pee.github.io', 'http://127.0.0.1:4173', 'http://localhost:5173',
  ...(Deno.env.get('VIGOR_ALLOWED_ORIGINS') ?? '').split(',').map((value) => value.trim()).filter(Boolean),
])
const options = { auth: { persistSession: false, autoRefreshToken: false } }

Deno.serve(async (request) => {
  const origin = request.headers.get('origin')
  if (origin && !allowedOrigins.has(origin)) return new Response(null, { status: 403 })
  const headers = { 'content-type': 'application/json', vary: 'Origin',
    'access-control-allow-origin': origin ?? 'https://lk7pee.github.io',
    'access-control-allow-headers': 'authorization, apikey, x-client-info, content-type',
    'access-control-allow-methods': 'POST, OPTIONS', 'cache-control': 'no-store' }
  const reply = (status: number, code: string) => Response.json({ code }, { status, headers })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return reply(405, 'method')
  const authorization = request.headers.get('authorization') ?? ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : ''
  if (!token) return reply(401, 'session')
  try {
    const admin = createClient(url, serviceKey, options)
    const { data: { user }, error } = await admin.auth.getUser(token)
    if (error || !user?.email) return reply(401, 'session')
    const body = await request.text()
    if (body.length > 2000) return reply(400, 'request')
    const { password, accountId } = JSON.parse(body)
    if (accountId !== user.id) return reply(403, 'session')
    if (typeof password !== 'string' || !password || password.length > 256) return reply(400, 'password')
    const auth = createClient(url, publicKey, options)
    const verification = await auth.auth.signInWithPassword({ email: user.email, password })
    if (verification.error || verification.data.user?.id !== user.id) return reply(403, 'password')
    await auth.auth.signOut({ scope: 'local' })
    const bucket = admin.storage.from('vigor-photos')
    for (;;) {
      const list = await bucket.list(user.id, { limit: 100 })
      if (list.error || !list.data) return reply(503, 'storage')
      if (!list.data.length) break
      const deleted = await bucket.remove(list.data.map((file) => `${user.id}/${file.name}`))
      if (deleted.error) return reply(503, 'storage')
    }
    const result = await admin.auth.admin.deleteUser(user.id)
    return result.error ? reply(503, 'delete') : reply(200, 'deleted')
  } catch {
    return reply(503, 'retry')
  }
})

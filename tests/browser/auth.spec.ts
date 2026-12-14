import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'
import { createDemo } from '../../src/training'

const live = process.env.VIGOR_AUTH_TESTS === '1'
const api = process.env.VITE_SUPABASE_URL ?? ''
const publishable = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''
const runtime = process.env.VIGOR_TEST_SERVICE_ROLE ?? ''
const mailpit = process.env.VIGOR_TEST_MAILPIT ?? ''
const password = 'Vigor-Teste-forte-928!'
const newPassword = 'Vigor-Teste-novo-715!'
const accountName = 'Mariana Teste'

test.skip(!live, 'Requer a instância de integração do Supabase, o Mailpit e as chaves do ambiente de teste.')

function client(key: string) {
  if (!['localhost', '127.0.0.1'].includes(new URL(api).hostname)) throw new Error('O teste de segurança usa somente o Supabase local.')
  return createClient(api, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

async function linkFor(email: string, kind: 'confirmar' | 'redefinir') {
  let result = ''
  await expect.poll(async () => {
    const response = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent('to:' + email)}`)
    if (!response.ok) return false
    const { messages } = await response.json()
    for (const { ID } of messages ?? []) {
      const emailResponse = await fetch(`${mailpit}/api/v1/message/${ID}`)
      if (!emailResponse.ok) continue
      const { HTML } = await emailResponse.json()
      const match = String(HTML).match(new RegExp(`href="([^"]*#/${kind}\\?token_hash=[^"]+)"`))
      if (match) {
        const link = new URL(match[1])
        if (link.origin !== 'http://127.0.0.1:4173' || link.pathname !== '/vigor-fit/') throw new Error('O e-mail escapou da URL de teste.')
        result = link.href
        return true
      }
    }
    return false
  }, { timeout: 20000 }).toBe(true)
  return result
}

async function enter(page: Page, email: string, pass: string, fromWelcome = false) {
  if (fromWelcome) await page.getByRole('link', { name: /Já tenho uma conta/ }).click()
  else await page.goto('./#/entrar')
  await page.getByLabel('E-mail', { exact: true }).fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(pass)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

async function configure(page: Page) {
  await expect(page.getByRole('heading', { name: 'Configure seu perfil de atleta' })).toBeVisible()
  await expect(page.getByLabel('Nome ou apelido')).toHaveValue(accountName)
  await page.getByLabel('Idade').fill('31')
  await page.getByLabel('Altura').fill('168')
  await page.getByLabel('Peso').fill('64')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByLabel('Experiência').selectOption('returning')
  await page.getByLabel('Semanas sem treinar').fill('8')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('checkbox', { name: 'Máquinas', exact: true }).check()
  await page.getByRole('checkbox', { name: 'Não incluir barras livres' }).check()
  await page.getByRole('checkbox', { name: 'Supino máquina (chest press)', exact: true }).first().check()
  await page.getByRole('checkbox', { name: 'Leg press', exact: true }).first().check()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('checkbox', { name: /Autorizo salvar e sincronizar/ }).check()
  await page.getByRole('button', { name: 'Gerar minha ficha' }).click()
  await expect(page.getByRole('heading', { name: /Mariana/ })).toBeVisible()
}

test('cadastro real, e-mail, ficha, outro aparelho, treino offline, recuperação, backup e exclusão', async ({ page, browser, context }) => {
  test.setTimeout(110000)
  page.setDefaultTimeout(12000)
  const email = `vigor-${randomUUID()}@example.com`
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('./#/criar-conta')
  await page.getByLabel('Nome ou apelido').fill(accountName)
  await page.getByLabel('E-mail', { exact: true }).fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByLabel('Confirme a senha', { exact: true }).fill(newPassword)
  await page.getByRole('checkbox', { name: /Aceito os termos/ }).check()
  await page.getByRole('checkbox', { name: /Autorizo o tratamento/ }).check()
  await page.getByRole('button', { name: 'Criar minha conta' }).click()
  await expect(page.getByRole('alert')).toContainText('senhas devem ser iguais')
  await page.getByLabel('Confirme a senha', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Criar minha conta' }).click()
  await expect(page.getByText(/Se o endereço puder ser cadastrado/)).toBeVisible()
  await enter(page, email, password)
  await expect(page.getByRole('alert')).toContainText('Confirme seu e-mail')
  await page.goto(await linkFor(email, 'confirmar'))
  await page.getByRole('button', { name: 'Confirmar e-mail', exact: true }).click()
  await configure(page)
  await expect.poll(async () => await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: /Mariana/ })).toBeVisible()
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await page.getByLabel('Carga usada').fill('15')
  await page.getByLabel('Mantive a técnica').check()
  await page.getByRole('button', { name: 'Concluir série' }).click()
  await expect(page.getByText('Descanso entre séries')).toBeVisible()
  await page.getByRole('button', { name: 'Pausar treino' }).click()
  await expect(page.getByText('Treino pausado.')).toBeVisible()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText('Treino pausado.')).toBeVisible()
  await page.getByRole('button', { name: 'Retomar treino' }).click()
  await page.getByRole('button', { name: 'Pular descanso' }).click()
  await page.getByRole('button', { name: 'Encerrar sessão' }).click()
  await page.getByRole('button', { name: 'Encerrar e salvar' }).click()
  await expect(page.getByRole('heading', { name: 'Resumo do treino' })).toBeVisible()
  await expect(page.getByText(/8 × 15 kg/)).toBeVisible()
  await context.setOffline(false)

  const probe = client(publishable)
  const signIn = await probe.auth.signInWithPassword({ email, password })
  expect(signIn.error).toBeNull()
  await expect.poll(async () => {
    const row = await probe.from('vigor_snapshots').select('payload').maybeSingle()
    return row.data?.payload.data?.sessions.length ?? 0
  }, { timeout: 18000 }).toBe(1)

  await page.getByRole('link', { name: 'Progresso', exact: true }).click()
  await page.getByRole('link', { name: 'Evolução corporal' }).click()
  await page.getByLabel('Foto privada').setInputFiles('public/icon-192.png')
  await page.getByRole('button', { name: 'Salvar medidas' }).click()
  let photoPath = ''
  await expect.poll(async () => {
    const row = await probe.from('vigor_snapshots').select('payload').maybeSingle()
    photoPath = Object.values(row.data?.payload.photos ?? {}).map((entry) => (entry as { path: string }).path)[0] ?? ''
    return !!photoPath
  }, { timeout: 18000 }).toBe(true)

  // Keep the offline test's network process separate from the second device on WebKit.
  const secondBrowser = await browser.browserType().launch()
  const another = await secondBrowser.newContext({ baseURL: 'http://127.0.0.1:4173/vigor-fit/' })
  try {
    const otherPage = await another.newPage()
    otherPage.setDefaultTimeout(12000)
    await enter(otherPage, email, password)
    await expect(otherPage.getByRole('heading', { name: /Mariana/ })).toBeVisible()
    await otherPage.getByRole('link', { name: 'Progresso', exact: true }).click()
    await expect(otherPage.getByText(/Parcial/)).toBeVisible()
    await otherPage.getByRole('link', { name: 'Evolução corporal' }).click()
    await otherPage.locator('summary').filter({ hasText: 'Foto' }).click()
    await expect(otherPage.getByAltText('Foto de evolução registrada')).toBeVisible()
    await otherPage.getByRole('link', { name: 'Perfil', exact: true }).click()
    const downloadButton = otherPage.getByRole('button', { name: 'Exportar backup' })
    if (browser.browserType().name() === 'chromium') {
      const [download] = await Promise.all([otherPage.waitForEvent('download', { timeout: 12000 }), downloadButton.click()])
      expect(download.suggestedFilename()).toMatch(/^vigor-fit/)
    } else await expect(downloadButton).toBeVisible()

    await otherPage.getByRole('button', { name: 'Sair da conta' }).click()
    await expect(otherPage.getByRole('link', { name: /Já tenho uma conta/ })).toBeVisible()
    await otherPage.goto('./#/recuperar')
    await otherPage.getByLabel('E-mail', { exact: true }).fill(email)
    await otherPage.getByRole('button', { name: 'Enviar link de recuperação' }).click()
    await expect(otherPage.getByText(/você receberá um e-mail para redefinir/)).toBeVisible()
    await otherPage.goto(await linkFor(email, 'redefinir'))
    await otherPage.getByRole('button', { name: 'Verificar link de recuperação' }).click()
    await otherPage.getByLabel('Nova senha', { exact: true }).fill(newPassword)
    await otherPage.getByLabel('Confirme a senha', { exact: true }).fill(newPassword)
    await otherPage.getByRole('button', { name: 'Salvar nova senha' }).click()
    await expect(otherPage.getByText('Senha atualizada. Entre com sua nova senha.')).toBeVisible()
    await enter(otherPage, email, newPassword)
    await expect(otherPage.getByRole('heading', { name: /Mariana/ })).toBeVisible()
    await otherPage.getByRole('link', { name: 'Perfil', exact: true }).click()
    await otherPage.getByRole('button', { name: 'Excluir conta definitivamente' }).click()
    await otherPage.getByLabel('Senha atual', { exact: true }).fill(newPassword)
    await otherPage.getByRole('button', { name: 'Confirmar exclusão da conta' }).click()
    await expect(otherPage.getByRole('link', { name: /Já tenho uma conta/ })).toBeVisible()
    const admin = client(runtime)
    const deleted = await admin.auth.admin.getUserById(signIn.data.user!.id)
    expect(deleted.data.user).toBeNull()
    const deletedPhoto = await admin.storage.from('vigor-photos').download(photoPath)
    expect(deletedPhoto.error).toBeTruthy()
  } finally { await secondBrowser.close() }
  expect(errors).toEqual([])
})

test('migração consentida e isolamento de dados e fotos entre contas', async ({ page }) => {
  test.setTimeout(60000)
  page.setDefaultTimeout(12000)
  const admin = client(runtime)
  const email = `owner-${randomUUID()}@example.com`
  const otherEmail = `other-${randomUUID()}@example.com`
  const owner = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  const outsider = await admin.auth.admin.createUser({ email: otherEmail, password, email_confirm: true })
  expect(owner.error ?? outsider.error).toBeNull()
  const uid = owner.data.user!.id
  const legacy = createDemo()
  legacy.profile.demo = undefined
  legacy.profile.name = 'Treino antigo'
  legacy.measures[0].photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAgMBAWlK2n8AAAAASUVORK5CYII='
  await page.goto('./')
  await page.evaluate(async (data) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('vigor-fit-v1:/vigor-fit/', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('profiles')
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const transaction = request.result.transaction('profiles', 'readwrite')
        transaction.objectStore('profiles').put({ revision: 1, data }, 'local')
        transaction.oncomplete = () => { request.result.close(); resolve() }
        transaction.onerror = () => reject(transaction.error)
      }
    })
  }, legacy)
  await enter(page, email, password)
  await expect(page.getByRole('heading', { name: 'Dados da versão anterior' })).toBeVisible()
  const authorized = client(publishable)
  await authorized.auth.signInWithPassword({ email, password })
  expect((await authorized.from('vigor_snapshots').select('payload').maybeSingle()).data).toBeNull()
  await page.getByRole('button', { name: 'Importar para minha conta' }).click()
  await expect(page.getByRole('heading', { name: /Treino!/ })).toBeVisible()
  let photoPath = ''
  await expect.poll(async () => {
    const { data } = await authorized.from('vigor_snapshots').select('payload').maybeSingle()
    photoPath = Object.values(data?.payload.photos ?? {}).map((entry) => (entry as { path: string }).path)[0] ?? ''
    return Boolean(photoPath)
  }, { timeout: 18000 }).toBe(true)
  const other = client(publishable)
  expect((await other.auth.signInWithPassword({ email: otherEmail, password })).error).toBeNull()
  expect((await other.from('vigor_snapshots').select('user_id').eq('user_id', uid)).data).toEqual([])
  expect((await other.from('vigor_snapshots').update({ revision: 99 }).eq('user_id', uid).select()).data).toEqual([])
  expect((await other.storage.from('vigor-photos').download(photoPath)).error).toBeTruthy()
  expect((await client(publishable).storage.from('vigor-photos').download(photoPath)).error).toBeTruthy()
  expect((await other.rpc('vigor_write_snapshot', { expected_actor: uid, expected_revision: 0, next_payload: { data: null, photos: {} } })).error).toBeTruthy()
  expect((await authorized.rpc('vigor_write_snapshot', { expected_actor: uid, expected_revision: 0, next_payload: { data: null, photos: {} } })).data).toBeNull()
  await page.getByRole('link', { name: 'Perfil', exact: true }).click()
  await page.getByRole('button', { name: 'Sair da conta' }).click()
  await expect(page.getByRole('link', { name: /Já tenho uma conta/ })).toBeVisible()
  await enter(page, otherEmail, password, true)
  await expect(page.getByRole('heading', { name: 'Configure seu perfil de atleta' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Dados da versão anterior' })).toHaveCount(0)
})

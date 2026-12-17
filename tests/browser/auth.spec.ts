import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { expect, test, type Page } from '@playwright/test'
import { createDemo } from '../../src/training'

const live = process.env.VIGOR_AUTH_TESTS === '1'
const api = process.env.VITE_SUPABASE_URL ?? ''
const publishable = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? ''
const runtime = process.env.VIGOR_TEST_SERVICE_ROLE ?? ''
const password = 'Vigor-Teste-forte-928!'
const newPassword = 'Vigor-Teste-novo-715!'
const accountName = 'Mariana Teste'

test.skip(!live, 'Requer a instância local de integração do Supabase e as chaves do ambiente de teste.')

function client(key: string) {
  if (!['localhost', '127.0.0.1'].includes(new URL(api).hostname)) throw new Error('O teste de segurança usa somente o Supabase local.')
  return createClient(api, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

async function clearIntegrationAccounts() {
  const admin = client(runtime)
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
  if (error) throw error
  const isTestAccount = (email: string) => email === 'gualbertofilipe13@gmail.com' || /^(other|blocked|third|fourth)-[\da-f-]+@example\.com$/i.test(email)
  for (const user of data.users) {
    if (user.email && isTestAccount(user.email)) {
      const deleted = await admin.auth.admin.deleteUser(user.id)
      if (deleted.error) throw deleted.error
    }
  }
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

test('cadastro privado entra automaticamente, mantém sessão, altera senha, sincroniza e exclui a conta', async ({ page, browser, context }) => {
  test.setTimeout(110000)
  page.setDefaultTimeout(12000)
  const email = 'gualbertofilipe13@gmail.com'
  await clearIntegrationAccounts()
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
  await expect(page.getByRole('heading', { name: 'Configure seu perfil de atleta' })).toBeVisible()
  await configure(page)
  // Account creation and the onboarding flow save locally first. Wait for the
  // first remote snapshot before checking that a fresh browser can restore it.
  const probe = client(publishable)
  const signIn = await probe.auth.signInWithPassword({ email, password })
  expect(signIn.error).toBeNull()
  await expect.poll(async () => {
    const row = await probe.from('vigor_snapshots').select('payload').maybeSingle()
    return row.data?.payload.data?.profile?.name ?? ''
  }, { timeout: 30000 }).toBe(accountName)
  await expect.poll(async () => await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: /Mariana/ })).toBeVisible()
  const savedSession = await page.evaluate(() => Object.entries(localStorage))
  expect(savedSession.some(([key]) => key.startsWith('vigor-fit-auth:'))).toBe(true)
  const origin = await page.evaluate(() => location.origin)
  const reopened = await browser.newContext({
    baseURL: 'http://127.0.0.1:4173/VIGORFIT/',
    storageState: { cookies: [], origins: [{ origin, localStorage: savedSession.map(([name, value]) => ({ name, value })) }] },
  })
  try {
    const restoredPage = await reopened.newPage()
    await restoredPage.goto('./')
    await expect(restoredPage.getByRole('heading', { name: /Mariana/ })).toBeVisible({ timeout: 15000 })
  } finally { await reopened.close() }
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
  const another = await secondBrowser.newContext({ baseURL: 'http://127.0.0.1:4173/VIGORFIT/' })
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

    await otherPage.getByRole('link', { name: 'Vigor AI' }).click()
    await expect(otherPage.getByText('10 de 10 mensagens disponíveis hoje')).toBeVisible()
    const question = otherPage.getByRole('textbox', { name: 'Sua pergunta' })
    await question.fill('Senti dor durante o treino. Posso continuar?')
    await question.press('Enter')
    await expect(otherPage.getByRole('log')).toContainText('interrompa o movimento')
    await expect(otherPage.getByText('9 de 10 mensagens disponíveis hoje')).toBeVisible()
    await otherPage.getByRole('link', { name: 'Perfil', exact: true }).click()
    await otherPage.getByRole('button', { name: 'Sair da conta' }).click()
    await expect(otherPage.getByRole('link', { name: /Já tenho uma conta/ })).toBeVisible()
    await enter(otherPage, email, password)
    await expect(otherPage.getByRole('heading', { name: /Mariana/ })).toBeVisible()
    await otherPage.getByRole('link', { name: 'Vigor AI' }).click()
    await expect(otherPage.getByRole('log')).toContainText('Senti dor durante o treino.')
    await expect(otherPage.getByText('9 de 10 mensagens disponíveis hoje')).toBeVisible()
    await otherPage.getByRole('link', { name: 'Perfil', exact: true }).click()
    await otherPage.getByRole('button', { name: 'Alterar senha' }).click()
    await otherPage.locator('input[name="current"]').fill(password)
    await otherPage.locator('input[name="next"]').fill(newPassword)
    await otherPage.locator('input[name="confirmation"]').fill(newPassword)
    await otherPage.getByRole('button', { name: 'Salvar nova senha' }).click()
    await expect(otherPage.getByText('Senha atualizada.')).toBeVisible()
    await otherPage.getByRole('button', { name: 'Sair da conta' }).click()
    await expect(otherPage.getByRole('link', { name: /Já tenho uma conta/ })).toBeVisible()
    await enter(otherPage, email, newPassword)
    await expect(otherPage.getByRole('heading', { name: /Mariana/ })).toBeVisible()
    await otherPage.getByRole('link', { name: 'Perfil', exact: true }).click()
    await otherPage.getByRole('button', { name: 'Excluir conta definitivamente' }).click()
    await otherPage.locator('input[name="current"]').fill(newPassword)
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
  const email = 'gualbertofilipe13@gmail.com'
  await clearIntegrationAccounts()
  const otherEmail = `other-${randomUUID()}@example.com`
  const thirdEmail = `third-${randomUUID()}@example.com`
  const fourthEmail = `fourth-${randomUUID()}@example.com`
  const owner = await client(publishable).auth.signUp({ email, password, options: { data: { display_name: accountName } } })
  expect(owner.error).toBeNull()
  expect(owner.data.session).not.toBeNull()
  const partner = await client(publishable).auth.signUp({ email: otherEmail, password })
  expect(partner.error).toBeNull()
  expect(partner.data.session).not.toBeNull()
  const third = await client(publishable).auth.signUp({ email: thirdEmail, password })
  expect(third.error).toBeNull()
  expect(third.data.session).not.toBeNull()
  const fourth = await client(publishable).auth.signUp({ email: fourthEmail, password })
  expect(fourth.error).toBeNull()
  expect(fourth.data.session).not.toBeNull()
  const uid = owner.data.user!.id
  const partnerId = partner.data.user!.id
  const thirdId = third.data.user!.id
  const fourthId = fourth.data.user!.id
  const legacy = createDemo()
  legacy.profile.demo = undefined
  legacy.profile.name = 'Treino antigo'
  legacy.measures[0].photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAgMBAWlK2n8AAAAASUVORK5CYII='
  await page.goto('./')
  await page.evaluate(async (data) => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('vigor-fit-v1:/VIGORFIT/', 1)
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
  expect((await admin.auth.admin.deleteUser(uid)).error).toBeNull()
  expect((await admin.auth.admin.deleteUser(partnerId)).error).toBeNull()
  expect((await admin.auth.admin.deleteUser(thirdId)).error).toBeNull()
  expect((await admin.auth.admin.deleteUser(fourthId)).error).toBeNull()
})

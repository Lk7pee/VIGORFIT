import { chromium, expect, test, type Page } from '@playwright/test'
import { models } from '../../src/vigorEngine'

async function openChat(page: Page) {
  await page.goto('./')
  await page.getByRole('link', { name: /modo demonstração/ }).click()
  await expect(page.getByRole('heading', { name: /Olá, atleta/ })).toBeVisible()
  await page.getByRole('link', { name: 'Vigor AI' }).click()
  await expect(page.getByText(/de 3 mensagens disponíveis hoje|Limite diário atingido/)).toBeVisible()
}

test('modo de regras mantém conversa e limite ao reabrir, inclusive após limpar', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { configurable: true, value: undefined }))
  await page.setViewportSize({ width: 320, height: 650 })
  await openChat(page)
  await expect(page.getByText('Modo de contingência · regras de treino')).toBeVisible()
  const send = page.getByRole('button', { name: 'Quando devo aumentar a carga?' })
  const log = page.getByRole('log')
  await send.click()
  await expect(log).toContainText('técnica')
  await expect(log).toContainText('Regras de treino')
  await expect(page.getByText('2 de 3 mensagens disponíveis hoje')).toBeVisible()
  await openChat(page)
  await expect(log).toContainText('Quando devo aumentar a carga?')
  await page.getByRole('button', { name: 'Limpar conversa' }).click()
  await page.getByRole('button', { name: 'Apagar histórico' }).click()
  await expect(log.getByText('Regras de treino')).toHaveCount(0)
  await expect(page.getByText('2 de 3 mensagens disponíveis hoje')).toBeVisible()
  await send.click()
  await expect(log.getByText('Regras de treino')).toHaveCount(1)
  await send.click()
  await expect(log.getByText('Regras de treino')).toHaveCount(2)
  await expect(page.getByText('Limite diário atingido. Volte amanhã.')).toBeVisible()
  await expect(send).toBeDisabled()
  await openChat(page)
  await expect(send).toBeDisabled()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})

test('o chat salva a ficha quando recebe um pedido direto', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { configurable: true, value: undefined }))
  await openChat(page)
  const input = page.getByRole('textbox', { name: 'Sua pergunta' })
  await input.fill('Ajuste meu treino para 2 dias por semana e 30 minutos')
  await input.press('Enter')
  await expect(page.getByRole('log')).toContainText('Atualizei sua ficha para 2 treinos por semana')
  await page.getByRole('link', { name: 'Treinos', exact: true }).click()
  await expect(page.getByRole('heading', { name: /^Corpo inteiro [A-Z]$/i })).toHaveCount(2)
})

test('aplica a preferência por máquinas usando a linguagem natural da captura, inclusive no modo de regras', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { configurable: true, value: undefined }))
  await openChat(page)
  const input = page.getByRole('textbox', { name: 'Sua pergunta' })
  await input.fill('Gostaria que substituísse alguns treinos evite colocar com Halters sempre foque mais em máquinas')
  await input.press('Enter')
  await expect(page.getByRole('log')).toContainText('Retirei os halteres. Priorizei as máquinas disponíveis.')
  await page.getByRole('link', { name: 'Treinos', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Seus treinos' })).toBeVisible()
  await expect(page.locator('main .workout-card summary strong').filter({ hasText: /halter/i })).toHaveCount(0)
})

test.describe('worker simulado, sem pesos de modelo', () => {
  test.use({ serviceWorkers: 'block' })

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: {} }))
  })

  test('reabre o modelo preparado automaticamente, com instrução de usar somente o cache', async ({ page }) => {
    let attempts = 0
    await page.route('**/assets/vigorEngine.worker-*.js', (route) => {
      const shouldUseCache = ++attempts > 1
      return route.fulfill({
        contentType: 'text/javascript',
        body: `self.onmessage = ({ data }) => postMessage(data.type === 'load'
          && Boolean(data.cacheOnly) === ${shouldUseCache}
          ? { type: 'done' } : { type: 'error', reason: 'engine' })`,
      })
    })
    await openChat(page)
    expect(attempts).toBe(0)
    await page.getByRole('button', { name: 'Preparar IA neste dispositivo' }).click()
    const ready = page.getByText('IA local pronta · Qwen2.5 1,5B', { exact: true })
    await expect(ready).toBeVisible()
    await expect.poll(() => page.evaluate(() => localStorage.getItem('vigor-fit-ai:model:' + new URL('.', document.baseURI).pathname)))
      .toBe(models[0].id)
    await openChat(page)
    await expect(ready).toBeVisible()
    expect(attempts).toBe(2)
    await expect(page.getByText('3 de 3 mensagens disponíveis hoje')).toBeVisible()
  })

  test('carrega sob demanda no caminho do GitHub Pages, adapta a GPU e mostra streaming em português', async ({ page }) => {
    const workers: string[] = []
    await page.route('**/assets/vigorEngine.worker-*.js', async (route) => {
      workers.push(route.request().url())
      await route.fulfill({
        contentType: 'text/javascript',
        body: `
          self.onmessage = ({ data }) => {
            if (data.type === 'load') {
              if (data.model === ${JSON.stringify(models[0].id)}) return postMessage({ type: 'error', reason: 'hardware' })
              if (data.model !== ${JSON.stringify(models[1].id)}) return postMessage({ type: 'error', reason: 'engine' })
              postMessage({ type: 'progress', value: 42, phase: 'download' })
              setTimeout(() => postMessage({ type: 'done' }), 700)
            } else {
              const context = data.messages[0].content
              if (!context.includes('Leg press') || !context.includes('Máquinas') || context.includes('Usuário de demonstração')) {
                return postMessage({ type: 'error', reason: 'engine' })
              }
              postMessage({ type: 'delta', text: 'Para o Leg press, ' })
              setTimeout(() => {
                postMessage({ type: 'delta', text: 'compare séries com boa técnica.' })
                postMessage({ type: 'done' })
              }, 650)
            }
          }
        `,
      })
    })
    await openChat(page)
    expect(workers).toEqual([])
    const question = page.getByRole('textbox', { name: 'Sua pergunta' })
    await question.fill('Como está minha evolução no Leg press?')
    await question.press('Enter')
    await expect(page.getByRole('progressbar', { name: 'Progresso do modelo' })).toHaveAttribute('value', '42')
    await expect(page.getByText('Para o Leg press,', { exact: true })).toBeVisible()
    await expect(page.getByRole('log')).toContainText('Para o Leg press, compare séries com boa técnica.')
    await expect(page.getByText('IA local pronta · Qwen2.5 0,5B')).toBeVisible()
    expect(workers).toHaveLength(2)
    expect(workers.every((url) => new URL(url).pathname.startsWith('/VIGORFIT/assets/'))).toBe(true)
    await page.getByRole('link', { name: 'Treinos', exact: true }).click()
    await page.getByRole('link', { name: 'Vigor AI' }).click()
    await expect(page.getByRole('log')).toContainText('compare séries com boa técnica')
    await question.fill('E as repetições?')
    await question.press('Enter')
    await expect(page.getByRole('log').getByText('IA local', { exact: true })).toHaveCount(2)
    expect(workers).toHaveLength(2)
  })

  test('cancela download, trata falha e retenta o modelo principal', async ({ page }) => {
    let attempt = 0
    await page.route('**/assets/vigorEngine.worker-*.js', (route) => {
      attempt++
      const reply = [
        { type: 'progress', value: 7, phase: 'download' },
        { type: 'error', reason: 'network' },
        { type: 'done' },
      ][attempt - 1]
      return route.fulfill({
        contentType: 'text/javascript',
        body: `self.onmessage = ({ data }) => postMessage(data.model === ${JSON.stringify(models[0].id)}
          ? ${JSON.stringify(reply)} : { type: 'error', reason: 'engine' })`,
      })
    })
    await openChat(page)
    await page.getByRole('button', { name: 'Quando devo aumentar a carga?' }).click()
    await expect(page.getByRole('progressbar')).toHaveAttribute('value', '7')
    await page.getByRole('button', { name: 'Cancelar carregamento' }).click()
    await expect(page.getByRole('log')).toContainText('Regras de treino')
    const retry = page.getByRole('button', { name: 'Tentar carregar a IA novamente' })
    await retry.click()
    await expect(page.getByText(/Confira a conexão e tente novamente/)).toBeVisible()
    await retry.click()
    await expect(page.getByText('IA local pronta · Qwen2.5 1,5B')).toBeVisible()
    await expect(page.getByText('2 de 3 mensagens disponíveis hoje')).toBeVisible()
  })
})

test('modelo real usa WebGPU e reabre a partir do cache offline', async ({ browserName, baseURL }) => {
  test.skip(!!process.env.CI || process.env.VIGOR_REAL_AI !== '1' || browserName !== 'chromium', 'Teste manual com download dos pesos.')
  test.setTimeout(660_000)
  const context = await chromium.launchPersistentContext('', { baseURL, headless: false })
  try {
    const page = context.pages()[0] ?? await context.newPage()
    await openChat(page)
    const supported = await page.evaluate(async () => {
      const gpu = (navigator as Navigator & {
        gpu?: { requestAdapter(): Promise<{ features: ReadonlySet<string> } | null> }
      }).gpu
      return !!(await gpu?.requestAdapter())?.features.has('shader-f16')
    })
    test.skip(!supported, 'Este ambiente não oferece adaptador WebGPU com shader-f16.')
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
    const prompt = page.getByRole('button', { name: 'Quando devo aumentar a carga?' })
    await prompt.click()
    const primaryReady = 'IA local pronta · ' + models[0].label
    await expect(page.getByText(/IA local pronta|Modo de contingência/)).toBeVisible({ timeout: 300_000 })
    await expect(page.locator('.ai-status strong')).toHaveText(primaryReady)
    await expect(page.getByRole('log').getByText('IA local', { exact: true })).toBeVisible({ timeout: 120_000 })
    await expect(page.getByRole('log').locator('.bubble').last()).toContainText(/carga|treino|técnica|peso|série/i)
    const offlineRequests: string[] = []
    context.on('request', (request) => {
      const { hostname } = new URL(request.url())
      if (hostname !== '127.0.0.1' && hostname !== 'localhost') offlineRequests.push(hostname)
    })
    await context.setOffline(true)
    await openChat(page)
    await prompt.click()
    await expect(page.getByText(/IA local pronta|Modo de contingência/)).toBeVisible({ timeout: 75_000 })
    await expect(page.locator('.ai-status strong')).toHaveText(primaryReady)
    await expect(page.getByRole('log').getByText('IA local', { exact: true })).toHaveCount(2, { timeout: 120_000 })
    await expect(page.getByRole('log').locator('.bubble').last()).toContainText(/carga|treino|técnica|peso|série/i)
    expect(offlineRequests).toEqual([])
  } finally { await context.close() }
})

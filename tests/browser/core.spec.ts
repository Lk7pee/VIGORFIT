import { expect, test, type Page } from '@playwright/test'

async function enterDemo(page: Page) {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: /Seu treino.*Sua evolução.*Seu ritmo/ })).toBeVisible()
  await page.getByRole('link', { name: 'Conhecer o aplicativo — modo demonstração' }).click()
  await expect(page.getByRole('heading', { name: /Olá, atleta/ })).toBeVisible()
}
async function activeScope(page: Page) {
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller) await new Promise<void>((resolve) =>
      navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }))
    return registration.scope
  })
}

test('entrada explícita, páginas protegidas e saída da demonstração', async ({ page }) => {
  await page.goto('./#/progresso')
  await expect(page.getByRole('heading', { name: /Seu treino.*Sua evolução.*Seu ritmo/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: /Olá, atleta/ })).toHaveCount(0)
  await page.getByRole('link', { name: 'Criar minha conta' }).click()
  await expect(page.getByRole('heading', { name: 'Crie sua conta' })).toBeVisible()
  if (process.env.VIGOR_AUTH_TESTS === '1') {
    await page.getByRole('button', { name: 'Mostrar senha', exact: true }).click()
    await expect(page.locator('[name=password]')).toHaveAttribute('type', 'text')
  } else {
    await expect(page.getByText(/A autenticação do Vigor Fit ainda não está configurada/)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Criar minha conta' })).toBeDisabled()
  }
  await page.getByRole('link', { name: 'Voltar à entrada' }).click()
  await page.getByRole('link', { name: 'Conhecer o aplicativo — modo demonstração' }).click()
  await expect(page.getByRole('heading', { name: /Olá, atleta/ })).toBeVisible()
  await expect(page.getByText('MODO DEMONSTRAÇÃO', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Perfil', exact: true }).click()
  await expect(page.getByText('MODO DEMONSTRAÇÃO', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Sair da demonstração' }).click()
  await expect(page.getByRole('link', { name: 'Já tenho uma conta — entrar' })).toBeVisible()
})

test('sessão demonstração com conclusão parcial, técnica e cronômetro independente', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await enterDemo(page)
  await page.getByRole('button', { name: 'Iniciar treino' }).click()
  await page.getByLabel('Carga usada').fill('15')
  await page.getByLabel('Repetições em reserva').selectOption('4')
  await page.getByLabel('Mantive a técnica').check()
  await page.getByRole('button', { name: 'Concluir série' }).click()
  await expect(page.getByText('Descanso entre séries')).toBeVisible()
  await page.getByRole('button', { name: 'Pausar descanso' }).click()
  await page.getByRole('button', { name: 'Pausar treino' }).click()
  await expect(page.getByText('Treino pausado.')).toBeVisible()
  await page.getByRole('button', { name: 'Retomar treino' }).click()
  await expect(page.getByRole('button', { name: 'Retomar descanso' })).toBeVisible()
  await page.getByRole('button', { name: 'Retomar descanso' }).click()
  await page.getByRole('button', { name: '15 segundos' }).click()
  await page.getByRole('button', { name: 'Pular descanso' }).click()
  await page.getByRole('button', { name: 'Próximo exercício' }).click()
  await page.getByRole('button', { name: 'Pular exercício' }).click()
  await page.getByRole('button', { name: 'Encerrar sessão' }).click()
  await page.getByRole('button', { name: 'Encerrar e salvar' }).click()
  await expect(page.getByRole('heading', { name: 'Resumo do treino' })).toBeVisible()
  await expect(page.getByText(/8 × 15 kg/)).toBeVisible()
  expect(errors).toEqual([])
})

test('PWA recarrega offline e não inicia a demonstração automaticamente', async ({ page, context }) => {
  await enterDemo(page)
  const scope = await activeScope(page)
  expect(scope.endsWith('/VIGORFIT/')).toBe(true)
  await page.getByRole('link', { name: 'Treinos', exact: true }).click()
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: /Seu treino.*Sua evolução.*Seu ritmo/ })).toBeVisible()
  await page.getByRole('link', { name: /modo demonstração/ }).click()
  await expect(page.getByRole('heading', { name: /Olá, atleta/ })).toBeVisible()
  await page.getByRole('link', { name: 'Treinos', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Seus treinos' })).toBeVisible()
  await page.getByRole('button', { name: 'Biblioteca' }).click()
  await expect(page.getByRole('heading', { name: 'Biblioteca de exercícios' })).toBeVisible()
  await page.getByRole('link', { name: 'Vigor AI' }).click()
  await page.getByRole('button', { name: 'Quando devo aumentar a carga?' }).click()
  await expect(page.getByRole('log')).toContainText('técnica')
})

test('PWA busca o HTML publicado quando a navegação está online', async ({ page }) => {
  await enterDemo(page)
  const scope = await activeScope(page)
  await page.evaluate(async (url) => {
    const cacheName = (await caches.keys()).find((name) => name.startsWith('vigor-fit:' + url + ':'))
    if (!cacheName) throw new Error('Cache do aplicativo indisponível')
    const cache = await caches.open(cacheName)
    await cache.put(new URL('index.html', url).href, new Response('<h1>Versão antiga do aplicativo</h1>', {
      headers: { 'Content-Type': 'text/html' },
    }))
  }, scope)
  await page.reload()
  await expect(page.getByRole('heading', { name: /Seu treino.*Sua evolução.*Seu ritmo/ })).toBeVisible()
  await expect(page.getByText('Versão antiga do aplicativo')).toHaveCount(0)
})

test('cardio, mobilidade, calendário e medidas com foto opcional', async ({ page }) => {
  await enterDemo(page)
  await page.getByRole('link', { name: /CONDICIONAMENTO Cardio/ }).click()
  await page.getByLabel('Tempo (min)').fill('12')
  await page.getByLabel('Distância').fill('1.4')
  await page.getByRole('button', { name: 'Registrar cardio' }).click()
  await expect(page.getByText('Atividade registrada.')).toBeVisible()
  await page.getByRole('link', { name: 'Início', exact: true }).click()
  await page.getByRole('link', { name: /RECUPERAÇÃO Mobilidade/ }).click()
  await page.getByRole('button', { name: 'Registrar mobilidade' }).click()
  await expect(page.getByText('Mobilidade registrada.')).toBeVisible()
  await page.getByRole('link', { name: 'Progresso', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Calendário de treino' })).toBeVisible()
  await expect(page.getByText('22 min de cardio')).toBeVisible()
  await expect(page.getByText('5 min de mobilidade')).toBeVisible()
  await page.getByRole('button', { name: 'Semana anterior' }).click()
  await expect(page.getByText('0 min de cardio')).toBeVisible()
  await page.getByRole('link', { name: 'Evolução corporal' }).click()
  await page.getByRole('spinbutton', { name: 'Abdômen (cm, opcional)' }).fill('74')
  await page.getByLabel('Foto privada').setInputFiles('public/icon-192.png')
  await page.getByRole('button', { name: 'Salvar medidas' }).click()
  await page.locator('summary').filter({ hasText: 'Foto' }).click()
  await expect(page.getByAltText('Foto de evolução registrada')).toBeVisible()
  await expect(page.getByText('Abdômen 74 cm')).toBeVisible()
  await page.getByRole('button', { name: 'Excluir foto' }).click()
  await page.getByRole('button', { name: 'Confirmar exclusão da foto' }).click()
  await expect(page.getByAltText('Foto de evolução registrada')).toHaveCount(0)
})

test('entrada, acesso e dashboard cabem nas larguras móveis e desktop', async ({ page }) => {
  page.setDefaultTimeout(15000)
  await page.goto('./')
  for (const width of [320, 375, 390, 414, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 850 })
    await expect(page.getByRole('link', { name: 'Criar minha conta' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  }
  await page.setViewportSize({ width: 320, height: 650 })
  await page.getByRole('link', { name: /Já tenho uma conta/ }).click()
  await expect(page.getByRole('heading', { name: 'Entre no Vigor Fit' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByRole('link', { name: 'Voltar à entrada' }).click()
  await page.getByRole('link', { name: /Conhecer o aplicativo/ }).click()
  await expect(page.getByRole('heading', { name: /Olá, atleta/ })).toBeVisible()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})

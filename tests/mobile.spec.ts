import { test, expect, type Page } from '@playwright/test'

async function openGame(page: Page) {
  await page.goto('/')
  await expect(page.getByLabel('选择 1 号', { exact: true })).toBeEnabled()
  await expect
    .poll(() => page.locator('.balance img').evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
}

test('390px · switch rooms, lock 100, reload and check IP exclusion', async ({ page, browser }) => {
  await page.addInitScript(() => {
    const sockets: WebSocket[] = []
    window.WebSocket = class extends WebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols)
        sockets.push(this)
      }
    }
    window.addEventListener('disconnect-test', () => sockets.forEach((s) => s.close()))
  })
  await openGame(page)
  await page.getByText('3 号房').tap()
  const highest = page.getByLabel('选择 100 号')
  await expect(highest).toBeInViewport()
  await expect(page.getByText('开始游戏')).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.tile')).toHaveCount(100)
  await page.getByLabel('昵称').fill('风铃')
  await page.getByText('开始游戏').tap()
  await highest.tap()
  await expect(page.getByText('已锁定 100 号')).toBeVisible()
  const reconnect = page.waitForEvent('websocket', (ws) => ws.url().includes('/api/rooms/3'))
  await page.evaluate(() => window.dispatchEvent(new Event('disconnect-test')))
  await reconnect
  await expect(page.getByText('等待结算')).toBeVisible()
  await expect(highest).toBeDisabled()
  await page.reload()
  await expect(page.getByText('已锁定 100 号')).toBeVisible()
  const other = await browser.newPage()
  await other.goto('/')
  await other.getByText('3 号房').click()
  await expect(other.getByText(/同一 IP 本局已选/)).toBeVisible()
  await other.close()
})

test('390px · admin, live draw, collision, wallet, next round, closure', async ({
  page,
  context,
  request,
}) => {
  const admin = await context.newPage()
  await admin.goto('/admin')
  await admin.getByLabel('管理口令').fill(process.env.GAME_TEST_TOKEN!)
  await admin.getByText('进入后台').click()
  if (process.env.LEGACY_TEST) await expect(admin.getByText(/仅开放房间管理/)).toBeVisible()
  await admin.getByLabel('新房人数').fill('3')
  await admin.getByText('新建房间').click()
  const room = admin.locator('section').filter({ hasText: '4 号房' })
  await room.getByLabel('下局人数').fill('20')
  await room.getByText('保存').click()
  await expect(room).toContainText('下一局 20 人')
  await openGame(page)
  await page.bringToFront()
  await page.getByText('4 号房').tap()
  await page.getByLabel('选择 3 号', { exact: true }).tap()
  await page.getByRole('dialog').getByLabel('昵称').fill('小行星')
  await page.getByText('锁定 3 号', { exact: true }).tap()
  await expect(page.getByText('已锁定 3 号')).toBeVisible()
  for (const i of [21, 22]) {
    // Local workerd accepts test addresses, real traffic gets the Cloudflare header.
    const session = await request.get('/api/session', { headers: { cookie: '' } })
    const cookie = session.headers()['set-cookie'].split(';')[0]
    const pick = await request.post('/api/rooms/4', {
      headers: { cookie, 'CF-Connecting-IP': '192.0.2.' + i },
      data: { name: '星星' + i, number: 1, round: 1 },
    })
    expect(pick.status()).toBe(200)
  }
  await expect(page.locator('.heat span')).toHaveCount(100)
  await expect(page.locator('.heat .unique')).toHaveText('3')
  await expect(page.locator('.heat .clash')).toHaveText('1')
  await expect(page.locator('.prize')).toContainText('30,000')
  await expect(page.locator('.shower img')).toHaveCount(26)
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/result.png' })
  await page.getByText('继续游戏').tap()
  await expect(page.locator('.tile')).toHaveCount(20)
  await page.getByText('上局结果').tap()
  await expect(page.locator('.prize')).toContainText('30,000')
  await page.getByText('回到房间').tap()
  await page.getByLabel('排行榜').tap()
  await expect(page.locator('.leaders li')).toContainText('小行星')
  await page.getByLabel('关闭', { exact: true }).tap()
  await page.getByLabel('选择 20 号').tap()
  await expect(page.getByText('已锁定 20 号')).toBeVisible()
  admin.on('dialog', (dialog) => dialog.accept())
  await room.getByText('关闭房间').click()
  await expect(page.getByRole('dialog')).toContainText('4 号房已关闭')
})

test('invites open the selected room and recover from closed links', async ({ page, context }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (value: string) => sessionStorage.setItem('copied', value) },
    })
  })
  await page.goto('/?room=2')
  await expect(page.locator('.rooms [aria-pressed=true]')).toContainText('2 号房')
  await page.getByText('邀请好友').tap()
  await expect(page.getByText(/已复制/)).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('copied'))).toBe(
    new URL('/?room=2', page.url()).href,
  )
  await page.goto('/?room=999999')
  await expect(page.getByText(/链接无效/)).toBeVisible()
  await page.goto('/?room=1')
  await expect(page.getByText('开始游戏')).toBeVisible()
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async ({ url }: { url: string }) => sessionStorage.setItem('shared', url),
    }),
  )
  await page.getByText('邀请好友').tap()
  expect(await page.evaluate(() => sessionStorage.getItem('shared'))).toBe(
    new URL('/?room=1', page.url()).href,
  )
  if (process.env.SHOTS) {
    await page.screenshot({ path: process.env.SHOTS + '/invite.png', fullPage: true })
    const admin = await context.newPage()
    await admin.setViewportSize({ width: 1280, height: 900 })
    await admin.goto('/admin')
    await admin.getByLabel('管理口令').fill(process.env.GAME_TEST_TOKEN!)
    await admin.getByText('进入后台').click()
    if (process.env.LEGACY_TEST) await expect(admin.getByText(/仅开放房间管理/)).toBeVisible()
    await admin.getByText(/历史对局/).click()
    await admin.locator('details details summary').filter({ hasText: '已结算' }).first().click()
    await admin.screenshot({ path: process.env.SHOTS + '/ops.png', fullPage: true })
  }
})

test('custom room, manual copy and reversible session restriction', async ({ page, context }) => {
  test.skip(!!process.env.LEGACY_TEST || !!process.env.LEGACY_UI)
  const admin = await context.newPage()
  await admin.goto('/admin')
  await admin.getByLabel('管理口令').fill(process.env.GAME_TEST_TOKEN!)
  await admin.getByText('进入后台').click()
  await admin.getByText('新建房间').click()
  // Creation confirmation can precede the refreshed room list.
  const status = admin.getByRole('status')
  await expect(status).toHaveText(/^\d+ 号房已创建$/)
  const target = (await status.innerText()).split(' ')[0]
  await expect(admin.locator('section h2').last()).toContainText(target + ' 号房')
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined })
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
  })
  await page.goto('/?room=' + target)
  await expect(page.locator('.rooms [aria-pressed=true]')).toContainText(target + ' 号房')
  await page.getByText('邀请好友').tap()
  await expect(page.locator('input[readonly]')).toHaveValue(
    new URL('/?room=' + target, page.url()).href,
  )
  await page.getByLabel('昵称').fill('测试访客')
  await page.getByText('开始游戏').tap()
  await page.getByLabel('选择 2 号', { exact: true }).tap()
  await expect(page.getByText('已锁定 2 号')).toBeVisible()
  admin.on('dialog', (dialog) => dialog.accept())
  await admin.getByText('刷新人数').click()
  await admin.getByText(/玩家与异常/).click()
  const person = admin.locator('.person').filter({ hasText: '测试访客' })
  await person.getByText('封禁').click()
  await expect(person.getByText('解封')).toBeVisible()
  await page.getByText('2 号房', { exact: true }).tap()
  const tile = page.getByLabel('选择 5 号', { exact: true })
  await tile.tap()
  await expect(page.getByText('此会话已被限制选数')).toBeVisible()
  await person.getByText('解封').click()
  await expect(person.getByText('封禁')).toBeVisible()
  await tile.tap()
  await expect(page.getByText('已锁定 5 号')).toBeVisible()
})

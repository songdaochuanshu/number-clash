import { defineConfig } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

// Keep browser tests away from both developer rooms and developer secrets.
if (!process.env.GAME_TEST_DIR) {
  mkdirSync('.wrangler', { recursive: true })
  process.env.GAME_TEST_DIR = mkdtempSync('.wrangler/e2e-')
  process.env.GAME_TEST_TOKEN = randomUUID()
  const cfg = JSON.parse(readFileSync('worker/wrangler.jsonc', 'utf8'))
  cfg.main = resolve(process.env.LEGACY_TEST ? '.wrangler/legacy/worker/index.ts' : 'worker/index.ts')
  writeFileSync(process.env.GAME_TEST_DIR + '/wrangler.jsonc', JSON.stringify(cfg))
  writeFileSync(
    process.env.GAME_TEST_DIR + '/.dev.vars',
    'ADMIN_TOKEN=' + process.env.GAME_TEST_TOKEN + '\nIP_HASH_KEY=' + randomUUID(),
  )
}
const dir = process.env.GAME_TEST_DIR
const env = {
  WRANGLER_REGISTRY_PATH: resolve(dir, 'registry'),
  WRANGLER_SEND_METRICS: 'false',
  WRANGLER_HIDE_BANNER: 'true',
}
export default defineConfig({
  timeout: 80000,
  testDir: 'tests',
  testMatch: '*.spec.ts',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:8798',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: [
    {
      command:
        'wrangler dev --local -c ' + dir + '/wrangler.jsonc --port 8797 --persist-to ' + dir + '/state',
      env,
      url: 'http://127.0.0.1:8797/api/session',
    },
    {
      command:
        'wrangler pages dev ' +
        (process.env.LEGACY_UI ? '.wrangler/legacy/dist' : 'dist') +
        ' --ip 127.0.0.1 --port 8798',
      env,
      url: 'http://127.0.0.1:8798/',
    },
  ],
})

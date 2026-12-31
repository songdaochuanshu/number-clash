import { defineConfig } from 'vitest/config'
import { cloudflareTest } from '@cloudflare/vitest-plugin'
import { randomUUID } from 'node:crypto'

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './worker/wrangler.jsonc' },
      miniflare: { bindings: { ADMIN_TOKEN: randomUUID(), IP_HASH_KEY: randomUUID() } },
    }),
  ],
  test: { include: ['tests/*.test.ts'] },
})

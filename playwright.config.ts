import { defineConfig } from '@playwright/test'
export default defineConfig({
  use: { baseURL: 'http://127.0.0.1:8086', channel: process.env.CHROME ? 'chrome' : undefined },
  workers: 1,
})

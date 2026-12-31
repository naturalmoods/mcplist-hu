import { defineConfig, devices } from '@playwright/test';

// A lebuildelt dist-et nézi, saját statikus kiszolgálón. Külső webhelyet nem hív.
const PORT = Number(process.env.PREVIEW_PORT ?? 4332);

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium-desktop', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node tests/static-server.mjs',
    url: `http://127.0.0.1:${PORT}/`,
    env: { PREVIEW_PORT: String(PORT) },
    reuseExistingServer: false,
    timeout: 60_000,
  },
});

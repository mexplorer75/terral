import { defineConfig, devices } from "@playwright/test";

const real = Boolean(process.env.TERRAL_E2E_REAL);
const API = 8191;
const WEB = 5191;

export default defineConfig({
  testDir: "e2e",
  testMatch: real
    ? "real.spec.ts"
    : [
        "recorrido.spec.ts",
        "errores.spec.ts",
        "sensores.spec.ts",
        "finca.spec.ts",
        "paseo.spec.ts",
        "estilo.spec.ts",
      ],
  timeout: real ? 120_000 : 60_000,
  expect: { timeout: real ? 60_000 : 15_000 },
  workers: 2, // cada prueba dibuja en 3D por software: más a la vez se estorban
  forbidOnly: Boolean(process.env.CI),
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${WEB}`,
    // En local, el Chrome instalado; en la integración continua, el de Playwright.
    ...(process.env.CI ? {} : { channel: "chrome" }),
    launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "escritorio", use: { viewport: { width: 1280, height: 800 } } },
    { name: "movil", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: `uv run python tests/e2e_server.py ${API}`,
      cwd: "../backend",
      url: `http://127.0.0.1:${API}/api/health`,
      reuseExistingServer: false,
    },
    {
      // La versión de producción: hay fallos que en desarrollo no salen.
      command: `npm run build && npx vite preview --port ${WEB} --strictPort`,
      url: `http://localhost:${WEB}`,
      env: { TERRAL_API: `http://127.0.0.1:${API}` },
      reuseExistingServer: false,
    },
  ],
});

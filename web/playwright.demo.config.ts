import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

const WEB = 5192;

/** La demo publicada: sin servidor. `/api` apunta a un puerto sin nadie, para que una llamada olvidada falle. */
export default defineConfig({
  ...base,
  testMatch: "demo.spec.ts",
  timeout: 90_000,
  use: { ...base.use, baseURL: `http://localhost:${WEB}` },
  webServer: {
    command: `npm run build:demo && npx vite preview --outDir dist-demo --port ${WEB} --strictPort`,
    url: `http://localhost:${WEB}`,
    env: { TERRAL_API: "http://127.0.0.1:9" },
    reuseExistingServer: false,
  },
});

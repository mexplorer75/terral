import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// `TERRAL_API` permite tener dos copias a la vez, por ejemplo una con datos de prueba.
const api = process.env.TERRAL_API ?? "http://127.0.0.1:8100";

export default defineConfig({
  plugins: [react()],
  test: { include: ["src/**/*.test.ts"] },
  server: { port: 5180, strictPort: true, proxy: { "/api": { target: api, ws: true } } },
});

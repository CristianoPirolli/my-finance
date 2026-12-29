import { defineConfig, devices } from "@playwright/test";

// No CI usa WebKit, o motor do Safari. CHROMIUM=1 roda onde ele não está instalado.
const browser = process.env.CHROMIUM ? { browserName: "chromium", defaultBrowserType: "chromium" } : {};
const launchOptions = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};

export default defineConfig({
  testDir: ".",
  outputDir: "test-results",
  timeout: 90_000,
  workers: 1,
  use: { baseURL: "http://localhost:4173/my-finance/", locale: "pt-BR", timezoneId: "America/Sao_Paulo", launchOptions },
  projects: [
    { name: "iphone-12", use: { ...devices["iPhone 12"], ...browser } },
    { name: "iphone-15", use: { ...devices["iPhone 15"], ...browser } },
  ],
  webServer: [
    { command: "node supabase-local.mjs", port: 5490, reuseExistingServer: false },
    {
      command: "npm run build && npm run preview -- --port 4173 --strictPort",
      cwd: "../frontend",
      port: 4173,
      reuseExistingServer: false,
      env: { VITE_SUPABASE_URL: "http://localhost:5490", VITE_SUPABASE_PUBLISHABLE_KEY: "teste" },
    },
  ],
});

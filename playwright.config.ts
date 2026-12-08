import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);

/**
 * End-to-end tests run against a PRODUCTION build (`next build && next start`)
 * on port 3100 (override with E2E_PORT), using the seeded demo database (npm run db:seed -- --reset).
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  globalSetup: "./tests/e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec/ },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_APP_URL: `http://localhost:${PORT}`,
      // WhatsApp Cloud API → a mock Graph server started by whatsapp.spec.ts.
      WHATSAPP_API_BASE: `http://127.0.0.1:${PORT + 899}`,
      // Termii (SMS) → a mock started by sms.spec.ts.
      TERMII_API_BASE: `http://127.0.0.1:${PORT + 898}`,
      WHATSAPP_WEBHOOK_VERIFY_TOKEN: "e2e-verify-token",
      WHATSAPP_APP_SECRET: "e2e-app-secret",
      // Paystack → a mock API started by billing.spec.ts.
      PAYSTACK_API_BASE: `http://127.0.0.1:${PORT + 898}`,
      PAYSTACK_SECRET_KEY: "sk_test_e2e",
      PLATFORM_ADMIN_EMAILS: "admin@gracecity.demo",
    },
  },
});

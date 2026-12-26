import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// Измислени стойности: Google и SharePoint са имитация в самите тестове. Срокът е дълъг заради scrypt, който е бавен нарочно.
const bindings = { GOOGLE_KLIENT: 'google-klient', GOOGLE_TAYNA: 'google-tayna', PORTAL_ADRES: 'https://portal.test', USLUGA_PORTAL_TAYNA: 'portal-tayna', CLOUD_ADRES: 'https://cloud.test', USLUGA_CLOUD_TAYNA: 'cloud-tayna' };
export default defineConfig({ plugins: [cloudflareTest({ config: true, miniflare: { bindings } })], test: { include: ['test/*.test.js'], testTimeout: 20_000 } });

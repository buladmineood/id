import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// Измислени стойности: Google е имитация в самия тест.
const bindings = { GOOGLE_KLIENT: 'google-klient', GOOGLE_TAYNA: 'google-tayna', PORTAL_ADRES: 'https://portal.test', USLUGA_PORTAL_TAYNA: 'portal-tayna' };
export default defineConfig({ plugins: [cloudflareTest({ config: true, miniflare: { bindings } })], test: { include: ['test/*.test.js'] } });

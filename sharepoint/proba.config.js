// Проба срещу истинския SharePoint, с ключовете от .dev.vars: npm run proba:sharepoint
import { readFileSync } from 'node:fs';
import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

const klyuchove = Object.fromEntries(readFileSync('.dev.vars', 'utf8').split(/\r?\n/).map((r) => /^(SP_[A-Z]+)="(.*)"$/.exec(r)).filter(Boolean).map(([, k, v]) => [k, v]));
export default defineConfig({ plugins: [cloudflareTest({ config: true, miniflare: { bindings: klyuchove } })], test: { include: ['sharepoint/proba.js'], testTimeout: 90_000 } });

// Пуска портала локално с промените от portal.patch, срещу id на http://localhost:8790.
// Работи върху временно копие: хранилището на портала не се променя.
//   npm run proba:portal -- ../portal
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const OT = 'ec601877fa19f20ad86f3534990ad9539d15af14'; // версията на портала, за която са промените
const portal = resolve(process.argv[2] ?? '../portal'), kopie = mkdtempSync(join(tmpdir(), 'portal-proba-'));
const git = (...a) => execFileSync('git', a, { stdio: ['ignore', 'ignore', 'inherit'] });
git('clone', '--quiet', portal, kopie);
git('-C', kopie, 'checkout', '--quiet', OT);
git('-C', kopie, 'apply', fileURLToPath(new URL('portal.patch', import.meta.url)));

const samoTestove = process.argv.includes('--test');
const p = spawn(process.execPath, samoTestove ? ['--test'] : ['dev/server.mjs'], {
  cwd: join(kopie, 'worker'), stdio: 'inherit',
  env: { ...process.env, ...(!samoTestove && { BULADMIN_ID_ORIGIN: 'http://localhost:8790', BULADMIN_ID_SECRET: 'samo-za-lokalna-proba' }) },
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => p.kill(s));
p.on('exit', (kod) => { rmSync(kopie, { recursive: true, force: true }); process.exitCode = kod ?? 0; });

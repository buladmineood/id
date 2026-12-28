// Справката по искане за лични данни: кой я вижда, какво събира и какво става, когато услуга не отговори.
import { exports } from 'cloudflare:workers';
import { afterEach, expect, test, vi } from 'vitest';
import * as admin from '../src/admin.js';
import { obekt } from '../src/obekti.js';
import { sabiri } from '../src/obrabotvane.js';

afterEach(() => vi.restoreAllMocks());
const TUK = { danni: { ime: 'Иван' }, zapisi: [{ koga: '2026-12-20T10:00:00.000Z', kade: 'Общ профил', koy: 'Иван', kakvo: ['vlizane', 'Edge'], ekip: false }] };

test('записите на всички услуги са в един ред, а неотговорилата се вижда', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const pitani = [];
  const env = {
    LD_PORTAL: { obrabotvane: async (x) => { pitani.push(x); return { nameren: true, danni: [], zapisi: [{ koga: '2026-12-21T08:00:00Z', koy: 'Оператор', kakvo: 'Отворена заявка', ekip: true, taen: 'x' }] }; } },
    LD_CLOUD: { obrabotvane: async () => { throw new Error('няма връзка'); } },
    LD_BULVHOD: { obrabotvane: async () => ({ nameren: true, danni: [], zapisi: [{ koga: '2026-12-22', koy: 'Домоуправител', kakvo: 'Вписана декларация' }] }) },
  };
  const r = await sabiri(env, TUK, { profil: 'p1', imeyl: 'i@example.com' });
  expect(pitani).toEqual([{ profil: 'p1', imeyl: 'i@example.com' }]);
  expect(r.zapisi.map((z) => [z.usluga, z.ekip])).toEqual([['bulvhod', false], ['portal', true], ['id', false]]);
  expect(JSON.stringify(r)).not.toContain('taen');
  expect(r.uslugi.map((u) => [u.usluga, Boolean(u.greshka), u.broy, u.otEkipa])).toEqual([['id', false, 1, 0], ['portal', false, 1, 1], ['cloud', true, 0, 0], ['booking', true, 0, 0], ['call', true, 0, 0], ['support', true, 0, 0], ['bulvhod', false, 1, 0]]);
  // Без връзка публикуваната версия казва, че липсва отговор, и не показва измислени данни.
  expect((await sabiri({}, TUK, {})).uslugi.slice(1).every((u) => u.greshka)).toBe(true);
});

test('справката е само по записано искане, без тайни, и отварянето остава в журнала', async () => {
  const p = obekt(exports, 'Profili', 'profili'), nov = async (m, ime) => { const t = (await p.novaVrazka(m)); await p.otvoriVrazka(t?.t ?? t, { ime }); return p.poImeyl(m); };
  const chovek = await nov('spravka@example.com', 'Иван Справков'), sluzhitel = await nov('dlzd@example.com', 'Мария Служебна');
  const n = await p.iskane(chovek, 'kopie', 'Искам копие на данните си.');
  await p.adminChovek(sluzhitel, chovek);
  const r = await p.adminObrabotvane(sluzhitel, n);
  expect(r.chovek).toEqual({ profil: chovek, imeyl: 'spravka@example.com' });
  expect(r.tuk.zapisi.filter((z) => z.ekip).map((z) => [z.koy, z.kakvo[0]])).toEqual([['Мария Служебна', 'adminObrabotvane'], ['Мария Служебна', 'adminTarsi']]);
  expect(JSON.stringify(r)).not.toMatch(/tayna|hash|scrypt/);
  expect((await p.adminObrabotvane(sluzhitel, 9999)).status).toBe(404);
  expect((await p.adminZhurnal(5))[0]).toMatchObject({ kakvo: 'adminObrabotvane', koy: 'Мария Служебна', profil: chovek });
  expect(Object.entries(admin.ROLI).filter(([, x]) => x.includes('iskaniya')).map(([k]) => k)).toEqual(['dlazhnostno', 'upravitel']);
});

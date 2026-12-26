// Кой влиза в администрацията и какво става, когато махне код.
import { env, runInDurableObject } from 'cloudflare:test';
import { exports } from 'cloudflare:workers';
import { afterEach, expect, test, vi } from 'vitest';
import * as admin from '../src/admin.js';
import { obekt } from '../src/obekti.js';
import { kod } from '../src/vtori.js';

const ID = 'https://id.test';
afterEach(() => vi.restoreAllMocks());
function brauzar() {
  const b = new Map();
  const zayavka = async (pat, init = {}) => {
    const r = await exports.default.fetch(new Request(ID + pat, { redirect: 'manual', ...init, headers: { ...init.headers, Cookie: [...b].map((x) => x.join('=')).join('; ') } }));
    for (const x of r.headers.getSetCookie()) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(x); if (v) b.set(k, v); else b.delete(k); }
    return r;
  };
  const api = async (pat, telo) => { const r = await zayavka(`/api/${pat}`, telo === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(telo) }); return { status: r.status, x: await r.json() }; };
  const imeyl = async (m) => { const { x } = await api('vrazka', { imeyl: m }); await api('aktivirai', { t: x.t, ime: 'Иван Иванов' }); };
  const microsoft = async () => {
    const r = new URL((await zayavka((await zayavka('/api/oauth/microsoft/nachalo')).headers.get('Location'))).headers.get('Location'), ID);
    if (r.hash) await api('aktivirai', { t: r.hash.slice(3), ime: 'Мария Петрова' });
  };
  const vklyuchi = async () => { const { x } = await api('vtorinachalo', {}); await api('vtoripotvardi', { kod: await kod(x.tayna, Math.floor(Date.now() / 30_000)) }); return x.tayna; };
  return { api, imeyl, microsoft, vklyuchi };
}

test('право има само човек от списъка, с Microsoft и с код; махането затваря сесиите и остава в журнала', async () => {
  const dnevnik = vi.spyOn(console, 'log').mockImplementation(() => {});
  const chovek = brauzar();
  await chovek.imeyl('zaguben@example.com');
  await chovek.vklyuchi();
  const { id } = (await chovek.api('profil')).x;
  expect((await brauzar().api('admin/nachalo')).status).toBe(401);
  for (const [pat, telo] of [['admin/nachalo'], ['admin/tarsi', { imeyl: 'zaguben@example.com' }], ['admin/mahnikod', { profil: id, prichina: 'достатъчно дълга' }]]) expect((await chovek.api(pat, telo)).status).toBe(404);

  const a = brauzar();
  await a.imeyl('maria@firma.example.com'); // от списъка, но не с Microsoft
  expect((await a.api('admin/nachalo')).x.stapka).toBe('microsoft');
  expect((await a.api('admin/tarsi', { imeyl: 'zaguben@example.com' })).status).toBe(403);
  await a.microsoft();
  expect((await a.api('admin/nachalo')).x.stapka).toBe('vklyuchi');
  expect((await a.api('admin/mahnikod', { profil: id, prichina: 'достатъчно дълга' })).status).toBe(403);
  await a.vklyuchi();
  expect((await a.api('admin/nachalo')).x.stapka).toBe(null);

  expect((await a.api('admin/tarsi', { imeyl: 'zaguben' })).status).toBe(404); // само целият имейл
  expect((await a.api('admin/tarsi', { imeyl: ' Zaguben@example.com ' })).x).toEqual({ id, imeyl: 'zaguben@example.com', ime: 'Иван Иванов', sazdaden: expect.any(Number), kod: expect.any(Number) });
  expect((await a.api('admin/mahnikod', { profil: id, prichina: 'къса' })).status).toBe(422);
  expect((await a.api('admin/mahnikod', { profil: (await a.api('profil')).x.id, prichina: 'достатъчно дълга' })).x.greshka).toContain('Своя код');
  expect((await a.api('admin/mahnikod', { profil: id, prichina: 'Обадих се на телефона от договора' })).status).toBe(200);

  expect((await chovek.api('profil')).status).toBe(401);
  await chovek.imeyl('zaguben@example.com');
  const p = (await chovek.api('profil')).x;
  expect([p.vtori, p.zhurnal.some((x) => x.kakvo === 'kodMahnat')]).toEqual([false, true]);
  expect((await a.api('admin/nachalo')).x.zhurnal).toMatchObject([{ podrobno: `${id}: Обадих се на телефона от договора` }]);
  await vi.waitFor(() => expect(dnevnik.mock.calls.join()).toContain('БУЛАДМИН махна кода'));
  expect((await a.api('admin/mahnikod', { profil: id, prichina: 'достатъчно дълга' })).status).toBe(422); // втори път няма какво
});

test('публикувана: чужда организация не стига, а запомнено устройство пак иска код', async () => {
  await runInDurableObject(obekt(exports, 'Profili', 'admin-prava'), async (p) => {
    const sreda = { ...env, PRIMER: '', ADMINI: 'shef@bulmail.example', SP_TENANT: 'nasha' };
    const { token } = await p.otvoriVrazka(await p.novaVrazka('shef@bulmail.example', { nachin: 'microsoft' }), { ime: 'Шеф' });
    const vizh = async (s = sreda) => admin.otgovori(s, p, await p.koy(token), 'GET nachalo', null, { token });
    const { profil } = await p.koy(token);
    p.svarzhi('microsoft|chuzhda|1', profil);
    expect((await vizh()).stapka).toBe('microsoft');
    p.svarzhi('microsoft|nasha|1', profil);
    expect((await vizh({ ...sreda, SP_TENANT: undefined })).stapka).toBe('microsoft');
    expect((await vizh({ ...sreda, ADMINI: '' })).status).toBe(404);
    const { tayna } = p.vtoriNachalo(profil, 'shef@bulmail.example');
    p.ctx.storage.sql.exec('UPDATE vtori SET ot = 1');
    expect((await vizh()).stapka).toBe('kod');
    expect((await admin.otgovori(sreda, p, await p.koy(token), 'POST tarsi', { imeyl: 'x@example.com' }, { token })).status).toBe(403);
    expect(await admin.otgovori(sreda, p, await p.koy(token), 'POST kod', { kod: await kod(tayna, Math.floor(Date.now() / 30_000)) }, { token })).toEqual({ ok: true });
    expect((await vizh()).stapka).toBe(null);
  });
});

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

  expect((await a.api('admin/tarsi', { tekst: 'ИВАН' })).x.hora.map((x) => x.imeyl)).toContain('zaguben@example.com');
  for (const tekst of [' Zaguben@example.com ', id]) expect((await a.api('admin/tarsi', { tekst })).x.hora).toMatchObject([{ id, imeyl: 'zaguben@example.com', ime: 'Иван Иванов', kod: expect.any(Number), spryan: null }]);
  expect((await a.api('admin/tarsi', { tekst: 'няма го' })).x.hora).toEqual([]);
  const karta = (await a.api('admin/chovek', { profil: id })).x;
  expect([karta.ustroystva, karta.kod > 0, JSON.stringify(karta).includes('parola')]).toEqual([1, true, false]);
  expect((await a.api('admin/mahnikod', { profil: id, prichina: 'къса' })).status).toBe(422);
  expect((await a.api('admin/mahnikod', { profil: (await a.api('profil')).x.id, prichina: 'достатъчно дълга' })).x.greshka).toContain('Своя код');
  expect((await a.api('admin/mahnikod', { profil: id, prichina: 'Обадих се на телефона от договора' })).status).toBe(200);

  expect((await chovek.api('profil')).status).toBe(401);
  await chovek.imeyl('zaguben@example.com');
  const p = (await chovek.api('profil')).x;
  expect([p.vtori, p.zhurnal.some((x) => x.kakvo === 'kodMahnat')]).toEqual([false, true]);
  expect((await a.api('admin/zhurnal')).x.zhurnal).toMatchObject([{ kakvo: 'adminKod', chiy: 'Иван Иванов', prichina: 'Обадих се на телефона от договора' }, { kakvo: 'adminTarsi' }]);
  await vi.waitFor(() => expect(dnevnik.mock.calls.join()).toContain('БУЛАДМИН махна кода'));
  expect((await a.api('admin/mahnikod', { profil: id, prichina: 'достатъчно дълга' })).status).toBe(422); // втори път няма какво
});

async function upravitel() {
  // Кодът се приема веднъж на 30 секунди, затова всеки тест го включва наново.
  await runInDurableObject(obekt(exports, 'Profili', 'profili'), (p) => { p.ctx.storage.sql.exec('DELETE FROM vtori'); });
  const a = brauzar();
  await a.microsoft();
  await a.vklyuchi();
  return a;
}
test('искане: вижда се, удължава се веднъж, приключва веднъж и човекът вижда отговора', async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const chovek = brauzar(), a = await upravitel();
  await chovek.imeyl('iskasht@example.com');
  expect((await chovek.api('iskane', { vid: 'popravka', opisanie: 'Името ми е сгрешено' })).status).toBe(200);
  const [i] = (await a.api('admin/iskaniya')).x.iskaniya;
  expect(i).toMatchObject({ vid: 'popravka', sastoyanie: 'novo', imeyl: 'iskasht@example.com' });
  expect((i.srok - i.ot) / 86_400_000).toBeGreaterThanOrEqual(28);
  expect((await a.api('admin/nachalo')).x.otvoreni).toBe(1);
  expect((await a.api('admin/tablo')).x).toMatchObject({ iskaniya: [{ n: i.n }], hora: expect.any(Number) });
  expect((await a.api('admin/iskane', { n: i.n })).x.opisanie).toBe('Името ми е сгрешено');
  expect((await a.api('admin/izpalni', { n: i.n, belezhka: 'късо' })).status).toBe(422);
  expect((await a.api('admin/udalzhi', { n: i.n, belezhka: 'Чакаме справка от архива.' })).x).toEqual({ ok: true, pismo: true });
  expect((await a.api('admin/udalzhi', { n: i.n, belezhka: 'Чакаме справка от архива.' })).status).toBe(422);
  const udalzheno = (await a.api('admin/iskane', { n: i.n })).x;
  expect((udalzheno.srok - i.ot) / 86_400_000).toBeGreaterThanOrEqual(89);
  expect((await a.api('admin/izpalni', { n: i.n, belezhka: 'Поправихме името Ви.' })).status).toBe(200);
  expect((await a.api('admin/otkazhi', { n: i.n, belezhka: 'Втори отговор няма.' })).status).toBe(422);
  expect((await a.api('admin/iskane', { n: i.n })).x.hod.map((x) => x.kakvo)).toEqual(['adminIzpalni', 'adminUdalzhi']);
  expect((await chovek.api('profil')).x.iskaniya).toMatchObject([{ sastoyanie: 'izpalneno', vid: 'popravka' }]);
  const novo = await a.api('admin/novoiskane', { imeyl: 'iskasht@example.com', vid: 'kopie', opisanie: 'Дойде с писмо, проверих по телефона.' });
  expect(novo.x.n).toBe(i.n + 1);
  expect((await a.api('admin/novoiskane', { imeyl: 'nyama@example.com', vid: 'kopie', opisanie: 'Дойде с писмо, проверих по телефона.' })).status).toBe(404);
});

test('спрян профил излиза веднага и не влиза, докато не бъде пуснат', async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const chovek = brauzar(), a = await upravitel();
  await chovek.imeyl('spryan@example.com');
  const { id } = (await chovek.api('profil')).x;
  expect((await a.api('admin/spri', { profil: (await a.api('profil')).x.id, prichina: 'Проба върху себе си' })).status).toBe(422);
  expect((await a.api('admin/spri', { profil: id, prichina: 'Чужд човек в профила' })).status).toBe(200);
  expect((await a.api('admin/spri', { profil: id, prichina: 'Чужд човек в профила' })).status).toBe(422);
  expect((await chovek.api('profil')).status).toBe(401);
  const { x } = await chovek.api('vrazka', { imeyl: 'spryan@example.com' });
  expect(await chovek.api('aktivirai', { t: x.t, parola: 'nova-dalga-parola' })).toMatchObject({ status: 403, x: { greshka: expect.stringContaining('спрян') } });
  expect((await chovek.api('profil')).status).toBe(401);
  expect((await a.api('admin/pusni', { profil: id, prichina: 'Говорих с човека' })).status).toBe(200);
  await chovek.imeyl('spryan@example.com');
  expect((await chovek.api('profil')).status).toBe(200);
});

test('екип: ролята пуска само до своето, а постоянният управител и собствената роля не се пипат', async () => {
  await runInDurableObject(obekt(exports, 'Profili', 'ekip'), async (p) => {
    const sreda = { ...env, PRIMER: '1', ADMINI: 'shef@bulmail.example' }, oshte = { vidove: { kopie: 'Копие' }, imeylLi: (m) => m.includes('@'), pisma: {} };
    const vlez = async (imeyl) => { const { token } = await p.otvoriVrazka(await p.novaVrazka(imeyl, { nachin: 'microsoft' }), { ime: imeyl }); p.vtoriNachalo((await p.koy(token)).profil, imeyl); p.ctx.storage.sql.exec('UPDATE vtori SET ot = 1'); p.ctx.storage.sql.exec('UPDATE vlizaniya SET sKod = 1, chakaKod = 0'); return (d, t = {}) => p.koy(token).then((az) => admin.otgovori(sreda, p, az, d, t, { token, ...oshte })); };
    const shef = await vlez('shef@bulmail.example'), pomosht = await vlez('pomosht@bulmail.example');
    expect((await pomosht('GET nachalo')).status).toBe(404);
    expect(await shef('POST ekip', { imeyl: 'pomosht@bulmail.example', rolya: 'poddrazhka' })).toEqual({ ok: true });
    expect((await pomosht('GET nachalo')).prava).toEqual(['hora', 'spirane']);
    expect((await pomosht('POST tarsi', { tekst: '' })).hora).toHaveLength(2);
    expect(await pomosht('GET tablo')).not.toHaveProperty('iskaniya');
    for (const d of ['GET iskaniya', 'GET zhurnal', 'GET ekip', 'POST ekip', 'POST otkazhi', 'POST iskane', 'POST obrabotvane']) expect((await pomosht(d)).status).toBe(403);
    for (const [imeyl, rolya] of [['shef@bulmail.example', ''], ['x@bulmail.example', '__proto__'], ['x@bulmail.example', 'constructor']]) expect((await shef('POST ekip', { imeyl, rolya })).status).toBe(422);
    await shef('POST ekip', { imeyl: 'pomosht@bulmail.example', rolya: 'upravitel' });
    expect((await pomosht('POST ekip', { imeyl: 'pomosht@bulmail.example', rolya: '' })).status).toBe(422);
    expect((await shef('GET ekip')).ekip.map((x) => x.imeyl)).toEqual(['shef@bulmail.example', 'pomosht@bulmail.example']);
    await shef('POST ekip', { imeyl: 'pomosht@bulmail.example', rolya: '' });
    expect((await pomosht('GET nachalo')).status).toBe(404);
  });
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

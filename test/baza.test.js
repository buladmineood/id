// Базата в SharePoint: какво отива там, какво не, и какво става, когато SharePoint не отговаря.
import { env, runInDurableObject } from 'cloudflare:test';
import { exports } from 'cloudflare:workers';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import opis from '../sharepoint/spisatsi.json';
import { Profili } from '../src/profili.js';

let klyuch;
beforeAll(async () => {
  const k = await crypto.subtle.generateKey({ name: 'RSA-PSS', hash: 'SHA-256', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify']);
  klyuch = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('pkcs8', k.privateKey))));
});
afterEach(() => vi.restoreAllMocks());

/** Имитация на Microsoft Graph: списъци с ред по номер. `otkaz(metod, pat)` връща статус на грешка, `zagubi` губи отговора след записа. */
function sharepoint() {
  const s = { redove: Object.fromEntries(opis.spisatsi.map((x) => [x.id, new Map()])), otkaz: () => 0, zagubi: false, predi: async () => {}, zayavki: [], n: 0 };
  const edna = (metod, pat, telo) => {
    s.zayavki.push(`${metod} ${pat}`);
    const status = s.otkaz(metod, pat);
    if (status) return { status, body: { error: { code: 'greshka' } } };
    if (/\/lists\?/.test(pat)) return { status: 200, body: { value: opis.spisatsi.map((x) => ({ id: x.id, displayName: x.ime })) } };
    const [, spisak, nomer] = /\/lists\/(\w+)\/items(?:\/(\d+))?/.exec(pat), r = s.redove[spisak];
    if (metod === 'GET') {
      const k = /Klyuch eq '(.*)'/.exec(decodeURIComponent(pat))?.[1];
      return { status: 200, body: { value: [...r].filter(([, f]) => k === undefined || f.Klyuch === k).map(([id, fields]) => ({ id, fields })) } };
    }
    if (metod === 'POST') {
      if ([...r.values()].some((f) => f.Klyuch === telo.fields.Klyuch)) return { status: 409, body: { error: { code: 'nameAlreadyExists' } } };
      r.set(String(++s.n), telo.fields);
      return { status: 201, body: { id: String(s.n) } };
    }
    if (!r.has(nomer)) return { status: 404, body: { error: { code: 'itemNotFound' } } };
    if (metod === 'DELETE') { r.delete(nomer); return { status: 204 }; }
    Object.assign(r.get(nomer), telo);
    return { status: 200, body: {} };
  };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (adres, init = {}) => {
    if (String(adres).startsWith('https://login.microsoftonline.com/')) return Response.json({ access_token: 'jeton', expires_in: 3600 });
    const pat = String(adres).replace('https://graph.microsoft.com/v1.0', '');
    if (pat !== '/$batch') { const r = edna(init.method, pat, init.body && JSON.parse(init.body)); return Response.json(r.body, { status: r.status }); }
    const responses = JSON.parse(init.body).requests.map((z) => ({ id: z.id, ...edna(z.method, z.url, z.body) }));
    await s.predi();
    if (s.zagubi) { s.zagubi = false; return Response.json({ error: { code: 'zaguben' } }, { status: 400 }); }
    return Response.json({ responses });
  });
  s.vsichki = (spisak) => [...s.redove[spisak].values()];
  return s;
}
/** Празен обект с включена база. */
const sObekt = (ime, f) => runInDurableObject(exports.Profili.getByName(ime), async (_, state) => {
  const nov = () => new Profili(state, { ...env, BAZA: '1', SP_TENANT: 'org', SP_KLIENT: 'klient', SP_KLYUCH: klyuch, SP_SERTIFIKAT: 'otpechatak', SP_SAYT: 'sayt' });
  try { return await f(nov(), state, nov); } finally { await state.storage.deleteAlarm(); }
});
const novChovek = async (p, imeyl, oshte = {}) => p.otvoriVrazka(await p.novaVrazka(imeyl), { ime: 'Мария Петрова', ustroystvo: 'Chrome на Windows', ...oshte });
const tiho = () => vi.spyOn(console, 'error').mockImplementation(() => {});

test('профилът отива в SharePoint, а паролата, сесията и тайните не', () => sObekt('otiva', async (p, state) => {
  const s = sharepoint();
  expect(await p.gotova()).toBe(true);
  const { token } = await novChovek(p, 'maria@example.com', { otpechatak: 'scrypt$tayna-parola', svarzhi: { klyuch: 'google|77', imeyl: 'maria@example.com' } });
  const { profil } = await p.koy(token), { tayna } = p.vtoriNachalo(profil, 'maria@example.com');
  p.vlizaVUsluga(profil, 'portal');
  await vi.waitFor(async () => expect(await state.storage.getAlarm()).not.toBeNull());
  await p.alarm();
  expect(p.baza.chakat()).toBe(0);
  expect(s.vsichki('profili')).toEqual([{ Klyuch: profil, Imeyl: 'maria@example.com', Ime: 'Мария Петрова', Sazdaden: expect.any(String), Kod: false }]);
  expect(s.vsichki('identichnosti')).toEqual([{ Klyuch: 'google|77', Profil: profil, Dostavchik: 'google' }]);
  expect(s.vsichki('uslugi')).toMatchObject([{ Klyuch: `${profil}|portal`, Profil: profil, Usluga: 'portal' }]);
  expect(s.vsichki('zhurnal').map((x) => x.Kakvo)).toEqual(expect.arrayContaining(['profil', 'svarzan', 'vlizane', 'parola', 'novaUsluga']));
  const vsichko = JSON.stringify(Object.keys(s.redove).map(s.vsichki));
  for (const x of ['scrypt', token, tayna]) expect(vsichko).not.toContain(x);
  // Всяка колона, която се праща, я има в описанието на списъка.
  for (const { id, koloni } of opis.spisatsi) for (const r of s.vsichki(id)) expect(['Klyuch', ...koloni.map(([k]) => k)]).toEqual(expect.arrayContaining(Object.keys(r)));
}));

test('промяната обновява същия ред, а старият журнал се изтрива и там', () => sObekt('promyana', async (p, state) => {
  const s = sharepoint();
  await p.gotova();
  const { profil } = await p.koy((await novChovek(p, 'ime@example.com')).token);
  await p.alarm();
  const broy = s.redove.zhurnal.size;
  await p.smeniIme(profil, 'Мария Иванова');
  state.storage.sql.exec('UPDATE zhurnal SET koga = 1');
  p.vlizaVUsluga(profil, 'portal'); // при всеки нов запис старите над година отпадат
  await p.alarm();
  expect(broy).toBeGreaterThan(1);
  expect(s.vsichki('profili').map((x) => x.Ime)).toEqual(['Мария Иванова']);
  expect(s.vsichki('zhurnal').map((x) => x.Kakvo)).toEqual(['novaUsluga']);
}));

test('SharePoint не отговаря: влизането работи, записите чакат и после тръгват без повторение', () => sObekt('pada', async (p, state) => {
  const s = sharepoint(), greshki = tiho();
  await p.gotova();
  s.otkaz = () => 403;
  const { token } = await novChovek(p, 'pada@example.com');
  await p.alarm();
  expect((await p.koy(token)).imeyl).toBe('pada@example.com');
  expect(p.baza.chakat()).toBeGreaterThan(0);
  expect(await state.storage.getAlarm()).toBeGreaterThan(Date.now() + 20_000);
  expect(greshki.mock.calls.join()).not.toContain('pada@example.com'); // в дневника няма лични данни
  s.otkaz = () => 0; s.zagubi = true; // записано е, но отговорът се губи
  await p.alarm();
  expect(p.baza.chakat()).toBeGreaterThan(0);
  await p.alarm();
  expect(p.baza.chakat()).toBe(0);
  for (const id of Object.keys(s.redove)) { const k = s.vsichki(id).map((x) => x.Klyuch); expect(new Set(k).size).toBe(k.length); }
  expect(s.redove.profili.size).toBe(1);
}));

test('ред, сменен докато се праща, тръгва пак; изтрит на ръка се създава наново', () => sObekt('sastezanie', async (p) => {
  const s = sharepoint();
  tiho();
  await p.gotova();
  const { profil } = await p.koy((await novChovek(p, 'dve@example.com')).token);
  s.predi = async () => { s.predi = async () => {}; await p.smeniIme(profil, 'Второ име'); };
  await p.alarm();
  expect(s.vsichki('profili')[0].Ime).toBe('Второ име');
  s.redove.profili.clear();
  await p.smeniIme(profil, 'Трето име');
  await p.alarm(); await p.alarm();
  expect(s.vsichki('profili').map((x) => x.Ime)).toEqual(['Трето име']);
}));

test('един развален ред не спира останалите', () => sObekt('razvalen', async (p) => {
  const s = sharepoint();
  tiho();
  await p.gotova();
  await novChovek(p, 'razvalen@example.com');
  s.otkaz = (metod, pat) => (metod !== 'GET' && pat.includes('/lists/profili/') ? 400 : 0);
  await p.alarm();
  expect(p.baza.chakat()).toBe(1);
  expect(s.redove.zhurnal.size).toBeGreaterThan(0);
}));

test('празен Cloudflare се пълни от SharePoint: същият човек, същият номер, а кодът от телефона не отпада', async () => {
  const s = sharepoint();
  const profil = await sObekt('staro', async (p, state) => {
    await p.gotova();
    const x = await p.koy((await novChovek(p, 'vrashta@example.com', { svarzhi: { klyuch: 'google|5', imeyl: 'vrashta@example.com' } })).token);
    p.vtoriNachalo(x.profil, 'vrashta@example.com');
    state.storage.sql.exec('UPDATE vtori SET ot = 1');
    p.vlizaVUsluga(x.profil, 'portal');
    await p.alarm();
    return x.profil;
  });
  expect(s.vsichki('profili')[0].Kod).toBe(true);
  await sObekt('novo', async (p) => {
    s.otkaz = () => 403; tiho();
    expect(await p.gotova()).toBe(false); // докато не прочете старите, не пуска никого
    s.otkaz = () => 0;
    expect(await p.gotova()).toBe(true);
    expect(p.baza.chakat()).toBe(0);
    expect(p.poImeyl('vrashta@example.com')).toBe(profil);
    expect(p.svarzaniyat('google|5')).toBe(profil);
    expect(p.svarzanaUsluga(profil, 'portal')).toBe(true);
    expect((await novChovek(p, 'vrashta@example.com')).chakaKod).toBe(true);
    await p.alarm();
    expect(s.redove.profili.size).toBe(1);
  });
});

test('профили и на двете места не се смесват', async () => {
  const s = sharepoint();
  s.redove.profili.set('1', { Klyuch: 'chuzhd', Imeyl: 'a@example.com', Sazdaden: new Date().toISOString() });
  await sObekt('dve-bazi', async (p) => {
    tiho();
    await novChovek(p, 'b@example.com');
    expect(await p.gotova()).toBe(false);
    await p.alarm();
    expect(s.redove.profili.size).toBe(1);
  });
});

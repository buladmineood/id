// Какво пуска и какво спира id. Работи в истинската среда на Workers.
import { exports } from 'cloudflare:workers';
import { afterEach, expect, test, vi } from 'vitest';
import { b64url, hash64 } from '../src/obshti.js';
import { kod } from '../src/vtori.js';

const ID = 'https://id.test', OBRATNO = 'https://portal.test/api/auth/buladmin/callback', TAYNA = 'portal-tayna';
const PROBA = 'a'.repeat(64);
/** Браузър: помни бисквитките си. */
function brauzar() {
  const b = new Map();
  const zayavka = async (pat, init = {}) => {
    const r = await exports.default.fetch(new Request(ID + pat, { redirect: 'manual', ...init, headers: { ...init.headers, Cookie: [...b].map(([k, v]) => `${k}=${v}`).join('; ') } }));
    for (const x of r.headers.getSetCookie()) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(x); if (v) b.set(k, v); else b.delete(k); }
    return r;
  };
  const api = async (pat, telo) => { const r = await zayavka(`/api/${pat}`, telo === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(telo) }); return { status: r.status, x: await r.json() }; };
  const nov = async (imeyl, parola) => { const { x } = await api('vrazka', { imeyl }); const r = await api('aktivirai', { t: x.t, ime: 'Мария Петрова', parola }); expect(r.status).toBe(200); return r.x; };
  return { b, zayavka, api, nov };
}
const adres = async (oshte = {}) => `/oauth/authorize?${new URLSearchParams({ client_id: 'portal', redirect_uri: OBRATNO, response_type: 'code', scope: 'openid email profile', state: 'st', nonce: 'no', code_challenge: await hash64(PROBA), code_challenge_method: 'S256', ...oshte })}`;
const kam = (r) => new URL(r.headers.get('Location'));
const zaRazmyana = (code, oshte = {}) => ({ method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: 'portal', client_secret: TAYNA, redirect_uri: OBRATNO, code_verifier: PROBA, ...oshte }) });
test('услуга може да поиска направо Google или Microsoft', async () => {
  const idp = async (x) => kam(await brauzar().zayavka(await adres({ idp: x }))).searchParams.get('idp');
  expect([await idp('google'), await idp('microsoft'), await idp('//zlo')]).toEqual(['google', 'microsoft', null]);
});
/** Влязъл и съгласен: връща кода за портала. */
async function kodZaPortala(x) {
  const q = kam(await x.zayavka(await adres())).searchParams;
  if (q.has('code')) return q.get('code'); // услугата вече е свързана
  const { x: r } = await x.api('prodalzhi', { z: q.get('z') });
  return new URL(r.kam).searchParams.get('code');
}
const chast = (t, i) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.split('.')[i].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
afterEach(() => vi.restoreAllMocks());

test('без сесия няма профил, а чужд сайт не може да праща заявки', async () => {
  const x = brauzar();
  expect((await x.api('profil')).status).toBe(401);
  const r = await x.zayavka('/api/vrazka', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://zlo.test' }, body: '{"imeyl":"a@b.bg"}' });
  expect(r.status).toBe(403);
  expect((await x.zayavka('/api/izlez', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status).toBe(403);
});

test('връзката важи веднъж, а поглеждането не я изразходва', async () => {
  const x = brauzar(), { x: v } = await x.api('vrazka', { imeyl: 'vednazh@example.com' });
  for (let i = 0; i < 2; i++) expect((await x.api('vizhvrazka', { t: v.t })).x).toMatchObject({ imeyl: 'vednazh@example.com', nov: true });
  expect((await x.api('aktivirai', { t: v.t })).status).toBe(422); // нов профил без име
  expect((await x.api('aktivirai', { t: v.t, ime: 'А', parola: 'къса' })).status).toBe(422);
  expect((await x.api('aktivirai', { t: v.t, ime: 'Ана' })).status).toBe(200);
  expect((await x.api('aktivirai', { t: v.t, ime: 'Ана' })).status).toBe(410);
  expect((await x.api('profil')).x).toMatchObject({ ime: 'Ана', imaParola: false });
});

test('отговорът за връзка е еднакъв за нов и съществуващ имейл и след петото искане писмо няма', async () => {
  const x = brauzar(), r = [];
  for (let i = 0; i < 6; i++) r.push(await x.api('vrazka', { imeyl: 'mnogo@example.com' }));
  expect(r.map((y) => y.status)).toEqual(Array(6).fill(200));
  expect(r.map((y) => Boolean(y.x.t))).toEqual([true, true, true, true, true, false]);
});

test('парола: грешната не пуска, опитите свършват, новата затваря другите устройства', async () => {
  const x = brauzar(), y = brauzar(), imeyl = 'parola@example.com', parola = 'дълга и сигурна';
  await x.nov(imeyl, parola);
  expect((await y.api('parola', { imeyl, parola: 'грешна парола' })).status).toBe(401);
  expect((await y.api('parola', { imeyl, parola })).status).toBe(200);
  expect((await y.api('novaparola', { stara: 'грешна парола', parola: 'друга сигурна' })).status).toBe(422);
  expect((await y.api('novaparola', { stara: parola, parola: 'друга сигурна' })).status).toBe(200);
  expect((await x.api('profil')).status).toBe(401);
  const s = [];
  for (let i = 0; i < 11; i++) s.push((await x.api('parola', { imeyl: 'nyama@example.com', parola: 'каквато и да е' })).status);
  expect(s.at(-1)).toBe(429);
});

test('с код от телефона нито паролата, нито връзката стигат сами', async () => {
  const x = brauzar(), imeyl = 'kod@example.com', parola = 'дълга и сигурна';
  await x.nov(imeyl, parola);
  const { x: n } = await x.api('vtorinachalo', {}), sega = Math.floor(Date.now() / 30_000);
  const { x: k } = await x.api('vtoripotvardi', { kod: await kod(n.tayna, sega) });
  expect(k.kodove).toHaveLength(8);
  const y = brauzar();
  expect((await y.api('parola', { imeyl, parola })).x).toEqual({ ok: true, kod: true });
  expect((await y.api('profil')).x.kod).toBe(true);
  expect(kam(await y.zayavka(await adres({ prompt: 'none' }))).searchParams.get('error')).toBe('login_required');
  expect((await y.api('vtorikod', { kod: await kod(n.tayna, sega) })).status).toBe(422); // същият код втори път
  expect((await y.api('vtorikod', { kod: k.kodove[0] })).status).toBe(200);
  expect((await y.api('profil')).x.rezervni).toBe(7);
  // Който държи само пощата, не може да смени паролата.
  const z = brauzar(), { x: v } = await z.api('vrazka', { imeyl });
  expect((await z.api('aktivirai', { t: v.t, parola: 'нова на крадеца' })).x.kod).toBe(true);
  expect((await brauzar().api('parola', { imeyl, parola })).status).toBe(200);
});

test('непозната услуга или адрес за връщане никога не получават човека', async () => {
  const x = brauzar();
  for (const o of [{ client_id: 'cloud' }, { client_id: 'bulvhod' }, { client_id: '__proto__' }, { redirect_uri: 'https://zlo.test/' }, { redirect_uri: `${OBRATNO}/` }]) expect(kam(await x.zayavka(await adres(o))).href).toBe(`${ID}/vhod/?greshka=usluga`);
  for (const [o, g] of [[{ response_type: 'token' }, 'unsupported_response_type'], [{ scope: 'email' }, 'invalid_scope'], [{ code_challenge_method: 'plain' }, 'invalid_request'], [{ nonce: '' }, 'invalid_request']]) {
    const k = kam(await x.zayavka(await adres(o)));
    expect(k.origin + k.pathname).toBe(OBRATNO);
    expect(k.searchParams.get('error')).toBe(g);
  }
});

test('целият път до портала: без въпрос, подписано потвърждение, после направо', async () => {
  const x = brauzar();
  const z = kam(await x.zayavka(await adres())).searchParams.get('z');
  expect((await x.api(`rezhim?z=${z}`)).x.usluga).toBe('портала');
  expect((await x.api('prodalzhi', { z })).status).toBe(401);
  await x.nov('pat@example.com', 'дълга и сигурна');
  const { x: r } = await x.api('prodalzhi', { z }), k = new URL(r.kam);
  expect(k.origin + k.pathname).toBe(OBRATNO);
  expect(k.searchParams.get('state')).toBe('st');
  expect(k.searchParams.get('iss')).toBe(ID);
  expect((await x.api('prodalzhi', { z })).status).toBe(410);

  const o = await (await brauzar().zayavka('/oauth/token', zaRazmyana(k.searchParams.get('code')))).json(), c = chast(o.id_token, 1);
  const { x: p } = await x.api('profil');
  expect(c).toMatchObject({ iss: ID, aud: 'portal', sub: p.id, nonce: 'no', email: 'pat@example.com', email_verified: true, name: 'Мария Петрова' });
  const { keys: [jwk] } = await (await x.zayavka('/oauth/jwks')).json();
  expect(jwk.d).toBeUndefined();
  expect(jwk.kid).toBe(chast(o.id_token, 0).kid);
  const alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, [a, b, podpis] = o.id_token.split('.');
  const klyuch = await crypto.subtle.importKey('jwk', jwk, alg, false, ['verify']);
  expect(await crypto.subtle.verify(alg, klyuch, Uint8Array.from(atob(podpis.replace(/-/g, '+').replace(/_/g, '/')), (s) => s.charCodeAt(0)), new TextEncoder().encode(`${a}.${b}`))).toBe(true);
  expect(await (await x.zayavka('/oauth/userinfo', { headers: { Authorization: `Bearer ${o.access_token}` } })).json()).toMatchObject({ sub: p.id });
  expect((await x.zayavka('/oauth/userinfo')).status).toBe(401);

  expect(p.uslugi.find((u) => u.id === 'portal')).toMatchObject({ vklyuchena: true, ot: expect.any(Number) });
  expect(p.uslugi.some((u) => u.id === 'call')).toBe(false); // общата поща е само за служители
  expect(kam(await x.zayavka(await adres())).searchParams.get('code')).toMatch(/^[0-9a-f]{64}$/);
  // prompt=login иска ново влизане, дори човекът да е влязъл.
  const novo = kam(await x.zayavka(await adres({ prompt: 'login' }))).searchParams.get('z');
  expect((await x.api('prodalzhi', { z: novo })).status).toBe(401);
});

test('влезлият в id влиза в услугата тихо, а невлезлият се връща без екран', async () => {
  const x = brauzar(), tiho = async () => { const r = await x.zayavka(await adres({ prompt: 'none' })); return [kam(r).searchParams, r.headers.getSetCookie().join()]; };
  const [q, b] = await tiho();
  expect(q.get('error')).toBe('login_required');
  expect(b).toMatch(/buladmin_vlyazal=;.*Max-Age=0/);
  await x.nov('tiho@example.com');
  expect(x.b.get('buladmin_vlyazal')).toBe('1');
  expect((await tiho())[0].get('code')).toMatch(/^[0-9a-f]{64}$/); // и първия път, без въпрос
  await x.api('izlez', {});
  expect(x.b.has('buladmin_vlyazal')).toBe(false);
  expect((await tiho())[0].get('error')).toBe('login_required');
});

test('изход от услуга: казва кой е влязъл и връща само на познат адрес', async () => {
  const x = brauzar();
  expect((await x.api('izhod?ot=portal')).x).toEqual({ usluga: 'портала', adres: 'https://portal.test/', vlyazal: false, imeyl: null });
  await x.nov('izhod@example.com');
  expect((await x.api('izhod?ot=portal')).x).toMatchObject({ vlyazal: true, imeyl: 'izhod@example.com' });
  expect((await x.api('izhod?ot=https://zlo.test')).x).toMatchObject({ usluga: null, adres: '/vhod/' });
  await x.api('izlez', {});
  expect((await x.api('izhod?ot=portal')).x.vlyazal).toBe(false);
});

test('свързването на стар профил винаги пита кой е влязъл', async () => {
  const x = brauzar();
  await x.nov('svarzhi@example.com');
  const z = kam(await x.zayavka(await adres({ prompt: 'consent' }))).searchParams.get('z');
  expect((await x.api('prodalzhi', { z })).x).toEqual({ potvardi: 'портала', imeyl: 'svarzhi@example.com', ime: 'Мария Петрова' });
  expect((await x.api('prodalzhi', { z, saglasen: true })).x.kam).toContain('code=');
  expect(kam(await x.zayavka(await adres({ prompt: 'none consent' }))).searchParams.get('error')).toBe('consent_required');
});

test('кодът за услугата: еднократен, с тайна, адрес и PKCE', async () => {
  const x = brauzar();
  await x.nov('kodove@example.com');
  const opit = async (oshte) => { const r = await x.zayavka('/oauth/token', zaRazmyana(await kodZaPortala(x), oshte)); return [r.status, (await r.json()).error]; };
  expect(await opit({ client_secret: 'друга' })).toEqual([401, 'invalid_client']);
  expect(await opit({ client_secret: '' })).toEqual([401, 'invalid_client']);
  expect(await opit({ code_verifier: 'b'.repeat(64) })).toEqual([400, 'invalid_grant']);
  expect(await opit({ redirect_uri: 'https://zlo.test/' })).toEqual([400, 'invalid_grant']);
  const code = await kodZaPortala(x);
  expect((await x.zayavka('/oauth/token', zaRazmyana(code))).status).toBe(200);
  expect((await x.zayavka('/oauth/token', zaRazmyana(code))).status).toBe(400);
  // Жетон от един вид не минава за друг.
  expect((await x.zayavka('/oauth/userinfo', { headers: { Authorization: `Bearer ${await kodZaPortala(x)}` } })).status).toBe(401);
});

test('Google: доказан имейл влиза в същия профил, недоказан чака писмо', async () => {
  const vlez = async (x, c) => {
    const n = kam(await x.zayavka('/api/oauth/google/nachalo')), q = n.searchParams;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ id_token: `x.${b64url(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'google-klient', exp: Date.now() / 1000 + 60, nonce: q.get('nonce'), ...c }))}.x` }));
    return x.zayavka(`/api/oauth/google/obratno?${new URLSearchParams({ state: q.get('state'), code: 'k' })}`);
  };
  const a = brauzar();
  await a.nov('google@example.com');
  const { x: star } = await a.api('profil');
  const x = brauzar(), r = await vlez(x, { sub: '1', email: 'google@example.com', email_verified: true, name: 'М' });
  const t = /#t=([0-9a-f]{64})$/.exec(r.headers.get('Location'))[1];
  expect((await x.api('aktivirai', { t })).status).toBe(200);
  expect((await x.api('profil')).x).toMatchObject({ id: star.id, svarzani: ['google'] });
  const y = brauzar();
  expect((await vlez(y, { sub: '1', email: 'smenen@example.com', email_verified: true })).headers.get('Location')).toBe('/vhod/?');
  expect((await y.api('profil')).x.id).toBe(star.id); // познава се по номера, не по имейла
  const z = brauzar();
  expect((await vlez(z, { sub: '2', email: 'google@example.com', email_verified: false })).headers.get('Location')).toContain('prateno=1');
  expect((await z.api('profil')).status).toBe(401);
  expect((await vlez(brauzar(), { sub: '3', email: 'x@example.com', email_verified: true, nonce: 'чужд' })).headers.get('Location')).toContain('greshka=dostavchik');
});

test('Cloud влиза със своята тайна, а кодът на едната услуга не важи за другата', async () => {
  const x = brauzar(), CLOUD = 'https://cloud.test/api/auth/buladmin/callback';
  await x.nov('cloud@example.com');
  const kodat = async () => kam(await x.zayavka(await adres({ client_id: 'cloud', redirect_uri: CLOUD }))).searchParams.get('code');
  const smeni = async (oshte) => x.zayavka('/oauth/token', zaRazmyana(await kodat(), { redirect_uri: CLOUD, ...oshte }));
  expect((await smeni({})).status).toBe(400); // порталът с код за Cloud
  expect((await smeni({ client_id: 'cloud' })).status).toBe(401); // Cloud с тайната на портала
  const r = await smeni({ client_id: 'cloud', client_secret: 'cloud-tayna' });
  expect(chast((await r.json()).id_token, 1)).toMatchObject({ aud: 'cloud', email: 'cloud@example.com', email_verified: true });
  expect((await x.api('profil')).x.uslugi.find((u) => u.id === 'cloud')).toMatchObject({ vklyuchena: true, posledno: expect.any(Number) });
});

test('Google се свързва от профила само за същия влязъл човек и се премахва', async () => {
  const vlez = async (x, kato, sub) => {
    const { x: n } = await x.api('svarzhi', { dostavchik: 'google' }), q = new URL(n.kam).searchParams;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ id_token: `x.${b64url(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'google-klient', exp: Date.now() / 1000 + 60, nonce: q.get('nonce'), sub, email: 'drug@example.com', email_verified: false }))}.x` }));
    if (kato) await kato();
    const r = await x.zayavka(`/api/oauth/google/obratno?${new URLSearchParams({ state: q.get('state'), code: 'k' })}`);
    vi.restoreAllMocks();
    return kam({ headers: new Headers({ Location: ID + r.headers.get('Location') }) }).searchParams.get('svarzan');
  };
  const a = brauzar(), b = brauzar();
  await a.nov('parvi@example.com'); await b.nov('vtori@example.com');
  expect(await vlez(a, null, 's1')).toBe('da');
  expect((await a.api('profil')).x.svarzani).toEqual(['google']);
  expect(await vlez(b, null, 's1')).toBe('zaet');
  expect(await vlez(b, () => b.api('izlez', {}), 's2')).toBe('ne'); // излязъл междувременно
  await b.nov('treti@example.com');
  const { x: n } = await b.api('svarzhi', { dostavchik: 'google' });
  expect(n.kam).toContain('accounts.google.com');
  expect((await b.api('profil')).x.svarzani).toEqual([]);
  expect((await a.api('razvarzhi', { dostavchik: 'google' })).status).toBe(200);
  expect((await a.api('profil')).x.svarzani).toEqual([]);
  expect((await a.api('svarzhi', { dostavchik: '__proto__' })).status).toBe(422);
  expect((await brauzar().api('svarzhi', { dostavchik: 'google' })).status).toBe(401);
});

test('искане за лични данни се записва и има дневна граница', async () => {
  const x = brauzar();
  await x.nov('iskane@example.com');
  expect((await x.api('iskane', { vid: 'chuzhdo' })).status).toBe(422);
  expect((await x.api('iskane', { vid: 'popravka' })).status).toBe(422);
  for (let i = 0; i < 5; i++) expect((await x.api('iskane', { vid: 'kopie' })).status).toBe(200);
  expect((await x.api('iskane', { vid: 'kopie' })).status).toBe(429);
  expect((await x.api('profil')).x.iskaniya).toHaveLength(5);
});

test('локално без ключове Microsoft е с измислен човек, а имейлът му пак се доказва с връзка', async () => {
  const x = brauzar(), nachalo = (await x.zayavka('/api/oauth/microsoft/nachalo')).headers.get('Location');
  const r = new URL((await x.zayavka(nachalo)).headers.get('Location'), ID);
  expect(r.searchParams.get('prateno')).toBe('1');
  expect((await x.api('profil')).status).toBe(401);
  const t = r.hash.slice(3);
  expect((await x.api('vizhvrazka', { t })).x).toMatchObject({ nachin: 'microsoft', nov: true });
  expect((await x.api('aktivirai', { t, ime: 'Мария Петрова' })).status).toBe(200);
  expect((await x.api('profil')).x.svarzani).toEqual(['microsoft']);
});

test('публикуваната версия праща http към https, а страниците си остават', async () => {
  const { default: worker } = await import('../src/index.js');
  const { env } = await import('cloudflare:test');
  const STRANITSI = { fetch: async (z) => new Response(new URL(z.url).pathname) }; // статичните файлове ги няма в тестовата среда
  const vzemi = (adres, sreda) => worker.fetch(new Request(adres, { redirect: 'manual' }), { ...env, STRANITSI, ...sreda }, {});
  for (const pat of ['/vhod/?z=1', '/api/rezhim']) {
    const r = await vzemi(`http://id.test${pat}`, { OBSHT_DOMEYN: 'buladmin.eu' });
    expect([r.status, r.headers.get('Location')]).toEqual([301, `https://id.test${pat}`]);
  }
  // Проверката на домейна от Microsoft минава и при затворен вход.
  const ms = await vzemi('https://id.test/.well-known/microsoft-identity-association.json', { PRIMER: '', OTVOREN: '', MS_KLIENT: 'nomer' });
  expect([ms.status, ms.headers.get('Content-Type'), await ms.json()]).toEqual([200, 'application/json', { associatedApplications: [{ applicationId: 'nomer' }] }]);
  for (const pat of ['/vhod/', '/.well-known/assetlinks.json']) expect(await (await vzemi(`https://id.test${pat}`, { OBSHT_DOMEYN: 'buladmin.eu' })).text()).toBe(pat);
});

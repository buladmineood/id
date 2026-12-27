// Входната точка: проверява заявката и сесията и препраща. Правилата са в Profili и oidc.js.
import { Profili, SESIYA_MS, ZAPOMNENA_MS } from './profili.js';
import { Parolnik } from './parola.js';
import { obekt } from './obekti.js';
import { slucheen } from './obshti.js';
import * as oauth from './oauth.js';
import * as oidc from './oidc.js';
import { klient, spisak } from './uslugi.js';
import * as admin from './admin.js';
import * as pisma from './pisma.js';
export { Profili, Parolnik };

const MAKS_TYALO = 16 * 1024, DEN = 86_400_000, SKORO_MS = 15 * 60_000;
const ISKANIYA = { kopie: 'Копие на данните', popravka: 'Поправка', iztrivane: 'Изтриване', drugo: 'Друго право' };
const SPRYAN = 'Профилът е спрян. Пишете на call@buladmin.eu.';
const otgovor = (x, status = 200) => Response.json(x, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
const otkaz = (status, greshka) => otgovor({ greshka }, status);
const kato = (r) => (r.greshka ? otkaz(r.status, r.greshka) : otgovor(r));
const poshta = (x) => String(x ?? '').trim().toLowerCase();
const imeylLi = (m) => m.length <= 254 && /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(m);
const imeto = (x) => String(x ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);

// __Host-: бисквитката важи само за id.buladmin.eu и друг поддомейн не може да я подмени.
const IME = { sesiya: '__Host-id_sesiya', ustroystvo: '__Host-id_ustroystvo', oauth: '__Host-id_oauth', svarzhi: '__Host-id_svarzhi' };
const otBiskvitka = (req, ime) => new RegExp(`(?:^|;\\s*)${IME[ime]}=([0-9a-f]{64})(?:;|$)`).exec(req.headers.get('Cookie') ?? '')?.[1] ?? null;
const biskvitka = (ime, token, ms) => `${IME[ime]}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${ms / 1000}`;
// Общ знак за поддомейните, че някой е влязъл. Не носи данни и нищо не отваря: по него услугата решава дали да пита id.
const znak = (env, ms) => `buladmin_vlyazal=${ms ? 1 : ''}; Path=/; ${env.OBSHT_DOMEYN ? `Domain=${env.OBSHT_DOMEYN}; ` : ''}Secure; SameSite=Lax; Max-Age=${ms / 1000}`;
const sBiskvitki = (r, ...b) => { for (const x of b) r.headers.append('Set-Cookie', x); return r; };

/** „Chrome на Windows“: колкото човек да познае устройството си. */
function ustroystvoNa(req) {
  const u = req.headers.get('User-Agent') ?? '', koe = (d) => d.find(([re]) => re.test(u))?.[1];
  const b = koe([[/Edg/, 'Edge'], [/OPR|Opera/, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']]) ?? 'Браузър';
  const o = koe([[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS/, 'Mac'], [/Linux/, 'Linux']]);
  return o ? `${b} на ${o}` : b;
}
/** Какво не ѝ е наред на паролата, или празно. */
function slabaParola(p, imeyl) {
  if (p.length < 10 || p.length > 200) return 'Паролата трябва да е поне 10 знака.';
  const ime = imeyl.split('@')[0];
  return (ime.length > 3 && p.toLowerCase().includes(ime)) || /^(.)\1+$/.test(p) ? 'Изберете парола, която не съдържа имейла Ви и не е един повторен знак.' : '';
}

let bazata = false; // проверява се веднъж за всяко копие на Worker-а

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), put = url.pathname, pishe = req.method === 'POST', ip = req.headers.get('CF-Connecting-IP');
    // Публикуваната версия работи само по https: паролата не бива да мине открито по мрежата.
    if (env.OBSHT_DOMEYN && url.protocol === 'http:') { url.protocol = 'https:'; return new Response(null, { status: 301, headers: { Location: url.href } }); }
    if (!/^\/(api|oauth|\.well-known)\//.test(put) || put === '/.well-known/assetlinks.json') return env.STRANITSI.fetch(req); // приложението за Android
    // Microsoft проверява тук, че домейнът е на приложението за вход. Важи и докато входът е затворен.
    if (!pishe && put === '/.well-known/microsoft-identity-association.json' && env.MS_KLIENT) return Response.json({ associatedApplications: [{ applicationId: env.MS_KLIENT }] });
    const profili = obekt(ctx.exports, 'Profili', 'profili');
    /** Връзката отива по пощата, след като отговорът е тръгнал: по времето не личи има ли профил. */
    const pratiVrazka = (imeyl, t, z) => ctx.waitUntil(profili.vizhVrazka(t).then((v) => v && pisma.vrazka(env, url.origin, imeyl, { t, z, nov: v.nov, do: v.do })));
    const parolnik = () => obekt(ctx.exports, 'Parolnik', `p${crypto.getRandomValues(new Uint8Array(1))[0] % 8}`);
    if (!pishe && req.method !== 'GET') return otkaz(405, 'Непозволен метод.');
    if (!env.PRIMER && !env.OTVOREN) return otkaz(503, 'Входът още не е отворен.');
    if (!(bazata ||= await profili.gotova())) return otkaz(503, 'Входът временно не работи. Опитайте след няколко минути.');
    const token = otBiskvitka(req, 'sesiya'), koy = async () => (token ? profili.koy(token) : null);

    // ---- за услугите
    if (!pishe && put === '/.well-known/openid-configuration') return oidc.opisanie(url);
    if (!pishe && put === '/oauth/jwks') return otgovor(await profili.yavniKlyuchove());
    if (!pishe && put === '/oauth/authorize') {
      const az = await koy(), r = await oidc.poiskay(env, url, profili, az);
      return az ? r : sBiskvitki(r, znak(env, 0)); // изтекла сесия: услугите спират да питат
    }
    if (pishe && put === '/oauth/token') return oidc.razmeni(env, url, req, profili);
    if (!pishe && put === '/oauth/userinfo') return oidc.chovekat(req, profili);
    if (!put.startsWith('/api/')) return otkaz(404, 'Няма такъв адрес.');

    const klyuchUstroystvo = otBiskvitka(req, 'ustroystvo') ?? slucheen(), ustroystvo = ustroystvoNa(req);
    const otkade = (zapomni) => ({ ustroystvo, klyuchUstroystvo, zapomni: zapomni === true });
    const sledVhod = (s, zapomni) => [biskvitka('sesiya', s.token, zapomni === true ? ZAPOMNENA_MS : SESIYA_MS), biskvitka('ustroystvo', klyuchUstroystvo, 400 * DEN), znak(env, zapomni === true ? ZAPOMNENA_MS : SESIYA_MS)];
    const vlyazal = (s, zapomni) => (s.spryan ? otkaz(403, SPRYAN) : sBiskvitki(otgovor({ ok: true, ...(s.chakaKod && { kod: true }) }), ...sledVhod(s, zapomni)));

    // ---- Google и Microsoft
    /** Къде да отиде човекът: { kam, state } или null. */
    const kamDostavchik = async (dostavchik, oshte) => {
      const pomni = (d) => profili.zapomni('oauth', { ...d, ...oshte }, 10 * 60_000);
      if (!oauth.primeren(env, dostavchik)) return oauth.nachalo(env, url, dostavchik, pomni);
      const state = await pomni({ primer: true });
      return { kam: `/api/oauth/${dostavchik}/obratno?state=${state}`, state };
    };
    const vanshen = /^\/api\/oauth\/(\w+)\/(nachalo|obratno)$/.exec(put);
    if (vanshen && !pishe) {
      const [, dostavchik, stapka] = vanshen;
      const kam = (pat, ...b) => sBiskvitki(new Response(null, { status: 302, headers: { Location: pat, 'Cache-Control': 'no-store' } }), ...b);
      if (stapka === 'nachalo') {
        const z = /^[0-9a-f]{64}$/.exec(url.searchParams.get('z') ?? '')?.[0] ?? null;
        const r = await kamDostavchik(dostavchik, { z, zapomni: url.searchParams.has('zapomni') });
        return r ? kam(r.kam, biskvitka('oauth', r.state, 10 * 60_000)) : kam(`/vhod/?greshka=dostavchik&ot=${dostavchik}`);
      }
      const krai = biskvitka('oauth', '', 0), state = url.searchParams.get('state') ?? '';
      const pomni = state && state === otBiskvitka(req, 'oauth') ? await profili.vzemi('oauth', state) : null;
      const c = pomni && (pomni.primer ? oauth.primeren(env, dostavchik) : await oauth.kray(env, url, dostavchik, pomni)), z = pomni?.z ? `z=${pomni.z}` : '';
      if (pomni?.profil) {
        // Свързване от „Защита“: само за същия човек, който го е започнал и още е влязъл.
        const az = c && (await koy()), chiy = c && (await profili.svarzaniyat(c.klyuch));
        const moga = az && !az.chakaKod && az.profil === pomni.profil && (!chiy || chiy === az.profil);
        if (moga && !chiy) await profili.svarzhi(c.klyuch, az.profil);
        return kam(`/profil/?svarzan=${moga ? 'da' : chiy && chiy !== pomni.profil ? 'zaet' : 'ne'}#zashtita`, krai);
      }
      if (!c) return kam(`/vhod/?greshka=dostavchik&ot=${dostavchik}&${z}`, krai);
      const svarzan = await profili.svarzaniyat(c.klyuch);
      if (svarzan) {
        const s = await profili.sesiya(svarzan, dostavchik, otkade(pomni.zapomni));
        if (s.spryan) return kam(`/vhod/?greshka=spryan&${z}`, krai);
        return kam(`/vhod/?${s.chakaKod ? 'kod=1&' : ''}${z}`, krai, ...sledVhod(s, pomni.zapomni));
      }
      // Първи път с този акаунт: свързва се, когато имейлът е доказан, направо от доставчика или с писмо.
      const chaka = biskvitka('svarzhi', await profili.zapomni('svarzhi', { klyuch: c.klyuch, imeyl: c.imeyl }, DEN), DEN);
      const t = await profili.novaVrazka(c.imeyl, { ip, dokazan: c.dokazan, nachin: dostavchik, ime: c.ime });
      if (!t) return kam(`/vhod/?greshka=mnogo&${z}`, krai);
      if (c.dokazan) return kam(`/vhod/?${z}#t=${t}`, krai, chaka);
      pratiVrazka(c.imeyl, t, pomni.z);
      return kam(`/vhod/?prateno=1&ot=${dostavchik}&${z}${env.PRIMER ? `#t=${t}` : ''}`, krai, chaka);
    }

    let t = null;
    if (pishe) {
      // Чужд сайт не може да прати JSON от името на влезлия човек.
      const origin = req.headers.get('Origin');
      if ((origin && origin !== url.origin) || !req.headers.get('Content-Type')?.startsWith('application/json')) return otkaz(403, 'Заявката не идва от id.buladmin.eu.');
      const tekst = await req.text();
      try { t = tekst.length <= MAKS_TYALO ? JSON.parse(tekst) : null; } catch { /* отказва се по-долу */ }
      if (!t || typeof t !== 'object') return otkaz(400, 'Заявката не може да се прочете.');
    }

    // ---- без сесия
    switch (`${req.method} ${put.slice(5)}`) {
      case 'GET rezhim': {
        const z = await profili.pogledni('zayavka', url.searchParams.get('z') ?? '');
        return otgovor({ primer: Boolean(env.PRIMER), vlizane: oauth.vklyucheni(env), usluga: (z && klient(env, z.usluga)?.ime) || null });
      }
      case 'POST vrazka': {
        const imeyl = poshta(t.imeyl);
        if (!imeylLi(imeyl)) return otkaz(422, 'Въведете имейл като ime@primer.bg.');
        const v = await profili.novaVrazka(imeyl, { ip });
        // Отговорът е еднакъв и при твърде много искания: не издава кой имейл има профил.
        if (v) pratiVrazka(imeyl, v, /^[0-9a-f]{64}$/.exec(t.z ?? '')?.[0] ?? null);
        return otgovor({ ok: true, ...(v && env.PRIMER && { t: v }) }); // на екрана излиза само при локална работа
      }
      // Жетонът идва в тялото, за да не остава в адреси и дневници.
      case 'POST vizhvrazka': return otgovor((await profili.vizhVrazka(String(t.t ?? ''))) ?? { nyama: true });
      case 'POST aktivirai': {
        const v = await profili.vizhVrazka(String(t.t ?? ''));
        if (!v) return otkaz(410, 'Връзката вече не важи. Поискайте нова.');
        const ime = imeto(t.ime), nova = t.parola ? String(t.parola) : null;
        if (v.nov && !ime) return otkaz(422, 'Въведете името си.');
        if (nova) { const g = slabaParola(nova, v.imeyl); if (g) return otkaz(422, g); }
        // Google или Microsoft се свързва само в браузъра, от който е започнало влизането.
        const chaka = otBiskvitka(req, 'svarzhi'), svarzhi = chaka && (await profili.vzemi('svarzhi', chaka));
        const s = await profili.otvoriVrazka(String(t.t), { ime, svarzhi, otpechatak: nova && (await parolnik().otpechatak(nova)), ...otkade(t.zapomni) });
        if (!s) return otkaz(410, 'Връзката вече не важи. Поискайте нова.');
        if (nova && !v.nov && !s.chakaKod && !s.spryan) ctx.waitUntil(pisma.novaParola(env, url.origin, v.imeyl));
        return vlyazal(s, t.zapomni);
      }
      case 'POST parola': {
        const imeyl = poshta(t.imeyl), { spryan, profil, parola } = await profili.zaParola(imeyl, ip);
        if (spryan) return otkaz(429, 'Твърде много опити. Изчакайте 15 минути или влезте с връзка по имейл.');
        if (!(await parolnik().proveri(String(t.parola ?? '').slice(0, 200), parola))) return otkaz(401, 'Имейлът или паролата не са верни. Може да влезете и с връзка по имейл.');
        return vlyazal(await profili.vernaParola(profil, imeyl, otkade(t.zapomni)), t.zapomni);
      }
      // Човекът е излязъл от услуга: питаме го дали да излезе и оттук. Адресът за връщане е само от списъка.
      case 'GET izhod': {
        const u = klient(env, url.searchParams.get('ot')), az = await koy();
        return otgovor({ usluga: u?.ime ?? null, adres: u?.adres ?? '/vhod/', vlyazal: Boolean(az), imeyl: az?.imeyl ?? null });
      }
      case 'POST izlez':
        if (token) await profili.izlez(token);
        return sBiskvitki(otgovor({ ok: true }), biskvitka('sesiya', '', 0), znak(env, 0));
    }

    // ---- оттук нататък само с влизане
    const az = await koy();
    if (!az) return otkaz(401, 'Влезте отново.');
    if (az.chakaKod) {
      if (!pishe || put !== '/api/vtorikod') return otgovor({ greshka: 'Въведете кода от телефона.', kod: true }, 401);
      return kato(await profili.vtoriKod(token, az.profil, t.kod, { zapomni: t.zapomni === true, klyuchUstroystvo: otBiskvitka(req, 'ustroystvo'), ustroystvo }));
    }
    const { profil } = az;
    const smenenKod = (r, vklyuchen) => { if (!r.greshka) ctx.waitUntil(pisma.kodat(env, url.origin, az.imeyl, vklyuchen)); return kato(r); };
    if (put.startsWith('/api/admin/')) return kato(await admin.otgovori(env, profili, az, `${req.method} ${put.slice(11)}`, t, { token, ustroystvo, vidove: ISKANIYA, imeylLi, pisma: { kod: (imeyl) => ctx.waitUntil(pisma.mahnatKod(env, url.origin, imeyl)), otgovor: (imeyl, x) => pisma.iskaneOtgovor(env, url.origin, imeyl, x) } }));
    switch (`${req.method} ${put.slice(5)}`) {
      case 'POST prodalzhi': return kato(await oidc.prodalzhi(env, url, profili, az, t));
      case 'GET profil': {
        const { uslugi, ...p } = await profili.profil(profil), moi = Object.fromEntries(uslugi.map((x) => [x.usluga, x]));
        return otgovor({ ...p, imaParola: az.imaParola, bezStara: az.nachin !== 'parola' && Date.now() - az.ot < SKORO_MS, tekushta: az.sesiya, uslugi: spisak(env).map((u) => ({ ...u, ot: moi[u.id]?.ot ?? null, posledno: moi[u.id]?.posledno ?? null })) });
      }
      case 'POST ime': {
        const ime = imeto(t.ime);
        if (!ime) return otkaz(422, 'Въведете името си.');
        await profili.smeniIme(profil, ime);
        return otgovor({ ok: true });
      }
      case 'POST novaparola': {
        const nova = String(t.parola ?? ''), g = slabaParola(nova, az.imeyl);
        if (g) return otkaz(422, g);
        // Скоро влезлият с връзка, Google или Microsoft може да е забравил старата парола.
        if (az.imaParola && !(az.nachin !== 'parola' && Date.now() - az.ot < SKORO_MS)) {
          const { spryan, parola } = await profili.zaParola(az.imeyl, ip);
          if (spryan) return otkaz(429, 'Твърде много опити. Изчакайте 15 минути.');
          if (!(await parolnik().proveri(String(t.stara ?? '').slice(0, 200), parola))) return otkaz(422, 'Сегашната парола не е вярна.');
        }
        await profili.smeniParola(profil, await parolnik().otpechatak(nova), token);
        ctx.waitUntil(pisma.novaParola(env, url.origin, az.imeyl));
        return otgovor({ ok: true });
      }
      case 'POST svarzhi': {
        const d = String(t.dostavchik ?? ''), r = oauth.vklyucheni(env)[d] === true && (await kamDostavchik(d, { profil }));
        return r ? sBiskvitki(otgovor({ kam: r.kam }), biskvitka('oauth', r.state, 10 * 60_000)) : otkaz(422, 'Този вход не е включен.');
      }
      case 'POST razvarzhi': {
        if (!Object.hasOwn(oauth.vklyucheni(env), String(t.dostavchik ?? ''))) return otkaz(422, 'Няма такъв вход.');
        await profili.razvarzhi(profil, t.dostavchik);
        return otgovor({ ok: true });
      }
      case 'POST iskane': {
        const vid = Object.hasOwn(ISKANIYA, String(t.vid ?? '')) ? t.vid : null, opisanie = String(t.opisanie ?? '').trim().slice(0, 2000);
        if (!vid) return otkaz(422, 'Изберете какво искате.');
        if ((vid === 'popravka' || vid === 'drugo') && !opisanie) return otkaz(422, 'Опишете какво искате.');
        if (!(await profili.dopuska(`iskane|${profil}`, 5, DEN))) return otkaz(429, 'Подадохте няколко искания днес. За още пишете на dpo@buladmin.eu.');
        await profili.iskane(profil, vid, opisanie); // вижда се в администрацията; писмото е само известие
        ctx.waitUntil(pisma.iskane(env, { vid: ISKANIYA[vid], opisanie, ime: az.ime, imeyl: az.imeyl, profil }));
        return otgovor({ ok: true });
      }
      case 'POST izlezot': await profili.krayNaSesiya(profil, t.id ? String(t.id) : null, az.sesiya); return otgovor({ ok: true });
      case 'POST vtorinachalo': return kato(await profili.vtoriNachalo(profil, az.imeyl));
      case 'POST vtoripotvardi': return smenenKod(await profili.vtoriPotvardi(profil, t.kod, token), true);
      case 'POST vtorispri': return smenenKod(await profili.vtoriSpri(profil, t.kod), false);
    }
    return otkaz(404, 'Няма такъв адрес.');
  },
};

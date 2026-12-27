// id като доставчик на вход за услугите: OpenID Connect, само код с PKCE (S256) и с тайна на услугата.
import { ednakvi, hash64 } from './obshti.js';
import { klient } from './uslugi.js';

const KOD_MS = 60_000, ZAYAVKA_MS = 60 * 60_000, DOSTAP_MS = 5 * 60_000;
const json = (x, status = 200, headers = {}) => Response.json(x, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers } });
const kam = (adres) => new Response(null, { status: 302, headers: { Location: adres, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
const otgovorKam = (url, z, x) => { const u = new URL(z.obratno); u.search = new URLSearchParams({ ...x, ...(z.state && { state: z.state }), iss: url.origin }); return u.href; };

export const opisanie = (url) => json({
  issuer: url.origin,
  authorization_endpoint: `${url.origin}/oauth/authorize`,
  token_endpoint: `${url.origin}/oauth/token`,
  userinfo_endpoint: `${url.origin}/oauth/userinfo`,
  jwks_uri: `${url.origin}/oauth/jwks`,
  response_types_supported: ['code'], grant_types_supported: ['authorization_code'], subject_types_supported: ['public'],
  id_token_signing_alg_values_supported: ['RS256'], code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic'],
  scopes_supported: ['openid', 'email', 'profile'], claims_supported: ['sub', 'email', 'email_verified', 'name', 'auth_time', 'amr'],
  authorization_response_iss_parameter_supported: true,
});

/** Стъпка 1: услугата праща човека тук. `az` е влезлият или null. */
export async function poiskay(env, url, profili, az) {
  const q = url.searchParams, k = klient(env, q.get('client_id'));
  // Без познат адрес за връщане човекът остава тук: иначе id би пращал хора и кодове където му кажат.
  if (!k || q.get('redirect_uri') !== k.obratno) return kam(`${url.origin}/vhod/?greshka=usluga`);
  const z = { usluga: k.id, obratno: k.obratno, state: (q.get('state') ?? '').slice(0, 500), nonce: (q.get('nonce') ?? '').slice(0, 200), proba: q.get('code_challenge') ?? '' };
  const greshka = (error) => kam(otgovorKam(url, z, { error }));
  if (q.get('response_type') !== 'code') return greshka('unsupported_response_type');
  if (!(q.get('scope') ?? '').split(' ').includes('openid')) return greshka('invalid_scope');
  if (!z.state || !z.nonce || !/^[\w-]{43}$/.test(z.proba) || q.get('code_challenge_method') !== 'S256') return greshka('invalid_request');
  const prompt = (q.get('prompt') ?? '').split(' ');
  if (prompt.includes('login')) z.sled = Date.now();
  if (prompt.includes('consent')) z.pitay = true;
  // Услугите са на БУЛАДМИН, затова влезлият минава направо. Пита се само когато услугата го поиска, при свързване на стар профил.
  const gotov = az && !az.chakaKod && !z.sled && !z.pitay;
  if (gotov) return kam(await izday(url, profili, az, z));
  if (prompt.includes('none')) return greshka(z.pitay && az && !az.chakaKod ? 'consent_required' : 'login_required');
  // Приложението за Android вече е попитало с какво се влиза, затова страницата отваря направо избрания вход.
  const idp = ['google', 'microsoft'].find((x) => x === q.get('idp'));
  return kam(`${url.origin}/vhod/?z=${await profili.zapomni('zayavka', z, ZAYAVKA_MS)}${idp ? `&idp=${idp}` : ''}`);
}
/** Влезлият е потвърдил: еднократен код към услугата. Връща адреса, на който отива браузърът. */
async function izday(url, profili, az, z) {
  await profili.vlizaVUsluga(az.profil, z.usluga);
  const code = await profili.zapomni('kod', { usluga: z.usluga, obratno: z.obratno, nonce: z.nonce, proba: z.proba, profil: az.profil, imeyl: az.imeyl, ime: az.ime, ot: az.ot, amr: [...(az.nachin === 'parola' ? ['pwd'] : []), ...(az.sKod ? ['otp', 'mfa'] : [])] }, KOD_MS);
  return otgovorKam(url, z, { code });
}
/** Стъпка 2, от страницата за вход: { potvardi } когато услугата иска потвърждение, { kam } когато е готово. */
export async function prodalzhi(env, url, profili, az, t) {
  const z = await profili.pogledni('zayavka', t.z ?? '');
  if (!z) return { status: 410, greshka: 'Влизането отне твърде дълго. Върнете се в услугата и опитайте пак.' };
  if (z.sled && az.ot < z.sled) return { status: 401, greshka: 'Влезте отново, за да продължите.' };
  if (z.pitay && t.saglasen !== true) return { potvardi: klient(env, z.usluga)?.ime ?? '', imeyl: az.imeyl, ime: az.ime };
  if (!(await profili.vzemi('zayavka', t.z))) return { status: 410, greshka: 'Това влизане вече е използвано.' };
  return { kam: await izday(url, profili, az, z) };
}

/** Стъпка 3: сървърът на услугата сменя кода за подписано потвърждение. */
export async function razmeni(env, url, req, profili) {
  const greshka = (error, status = 400) => json({ error }, status, status === 401 ? { 'WWW-Authenticate': 'Basic realm="id"' } : {});
  if (!req.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')) return greshka('invalid_request');
  const tekst = await req.text();
  if (tekst.length > 8192) return greshka('invalid_request');
  const t = new URLSearchParams(tekst);
  let id = t.get('client_id'), tayna = t.get('client_secret');
  const osnovno = /^Basic (.+)$/.exec(req.headers.get('Authorization') ?? '')?.[1];
  if (osnovno) try { [id, tayna] = atob(osnovno).split(':').map(decodeURIComponent); } catch { return greshka('invalid_client', 401); }
  const k = klient(env, id);
  if (!k || !(await ednakvi(tayna, k.tayna))) return greshka('invalid_client', 401);
  if (t.get('grant_type') !== 'authorization_code') return greshka('unsupported_grant_type');
  const x = await profili.vzemi('kod', t.get('code') ?? ''); // изчезва и при грешка: втори опит няма
  if (!x || x.usluga !== k.id || x.obratno !== t.get('redirect_uri') || (await hash64(t.get('code_verifier') ?? '')) !== x.proba) return greshka('invalid_grant');
  const sega = Math.floor(Date.now() / 1000);
  const chovek = { sub: x.profil, email: x.imeyl, email_verified: true, ...(x.ime && { name: x.ime }) };
  return json({
    access_token: await profili.zapomni('dostap', chovek, DOSTAP_MS), token_type: 'Bearer', expires_in: DOSTAP_MS / 1000, scope: 'openid email profile',
    id_token: await profili.podpishi({ iss: url.origin, aud: k.id, iat: sega, exp: sega + 300, auth_time: Math.floor(x.ot / 1000), nonce: x.nonce, ...(x.amr.length && { amr: x.amr }), ...chovek }),
  });
}
export async function chovekat(req, profili) {
  const t = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('Authorization') ?? '')?.[1], x = t && (await profili.pogledni('dostap', t));
  return x ? json(x) : json({ error: 'invalid_token' }, 401, { 'WWW-Authenticate': 'Bearer error="invalid_token"' });
}

// Писмата: до кого, от коя кутия, накъде води връзката и какво става, когато Microsoft откаже.
import { env } from 'cloudflare:test';
import { exports } from 'cloudflare:workers';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';
import * as pisma from '../src/pisma.js';

const T = 'a'.repeat(64), Z = 'b'.repeat(64), ID = 'https://id.test';
let sreda;
beforeAll(async () => {
  const k = await crypto.subtle.generateKey({ name: 'RSA-PSS', hash: 'SHA-256', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify']);
  sreda = { PRIMER: '', PODATEL: 'no-reply@buladmin.eu', SP_TENANT: 'org', SP_KLIENT: 'klient', SP_SERTIFIKAT: 'x', SP_KLYUCH: btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('pkcs8', k.privateKey)))) };
});
afterEach(() => vi.restoreAllMocks());
function poshta(status = 202) {
  const prateni = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (adres, init) => {
    if (String(adres).startsWith('https://login.')) return Response.json({ access_token: 'j', expires_in: 3600 });
    prateni.push({ adres, ...JSON.parse(init.body) });
    return status === 202 ? new Response(null, { status }) : Response.json({ error: { code: 'ErrorAccessDenied' } }, { status });
  });
  return prateni;
}

test('връзката отива само до човека, от кутията на id, и го връща в услугата', async () => {
  const prateni = poshta();
  expect(await pisma.vrazka(sreda, ID, 'a@example.com', { t: T, z: Z, nov: true, do: Date.UTC(2026, 11, 27, 10, 5) })).toBe(true);
  await pisma.vrazka(sreda, ID, 'a@example.com', { t: T, nov: false, do: Date.now() });
  const [nov, star] = prateni;
  expect(nov.adres).toBe('https://graph.microsoft.com/v1.0/users/no-reply%40buladmin.eu/sendMail');
  expect(nov.message.toRecipients).toEqual([{ emailAddress: { address: 'a@example.com' } }]);
  expect(nov.saveToSentItems).toBe(false);
  expect(nov.message.body.content).toContain(`href="${ID}/vhod/?z=${Z}#t=${T}"`);
  expect(nov.message.body.content).toContain(`>${ID}/vhod/?z=${Z}#t=${T}</a>`); // адресът се вижда и без бутон
  expect(star.message.body.content).toContain(`>${ID}/vhod/#t=${T}</a>`);
  expect(nov.message.body.content).toContain('12:05'); // българско време
  expect(star.message.body.content).toContain(`href="${ID}/vhod/#t=${T}"`);
  expect(star.message.subject).not.toBe(nov.message.subject);
});

test('искането за лични данни отива до длъжностното лице и не вмъква чужд код', async () => {
  const prateni = poshta();
  expect(await pisma.iskane({ ...sreda, DLZD: 'dpo@buladmin.eu' }, { vid: 'Поправка', opisanie: '<img src=x>\nред', ime: '<b>', imeyl: 'a@example.com', profil: 'p1' })).toBe(true);
  expect(prateni[0].message.toRecipients).toEqual([{ emailAddress: { address: 'dpo@buladmin.eu' } }]);
  expect(prateni[0].message.body.content).not.toContain('<img');
  expect(prateni[0].message.body.content).toContain('&#60;img src=x&#62;<br>ред');
});

test('отказът не гърми и не оставя имейла в дневника', async () => {
  poshta(403);
  const g = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(await pisma.novaParola(sreda, ID, 'taen@example.com')).toBe(false);
  expect(g.mock.calls.join()).toContain('403');
  expect(g.mock.calls.join()).not.toContain('taen@');
});

test('кое действие праща писмо', async () => {
  const dnevnik = vi.spyOn(console, 'log').mockImplementation(() => {}), b = new Map();
  const api = async (pat, telo) => {
    const r = await exports.default.fetch(new Request(`${ID}/api/${pat}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: [...b].map((x) => x.join('=')).join('; ') }, body: JSON.stringify(telo) }));
    for (const x of r.headers.getSetCookie()) { const [, k, v] = /^([^=]+)=([^;]*)/.exec(x); b.set(k, v); }
    return r.json();
  };
  const ima = (t) => vi.waitFor(() => expect(dnevnik.mock.calls.join()).toContain(t)), imeyl = 'pisma@example.com';
  const { t } = await api('vrazka', { imeyl });
  await ima('Потвърдете имейла си');
  await api('aktivirai', { t, ime: 'Мария', parola: 'дълга и сигурна' });
  expect(dnevnik.mock.calls.join()).not.toContain('Паролата Ви'); // първата парола не е смяна
  const { t: t2 } = await api('vrazka', { imeyl });
  await ima('Връзка за вход');
  await api('aktivirai', { t: t2, parola: 'друга и сигурна' });
  await ima('Паролата Ви за БУЛАДМИН е сменена');
  expect(env.PRIMER).toBe('1');
});

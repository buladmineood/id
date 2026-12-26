// Писмата на id. Излизат през Exchange от кутията PODATEL; приложението може да праща само от нея.
// Локално не се изпращат: връзката излиза на екрана.
import { Graph } from './graph.js';

// Един вход в Microsoft стига за всички писма от една среда.
const grafi = new WeakMap();
const graf = (env) => { if (!grafi.has(env)) grafi.set(env, new Graph(env)); return grafi.get(env); };
const esc = (x) => String(x).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const p = (t, stil = '') => `<p style="margin:0 0 16px;${stil}">${t}</p>`;
const chas = (ms) => new Date(ms).toLocaleString('bg-BG', { timeZone: 'Europe/Sofia', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

// Някои пощи не показват бутона, затова адресът е и написан.
const zapasen = (adres) => (adres.startsWith('https:') ? p(`Ако не виждате бутон, отворете този адрес:<br><a href="${esc(adres)}" style="color:#10294C;word-break:break-all">${esc(adres)}</a>`) : '');
/** Само таблици и цветове, без картинки: пощите ги крият, докато човек не ги разреши. */
function list(zaglavie, redove, buton, sled) {
  return `<!DOCTYPE html><html lang="bg"><body style="margin:0;padding:24px 12px;background:#FBFAF7;color:#10294C;font-family:Onest,'Segoe UI',Arial,sans-serif;font-size:16px;line-height:1.5"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border:1px solid #DCD7CB"><tr><td style="background:#10294C;border-bottom:3px solid #B5862A;padding:24px 32px;font-size:22px;font-weight:bold;letter-spacing:1px;color:#FFFFFF">БУЛ<span style="color:#E0B65E">АДМИН</span></td></tr><tr><td style="padding:32px 32px 16px;text-align:left"><h1 style="margin:0 0 16px;font-size:24px;line-height:1.25">${esc(zaglavie)}</h1>${redove.map((r) => p(r)).join('')}${
    p(`<a href="${esc(buton.adres)}" style="display:inline-block;background:#10294C;color:#FFFFFF;padding:13px 26px;border-radius:8px;text-decoration:none;font-weight:bold">${esc(buton.tekst)}</a>`)}${zapasen(buton.adres)}${sled.map((r) => p(r)).join('')}${p('БУЛАДМИН<br>Това писмо е автоматично. За въпроси: <a href="mailto:call@buladmin.eu" style="color:#10294C">call@buladmin.eu</a>', 'color:#4A5A73;font-size:14px;border-top:1px solid #DCD7CB;padding-top:16px')}</td></tr></table></td></tr></table></body></html>`;
}
/** Копие в „Изпратени“ не остава. Грешката се записва без имейла и без съдържанието. */
async function prati(env, imeyl, zaglavie, redove, buton, sled = []) {
  if (env.PRIMER) { console.log(`Писмо, което локално не се изпраща: ${zaglavie}`); return true; }
  try {
    await graf(env).zayavka('POST', `/users/${encodeURIComponent(env.PODATEL)}/sendMail`, {
      message: { subject: zaglavie, body: { contentType: 'HTML', content: list(zaglavie, redove, buton, sled) }, toRecipients: [{ emailAddress: { address: imeyl } }] },
      saveToSentItems: false,
    });
    return true;
  } catch (g) {
    console.error('Писмото не е изпратено:', g?.message ?? 'неизвестна грешка');
    return false;
  }
}

/** Жетонът е след #: не стига до дневници и не се подава на други сайтове. `z` връща човека в услугата, от която идва. */
export function vrazka(env, osnova, imeyl, { t, z = null, nov, do: kray }) {
  const adres = `${osnova}/vhod/${z ? `?z=${z}` : ''}#t=${t}`;
  const vazhi = `<b>Връзката важи до ${chas(kray)} ч.</b> и работи веднъж. Отворете я в браузъра, от който я поискахте.`;
  return nov
    ? prati(env, imeyl, 'Потвърдете имейла си за БУЛАДМИН', ['Някой, вероятно Вие, прави профил в БУЛАДМИН с този имейл. Натиснете бутона, за да го потвърдите.'], { tekst: 'Създайте профила', adres }, [vazhi, 'Ако не сте Вие, не правете нищо. Без потвърждение профил не се създава.'])
    : prati(env, imeyl, 'Връзка за вход в БУЛАДМИН', ['С бутона влизате в профила си. Там може и да сложите нова парола.'], { tekst: 'Влезте', adres }, [vazhi, 'Не препращайте това писмо: който отвори връзката, може да влезе вместо Вас. Ако не сте я поискали, не правете нищо.']);
}
/** До длъжностното лице по защита на данните. Срокът за отговор е един месец. */
export const iskane = (env, { vid, opisanie, ime, imeyl, profil }) => prati(env, env.DLZD, `Искане за лични данни: ${vid}`, [`${esc(ime || 'Без име')}, <b>${esc(imeyl)}</b>, влезе в профила си в id.buladmin.eu и подаде искане: <b>${esc(vid)}</b>.`, ...(opisanie ? [esc(opisanie).replaceAll('\n', '<br>')] : []), `Номер на профила: ${esc(profil)}`], { tekst: 'Отговорете', adres: `mailto:${imeyl}` }, ['Отговорът се дължи до един месец. Искането се отнася за портала, Cloud и БулВход.']);
/** Отговорът на екипа по искане. Текстът се пише от човек. */
export const iskaneOtgovor = (env, osnova, imeyl, { vid, kak, belezhka, srok }) => prati(env, imeyl, { izpalneno: 'Искането Ви за лични данни е изпълнено', otkazano: 'Отговор на искането Ви за лични данни', udalzheno: 'Искането Ви за лични данни иска повече време' }[kak], [`Искане: <b>${esc(vid)}</b>.`, esc(belezhka).replaceAll('\n', '<br>'), ...(kak === 'udalzheno' ? [`Новият срок е ${new Date(srok).toLocaleDateString('bg-BG', { timeZone: 'Europe/Sofia', dateStyle: 'long' })}`] : [])], { tekst: 'Вижте профила', adres: `${osnova}/profil/#danni` }, ['Ако не сте съгласни, пишете на dpo@buladmin.eu или подайте жалба до Комисията за защита на личните данни.']);
export const novaParola = (env, osnova, imeyl) => prati(env, imeyl, 'Паролата Ви за БУЛАДМИН е сменена', ['Паролата за профила Ви беше сменена. Другите устройства са извадени от него.'], { tekst: 'Вижте профила', adres: `${osnova}/profil/` }, ['Ако не сте Вие, поискайте връзка за вход, сложете нова парола и ни пишете.']);
export const kodat = (env, osnova, imeyl, vklyuchen) => prati(env, imeyl, `Кодът от телефона е ${vklyuchen ? 'включен' : 'изключен'}`, [vklyuchen ? 'При вход в БУЛАДМИН вече се иска и код от приложението на телефона Ви. Пазете резервните кодове.' : 'При вход в БУЛАДМИН вече не се иска код от телефона.'], { tekst: 'Вижте профила', adres: `${osnova}/profil/` }, ['Ако не сте Вие, сменете паролата си и ни пишете.']);
export const mahnatKod = (env, osnova, imeyl) => prati(env, imeyl, 'БУЛАДМИН махна кода от телефона', ['Екипът на БУЛАДМИН махна кода от телефона от профила Ви, след като ни помолихте. Профилът е затворен на всички устройства.', 'Влезте отново и включете кода с новия си телефон.'], { tekst: 'Влезте', adres: `${osnova}/vhod/` }, ['<b>Ако не сте ни молили за това,</b> сменете паролата си и веднага ни пишете.']);

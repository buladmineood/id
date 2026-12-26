// Моят профил: услугите, влизането, устройствата и какво се е случило в профила.
import { cheti, forma, prati } from '../obshto/api.js';
import { $, h } from '../obshto/html.js';
import { qr } from '../obshto/qr.js';

const NACHIN = { parola: 'с парола', vrazka: 'с връзка по имейл', google: 'с Google', microsoft: 'с Microsoft' };
const koga = (ms) => new Date(ms).toLocaleString('bg-BG', { timeZone: 'Europe/Sofia', dateStyle: 'medium', timeStyle: 'short' });
let p, usluga = {}, kodove = null, nov = null, smyana = false, saobshtenie = '';

const STAVA = {
  profil: () => 'Създаден профил', vlizane: (x) => `Влизане${x ? `, ${x}` : ''}`, parola: () => 'Нова парола', kod: (x) => `Код от телефона: ${x}`,
  svarzan: (x) => `Свързан вход с ${x === 'google' ? 'Google' : 'Microsoft'}`, izlizane: (x) => (x ? 'Изход от всички други устройства' : 'Изход от друго устройство'),
  kodMahnat: () => 'БУЛАДМИН махна кода от телефона по Ваша молба', adminTarsi: () => 'Отворихте чужд профил в администрацията', adminKod: () => 'Махнахте кода на друг човек в администрацията',
  novaUsluga: (x) => `Първо влизане в ${usluga[x] ?? x}, с име и имейл`, usluga: (x) => `Влизане в ${usluga[x] ?? x}`,
};
const kodat = () => {
  if (kodove) return h`<h2>Запазете резервните кодове</h2><p class="s">Всеки влиза по веднъж, ако загубите телефона. Показват се само сега.</p><ul class="kodove">${kodove.map((x) => h`<li>${x}</li>`)}</ul><button type="button" class="buton" data-a="zapazih">Запазих ги</button>`;
  if (nov) return h`<h2>Включете кода от телефона</h2><p class="s">Сканирайте с приложение за кодове, например Google Authenticator или Microsoft Authenticator.</p>${qr(nov.adres, 'QR код за приложението за кодове')}<p class="s">Или въведете ключа ръчно:</p><p class="tayna">${nov.tayna}</p><form id="f-kod"><label>Кодът, който показва приложението<input name="kod" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label><p class="greshka" role="alert"></p><button class="buton">Включете</button></form>`;
  if (p.vtori) return h`<h2>Код от телефона</h2><p class="s">Включен. Остават ${p.rezervni} резервни кода.</p><form id="f-spri"><label>Код, за да го изключите<input name="kod" autocomplete="one-time-code" maxlength="10" required></label><p class="greshka" role="alert"></p><button class="buton vtori">Изключете</button></form>`;
  return h`<h2>Код от телефона</h2><p>С него чужд човек не влиза, дори да знае паролата Ви.</p><button type="button" class="buton vtori" data-a="vklyuchi">Включете</button>`;
};
function pokazhi() {
  $('#ekran').innerHTML = h`<h1>${p.ime || 'Моят профил'}</h1><p class="s">${p.imeyl}</p><p role="status">${saobshtenie}</p>
  <div class="uslugi">${p.uslugi.map((u) => h`<section class="karta"><h2>${u.ime}</h2><p>${u.opisanie}</p><p class="s">${u.posledno ? `Последно влизане ${koga(u.posledno)}` : u.vklyuchena ? 'Още не сте влизали с този профил' : u.otdelen ? 'Влиза се отделно, в БулВход' : 'Засега се влиза с отделен профил'}</p><a class="buton ${u.vklyuchena ? '' : 'vtori'}" href="${u.adres}">Отворете</a></section>`)}</div>
  <section class="karta"><h2>Влизане</h2>
    <div class="red"><p><b>Парола</b><br><span class="s">${p.imaParola ? `Сменена на ${koga(p.parolaOt)}` : 'Няма. Влизате с връзка по имейл.'}</span></p><button type="button" class="link" data-a="parola">${p.imaParola ? 'Сменете' : 'Сложете'}</button></div>
    ${smyana && h`<form id="f-parola"><input type="email" autocomplete="username" value="${p.imeyl}" hidden>${p.imaParola && !p.bezStara && h`<label>Сегашна парола<input name="stara" type="password" autocomplete="current-password" required></label>`}<label>Нова парола<input name="parola" type="password" autocomplete="new-password" minlength="10" maxlength="200" required><small>Поне 10 знака. Другите устройства излизат от профила.</small></label><p class="greshka" role="alert"></p><button class="buton">Запазете</button></form>`}
    ${p.svarzani.map((x) => h`<div class="red"><p><b>${x === 'google' ? 'Google' : 'Microsoft'}</b><br><span class="s">Свързан</span></p></div>`)}</section>
  <section class="karta">${kodat()}</section>
  <section class="karta"><h2>Устройства</h2>${p.sesii.map((s) => h`<div class="red"><p><b>${s.ustroystvo}</b><br><span class="s">${NACHIN[s.nachin] ?? ''}, ${s.id === p.tekushta ? 'това устройство' : `последно ${koga(s.posledno)}`}</span></p>${s.id !== p.tekushta && h`<button type="button" class="link" data-a="izlez" data-id="${s.id}">Излезте</button>`}</div>`)}
    ${p.sesii.length > 1 && h`<button type="button" class="buton vtori" data-a="izlezVsichki">Излезте от всички други</button>`}
    <p class="s">Изходът оттук не затваря услуга, която вече е отворена. Тя изтича сама до 12 часа.</p></section>
  <section class="karta"><h2>Какво се е случило в профила</h2><p class="s">Пазим го една година. Виждате последните 30 записа.</p>${p.zhurnal.map((x) => h`<div class="red"><p>${(STAVA[x.kakvo] ?? (() => x.kakvo))(x.podrobno)}</p><span class="s">${koga(x.koga)}</span></div>`)}</section>`;
  const f = (id, pri) => { const x = $(id); if (x) forma(x, pri); };
  f('#f-parola', async (d) => { await prati('novaparola', { stara: d.get('stara'), parola: d.get('parola') }); smyana = false; saobshtenie = 'Паролата е сменена.'; await zaredi(); });
  f('#f-kod', async (d) => { ({ kodove } = await prati('vtoripotvardi', { kod: d.get('kod') })); nov = null; await zaredi(); });
  f('#f-spri', async (d) => { await prati('vtorispri', { kod: d.get('kod') }); saobshtenie = 'Кодът от телефона е изключен.'; await zaredi(); });
}
async function zaredi() {
  try { p = await cheti('profil'); } catch (g) { if (g.status === 401) return location.replace('/vhod/'); throw g; }
  usluga = Object.fromEntries(p.uslugi.map((u) => [u.id, u.vIzrechenie]));
  pokazhi();
}
const DEYSTVIYA = {
  parola: () => { smyana = !smyana; pokazhi(); },
  vklyuchi: async () => { nov = await prati('vtorinachalo'); pokazhi(); },
  zapazih: () => { kodove = null; pokazhi(); },
  izlez: async (b) => { await prati('izlezot', { id: b.dataset.id }); await zaredi(); },
  izlezVsichki: async () => { await prati('izlezot'); await zaredi(); },
};
$('#ekran').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]');
  if (!b) return;
  saobshtenie = '';
  try { await DEYSTVIYA[b.dataset.a](b); } catch (g) { saobshtenie = g.message; pokazhi(); }
});
$('#izlez').addEventListener('click', async () => { await prati('izlez').catch(() => {}); location.assign('/vhod/'); });
cheti('rezhim').then((r) => { $('#proba').hidden = !r.primer; }, () => {});
await zaredi().catch((g) => { $('#ekran').innerHTML = h`<p class="greshka" role="alert">${g.message}</p>`; });

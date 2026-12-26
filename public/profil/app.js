// Моят профил: услугите, личните данни и защитата. Екраните са по docs/ekrani.
import { cheti, forma, prati } from '../obshto/api.js';
import { $, h } from '../obshto/html.js';
import { qr } from '../obshto/qr.js';

const DOSTAVCHITSI = { google: 'Google', microsoft: 'Microsoft' };
const NACHIN = { parola: 'с парола', vrazka: 'с връзка по имейл', google: 'с Google', microsoft: 'с Microsoft' };
const ISKANIYA = { kopie: 'Копие на данните', popravka: 'Поправка', iztrivane: 'Изтриване на данни', drugo: 'Друго право' };
const SOFIA = { timeZone: 'Europe/Sofia' };
const den = (ms) => new Date(ms).toLocaleDateString('sv', SOFIA), chas = (ms) => new Date(ms).toLocaleTimeString('bg-BG', { ...SOFIA, hour: '2-digit', minute: '2-digit' });
/** „днес“, „вчера“ или „12 декември“. */
function denya(ms, month = 'long') {
  if (den(ms) === den(Date.now())) return 'днес';
  if (den(ms) === den(Date.now() - 864e5)) return 'вчера';
  return new Date(ms).toLocaleDateString('bg-BG', { ...SOFIA, day: 'numeric', month, ...(den(ms).slice(0, 4) !== den(Date.now()).slice(0, 4) && { year: 'numeric' }) });
}
const koga = (ms) => (/^\d/.test(denya(ms)) ? denya(ms) : `${denya(ms)}, ${chas(ms)}`);

let p, rezhim = { vlizane: {} }, usluga = {}, kodove = null, nov = null, otvoreno = '', saobshtenie = '';
const IKONA = {
  ekran: h`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16v4"/></svg>`,
  telefon: h`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/></svg>`,
  google: h`<img src="/brand/google-g.png" alt="">`,
  microsoft: h`<svg viewBox="0 0 21 21" aria-hidden="true"><path fill="#F25022" d="M1 1h9v9H1z"/><path fill="#7FBA00" d="M11 1h9v9h-9z"/><path fill="#00A4EF" d="M1 11h9v9H1z"/><path fill="#FFB900" d="M11 11h9v9h-9z"/></svg>`,
};
const STAVA = {
  profil: () => 'Създаден профил', vlizane: () => 'Влизане в профила', parola: () => 'Нова парола', kod: (x) => `Код от телефона: ${x}`,
  svarzan: (x) => `Свързан ${DOSTAVCHITSI[x] ?? x}`, razvarzan: (x) => `Премахнат ${DOSTAVCHITSI[x] ?? x}`, izlizane: (x) => (x ? 'Изход от всички други устройства' : 'Изход от друго устройство'),
  spryan: () => 'БУЛАДМИН спря профила', pusnat: () => 'БУЛАДМИН пусна профила отново', iskaneOtgovor: (x) => ({ izpalneno: 'Искането ви е изпълнено', otkazano: 'Искането ви е отказано', udalzheno: 'Срокът на искането ви е удължен' }[x] ?? 'Отговор по искане'),
  adminIskane: () => 'Отворихте искане в администрацията', adminNovo: () => 'Записахте искане в администрацията', adminIzpalni: () => 'Изпълнихте искане в администрацията', adminOtkazhi: () => 'Отказахте искане в администрацията', adminUdalzhi: () => 'Удължихте срок в администрацията', adminSpri: () => 'Спряхте чужд профил в администрацията', adminPusni: () => 'Пуснахте чужд профил в администрацията', adminEkip: () => 'Променихте екипа на администрацията',
  kodMahnat: () => 'БУЛАДМИН махна кода от телефона по ваша молба', adminTarsi: () => 'Отворихте чужд профил в администрацията', adminKod: () => 'Махнахте кода на друг човек в администрацията',
  novaUsluga: (x) => `Първо влизане в ${usluga[x] ?? x}`, usluga: (x) => `Влизане в ${usluga[x] ?? x}`, iskane: (x) => `Искане: ${(ISKANIYA[x] ?? x).toLowerCase()}`,
};
const PODROBNO = { vlizane: (x) => x, novaUsluga: () => 'Услугата получи името и имейла ви', parola: () => 'Другите устройства излязоха от профила', iskane: () => 'Записано при длъжностното лице по защита на данните' };
const zaUsluga = (u) => (u.vklyuchena ? 'автоматично, с този профил' : u.otdelen ? `отделно, в ${u.ime}` : 'засега с отделен профил');

const EKRANI = {
  uslugi: () => h`<h1>Услугите ви</h1><div class="uslugi">${p.uslugi.map((u) => h`<article class="karta"><div><h2><img src="/brand/${u.id}.svg" alt="${u.ime}" height="32"></h2><p class="s">${u.opisanie}</p></div>
    <dl class="fakti"><div><dt>Влизате</dt><dd>${zaUsluga(u)}</dd></div>${u.vklyuchena && h`<div><dt>Последно влизане</dt><dd>${u.posledno ? koga(u.posledno) : 'още не сте влизали'}</dd></div>`}</dl>
    <a class="buton vtori" href="${u.adres}">Отворете</a></article>`)}</div>`,

  danni: () => h`<div><h1>Лични данни</h1><p>Какво пазим за вас и какво можете да поискате.</p></div>
  <div class="dve-karti ravni">
    <section class="karta"><h2>Ново искане</h2><form id="f-iskane"><div class="izbor" role="radiogroup" aria-label="Какво искате">
      ${[['kopie', 'Копие на данните ми', 'От портала, Cloud и БулВход'], ['popravka', 'Поправка', 'Нещо е грешно или липсва'], ['iztrivane', 'Изтриване', 'Показваме какво остава по закон и защо'], ['drugo', 'Друго право', 'Възражение, ограничаване, оттегляне на съгласие']].map(([v, ime, o], i) => h`<label><input type="radio" name="vid" value="${v}" ${i === 0 && 'checked'}><span><b>${ime}</b>${o}</span></label>`)}</div>
      <label>Подробности<textarea name="opisanie" maxlength="2000"></textarea></label>
      <p class="s">Искането стига до длъжностното лице по защита на данните. То отговаря до един месец, на имейла ви.</p><p class="greshka" role="alert"></p><button class="buton">Изпратете искането</button></form></section>
    <section class="karta"><h2>В този профил</h2><form id="f-ime"><label>Име и фамилия<input name="ime" autocomplete="name" maxlength="120" value="${p.ime}" required></label><p class="greshka" role="alert"></p><button class="buton vtori">Запазете името</button></form>
      <dl class="fakti"><div><dt>Имейл</dt><dd>${p.imeyl}, потвърден</dd></div><div><dt>Създаден</dt><dd>${koga(p.sazdaden)}</dd></div></dl>
      <button type="button" class="link" data-a="svali">Свалете данните от този профил</button>
      ${p.iskaniya.length > 0 && h`<h2>Исканията ви</h2><ul class="redove">${p.iskaniya.map((x) => h`<li><span><b>${ISKANIYA[x.vid] ?? x.vid}</b><span class="s">Подадено ${koga(x.koga)}, ${{ izpalneno: 'изпълнено', otkazano: 'отказано' }[x.sastoyanie] ? `${{ izpalneno: 'изпълнено', otkazano: 'отказано' }[x.sastoyanie]} ${koga(x.kray)}` : `отговор до ${denya(x.srok)}`}</span></span></li>`)}</ul>`}</section>
  </div>
  <section><h2>Какво пази всяка услуга</h2><div class="kakvo"><div><h3>Портал</h3><p class="s">Име, контакти, заявки и документи.</p><p class="s">За да изпълним заявката ви.</p></div><div><h3>Cloud</h3><p class="s">Име, имейл и данните, които въвеждате за фирмата си.</p><p class="s">За договора и по счетоводния закон.</p></div><div><h3>БулВход</h3><p class="s">Име, обект във входа и плащания.</p><p class="s">По възлагане от етажната собственост. Пазят се в БулВход.</p></div></div></section>`,

  zashtita: () => h`<h1>Защита</h1><div class="dve-karti">
    <section class="karta"><h2>Устройства</h2><ul class="redove">${p.sesii.map((s) => h`<li>${/iPhone|Android/.test(s.ustroystvo) ? IKONA.telefon : IKONA.ekran}<span><b>${s.ustroystvo}</b><span class="s">${s.id === p.tekushta ? 'Това устройство' : `Последно ${koga(s.posledno)}`}, ${NACHIN[s.nachin] ?? ''}</span></span>${s.id !== p.tekushta && h`<button type="button" class="link" data-a="izlez" data-id="${s.id}" aria-label="Излезте от ${s.ustroystvo}">Излезте</button>`}</li>`)}</ul>
      ${p.sesii.length > 1 && h`<div><button type="button" class="buton vtori" data-a="izlezVsichki">Излезте от всички други</button></div>`}
      <p class="s">Вече отворените портал и Cloud се затварят сами до 12 часа. От БулВход се излиза в самия БулВход.</p></section>
    <section class="karta"><h2>Как влизате</h2><ul class="redove">
      <li><span><b>Парола</b><span class="s">${p.imaParola ? `Сменена ${/^\d/.test(denya(p.parolaOt)) ? 'на ' : ''}${denya(p.parolaOt)}` : 'Няма. Влизате с връзка по имейл.'}</span></span><button type="button" class="link" data-a="otvori" data-koe="parola" aria-expanded="${otvoreno === 'parola'}">${p.imaParola ? 'Сменете' : 'Сложете'}</button></li>
      ${otvoreno === 'parola' && h`<li class="shiroko"><form id="f-parola"><input type="email" autocomplete="username" value="${p.imeyl}" hidden>${p.imaParola && !p.bezStara && h`<label>Сегашна парола<input name="stara" type="password" autocomplete="current-password" required></label>`}<label>Нова парола<input name="parola" type="password" autocomplete="new-password" minlength="10" maxlength="200" required><small>Поне 10 знака. Другите устройства излизат от профила.</small></label><p class="greshka" role="alert"></p><button class="buton">Запазете</button></form></li>`}
      <li><span><b>Код от телефона</b><span class="s">${p.vtori ? `Включен, ${p.rezervni} резервни кода` : 'Изключен. С него чужд човек не влиза, дори да знае паролата ви.'}</span></span>${!kodove && !nov && h`<button type="button" class="link" data-a="${p.vtori ? 'otvori' : 'vklyuchi'}" data-koe="kod">${p.vtori ? 'Изключете' : 'Включете'}</button>`}</li>
      ${kodat()}
      ${Object.entries(DOSTAVCHITSI).filter(([d]) => rezhim.vlizane[d] || p.svarzani.includes(d)).map(([d, ime]) => { const ima = p.svarzani.includes(d); return h`<li>${IKONA[d]}<span><b>${ime}</b><span class="s">${ima ? 'Свързан' : 'Не е свързан'}</span></span><button type="button" class="link" data-a="${ima ? 'razvarzhi' : 'svarzhi'}" data-d="${d}" aria-label="${ime}: ${ima ? 'Премахнете' : 'Свържете'}">${ima ? 'Премахнете' : 'Свържете'}</button></li>`; })}</ul></section></div>
  <section class="karta"><h2>Последно в профила</h2><ul class="redove dnevnik">${p.zhurnal.map((x) => h`<li><time>${denya(x.koga, 'short')}</time><span><b>${(STAVA[x.kakvo] ?? (() => x.kakvo))(x.podrobno)}</b><span class="s">${[PODROBNO[x.kakvo]?.(x.podrobno), chas(x.koga)].filter(Boolean).join(', ')}</span></span></li>`)}</ul><p class="s">Пазим го една година. Виждате последните 30 записа.</p></section>`,
};
function kodat() {
  if (kodove) return h`<li class="shiroko"><b>Запазете резервните кодове</b><p class="s">Всеки влиза по веднъж, ако загубите телефона. Показват се само сега.</p><ul class="kodove">${kodove.map((x) => h`<li>${x}</li>`)}</ul><button type="button" class="buton" data-a="zapazih">Запазих ги</button></li>`;
  if (nov) return h`<li class="shiroko"><p class="s">Сканирайте с приложение за кодове, например Google Authenticator или Microsoft Authenticator.</p>${qr(nov.adres, 'QR код за приложението за кодове')}<p class="s">На този телефон ли е приложението? <a href="${nov.adres}">Отворете го оттук</a> или въведете ключа ръчно:</p><p class="tayna">${nov.tayna}</p><form id="f-kod"><label>Кодът, който показва приложението<input name="kod" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label><p class="greshka" role="alert"></p><button class="buton">Включете</button></form></li>`;
  return p.vtori && otvoreno === 'kod' && h`<li class="shiroko"><form id="f-spri"><label>Код, за да го изключите<input name="kod" autocomplete="one-time-code" maxlength="10" required></label><p class="greshka" role="alert"></p><button class="buton vtori">Изключете</button></form></li>`;
}

const koyEkran = () => { const x = location.hash.slice(1); return Object.hasOwn(EKRANI, x) ? x : 'uslugi'; };
function pokazhi() {
  const e = koyEkran();
  for (const a of document.querySelectorAll('nav a')) { if (a.hash === `#${e}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  $('#koy').textContent = p.ime || p.imeyl;
  $('#ekran').innerHTML = h`${saobshtenie && h`<p class="saobshtenie" role="status">${saobshtenie}</p>`}${EKRANI[e]()}`;
  const f = (id, pri) => { const x = $(id); if (x) forma(x, pri); };
  f('#f-ime', async (d) => { await prati('ime', { ime: d.get('ime') }); saobshtenie = 'Името е запазено.'; await zaredi(); });
  f('#f-iskane', async (d) => { await prati('iskane', { vid: d.get('vid'), opisanie: d.get('opisanie') }); saobshtenie = 'Искането е изпратено. Отговорът идва на имейла ви до един месец.'; await zaredi(); scrollTo(0, 0); });
  f('#f-parola', async (d) => { await prati('novaparola', { stara: d.get('stara'), parola: d.get('parola') }); otvoreno = ''; saobshtenie = 'Паролата е сменена.'; await zaredi(); });
  f('#f-kod', async (d) => { ({ kodove } = await prati('vtoripotvardi', { kod: d.get('kod') })); nov = null; await zaredi(); });
  f('#f-spri', async (d) => { await prati('vtorispri', { kod: d.get('kod') }); otvoreno = ''; saobshtenie = 'Кодът от телефона е изключен.'; await zaredi(); });
}
async function zaredi() {
  try { p = await cheti('profil'); } catch (g) { if (g.status === 401) return location.replace('/vhod/'); throw g; }
  usluga = Object.fromEntries(p.uslugi.map((u) => [u.id, u.vIzrechenie]));
  pokazhi();
}
const DEYSTVIYA = {
  otvori: (b) => { otvoreno = otvoreno === b.dataset.koe ? '' : b.dataset.koe; pokazhi(); $('li.shiroko input:not([hidden])')?.focus(); },
  vklyuchi: async () => { nov = await prati('vtorinachalo'); pokazhi(); },
  zapazih: () => { kodove = null; pokazhi(); },
  izlez: async (b) => { await prati('izlezot', { id: b.dataset.id }); await zaredi(); },
  izlezVsichki: async () => { await prati('izlezot'); await zaredi(); },
  svarzhi: async (b) => { location.assign((await prati('svarzhi', { dostavchik: b.dataset.d })).kam); },
  razvarzhi: async (b) => { await prati('razvarzhi', { dostavchik: b.dataset.d }); saobshtenie = `${DOSTAVCHITSI[b.dataset.d]} вече не отваря този профил.`; await zaredi(); },
  svali: () => {
    const { tekushta, bezStara, ...danni } = p, a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(danni, null, 2)], { type: 'application/json' }));
    a.download = 'buladmin-profil.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
};
$('#ekran').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-a]');
  if (!b) return;
  saobshtenie = '';
  try { await DEYSTVIYA[b.dataset.a](b); } catch (g) { saobshtenie = g.message; pokazhi(); }
});
addEventListener('hashchange', () => { if (!p) return; saobshtenie = ''; otvoreno = ''; pokazhi(); scrollTo(0, 0); });
$('#izlez').addEventListener('click', async () => { await prati('izlez').catch(() => {}); location.assign('/vhod/'); });

const svarzan = new URLSearchParams(location.search).get('svarzan');
if (svarzan) {
  saobshtenie = { da: 'Акаунтът е свързан. Вече влизате и с него.', zaet: 'Този акаунт вече е свързан с друг профил в БУЛАДМИН.' }[svarzan] ?? 'Акаунтът не е свързан. Опитайте пак.';
  history.replaceState(null, '', location.pathname + location.hash);
}
rezhim = await cheti('rezhim').catch(() => rezhim);
$('#proba').hidden = !rezhim.primer;
await zaredi().catch((g) => { $('#ekran').innerHTML = h`<h1>Моят профил</h1><p class="greshka" role="alert">${g.message}</p>`; });

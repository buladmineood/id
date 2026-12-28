// Администрацията: табло, искания, хора, журнал, услуги и екип. Екраните са по docs/ekrani/Adm*.png.
// Какво вижда всеки решава сървърът (src/admin.js); тук само се крият връзките, които няма да отговорят.
import { cheti, forma, prati } from '../obshto/api.js';
import { $, h } from '../obshto/html.js';

const SOFIA = { timeZone: 'Europe/Sofia' }, DEN = 864e5;
const den = (ms) => new Date(ms).toLocaleDateString('sv', SOFIA), chas = (ms) => new Date(ms).toLocaleTimeString('bg-BG', { ...SOFIA, hour: '2-digit', minute: '2-digit' });
/** „днес“, „вчера“, „утре“ или „12 декември“. */
function denya(ms) {
  for (const [d, ime] of [[0, 'днес'], [-1, 'вчера'], [1, 'утре']]) if (den(ms) === den(Date.now() + d * DEN)) return ime;
  return new Date(ms).toLocaleDateString('bg-BG', { ...SOFIA, day: 'numeric', month: 'long', ...(den(ms).slice(0, 4) !== den(Date.now()).slice(0, 4) && { year: 'numeric' }) });
}
const koga = (ms) => (ms ? `${denya(ms)}, ${chas(ms)}` : 'още не');
const broi = (n, edno, mnogo) => `${n} ${n === 1 ? edno : mnogo}`;
const USLUGI = { portal: 'Портал', cloud: 'Cloud', booking: 'Booking', call: 'Обща поща', support: 'Support', bulvhod: 'БулВход' };
const ROLI = { dlazhnostno: 'Длъжностно лице', poddrazhka: 'Поддръжка', upravitel: 'Управител' };
const NACHIN = { google: 'Google', microsoft: 'Microsoft' };
const STAVA = {
  adminTarsi: 'Отворен профил', adminIskane: 'Отворено искане', adminObrabotvane: 'Прегледано как са обработвани данните', adminNovo: 'Записано искане', adminIzpalni: 'Изпълнено искане', adminOtkazhi: 'Отказано искане', adminUdalzhi: 'Удължен срок',
  adminKod: 'Махнат код от телефона', adminSpri: 'Спрян профил', adminPusni: 'Пуснат профил', adminEkip: 'Променен екип',
};
const NA_CHOVEKA = {
  profil: () => 'Създаден профил', vlizane: () => 'Влизане в профила', parola: () => 'Нова парола', kod: (x) => `Код от телефона: ${x}`, kodMahnat: () => 'Махнат код от телефона',
  svarzan: (x) => `Свързан ${NACHIN[x] ?? x}`, razvarzan: (x) => `Премахнат ${NACHIN[x] ?? x}`, izlizane: () => 'Изход от друго устройство', spryan: () => 'Спрян профил', pusnat: () => 'Пуснат профил',
  novaUsluga: (x) => `Първо влизане в ${USLUGI[x] ?? x}`, usluga: (x) => `Влизане в ${USLUGI[x] ?? x}`, iskane: (x) => `Подадено искане: ${(a.vidove[x] ?? x).toLowerCase()}`, iskaneOtgovor: () => 'Отговор по искане',
};
const STAPKI = {
  microsoft: h`<h1>Влезте с Microsoft</h1><p>Администрацията се отваря само със служебния ви профил в Microsoft.</p><a class="buton" href="/api/oauth/microsoft/nachalo">Влезте с Microsoft</a>`,
  vklyuchi: h`<h1>Включете код от телефона</h1><p>За администрацията кодът е задължителен. Включете го от профила си и се върнете тук.</p><a class="buton" href="/profil/#zashtita">Към „Защита“</a>`,
  kod: h`<h1>Въведете кода от телефона</h1><p>За администрацията се иска код, дори устройството да е запомнено.</p><form id="f-kod"><label>Код от телефона или резервен код<input name="kod" autocomplete="one-time-code" maxlength="10" required></label><p class="greshka" role="alert"></p><button class="buton">Продължете</button></form>`,
};
const MENYU = [['tablo', 'Табло', null], ['iskaniya', 'Искания', 'iskaniya'], ['hora', 'Хора', 'hora'], ['zhurnal', 'Журнал', 'zhurnal'], ['uslugi', 'Услуги', null], ['ekip', 'Екип', 'ekip']];

let a, saobshtenie = '', redove = [], broyach = 0, obrabotvane = null, pokazani = 0;
const PARVI = 50;
const moga = (pravo) => a.prava.includes(pravo);
const nomer = (n) => `Искане ${n}`;
const chovekat = (x) => x.ime || x.imeyl || 'Изтрит профил';
const srok = (x) => {
  if (x.sastoyanie !== 'novo') return h`<span class="s">приключено</span>`;
  const dni = Math.round((Date.parse(den(x.srok)) - Date.parse(den(Date.now()))) / DEN);
  return h`<b class="${dni <= 0 ? 'zle' : dni <= 7 ? 'vnimanie' : ''}">${dni < 0 ? `просрочено от ${denya(x.srok)}` : `до ${denya(x.srok)}`}</b>`;
};
const sastoyanie = (x) => ({ novo: h`<b>${x.udalzheno ? 'Удължено' : 'Ново'}</b>`, izpalneno: h`<b class="ok">Изпълнено ${denya(x.kray)}</b>`, otkazano: h`<b>Отказано ${denya(x.kray)}</b>` })[x.sastoyanie];
const tablitsa = (kol, r, prazno) => (r.length ? h`<div class="ramka"><table><thead><tr>${kol.map((k) => h`<th scope="col">${k}</th>`)}</tr></thead><tbody>${r.map((x) => h`<tr>${x.map((y, i) => h`<td data-k="${kol[i]}">${y}</td>`)}</tr>`)}</tbody></table></div>` : h`<p class="karta prazno">${prazno}</p>`);
const fakt = (k, v) => h`<div class="red"><span class="s">${k}</span><b>${v}</b></div>`;
const hod = (r) => h`<ul class="hod">${r.map((x) => h`<li><time>${denya(x.koga)}<br>${chas(x.koga)}</time><span><b>${x.kakvo}</b>${x.oshte && h`<span class="s">${x.oshte}</span>`}</span></li>`)}</ul>`;
const redZhurnal = (x) => ({ koga: x.koga, kakvo: STAVA[x.kakvo] ?? x.kakvo, oshte: [x.koy, x.chiy && `за ${x.chiy}`].filter(Boolean).join(', ') });
const chovekRed = (x) => [h`<a href="#hora/${x.id}"><b>${x.ime || 'Без име'}</b></a><span class="s">${x.imeyl}</span>`, denya(x.sazdaden), x.posledno ? koga(x.posledno) : 'не е влязъл в момента', x.spryan ? h`<b class="zle">спрян</b>` : x.kod ? h`<b class="ok">с код</b>` : 'без код'];
const HORA_KOLONI = ['Човек', 'Профил от', 'Последно в профила', 'Защита'];
const iskaneRed = (x) => [h`<a href="#iskaniya/${x.n}"><b>${nomer(x.n)}</b></a><span class="s">${chovekat(x)}</span>`, a.vidove[x.vid] ?? x.vid, sastoyanie(x), srok(x)];

const EKRANI = {
  async tablo() {
    const t = await cheti('admin/tablo'), i = t.iskaniya, zakasneli = i?.filter((x) => den(x.srok) <= den(Date.now())).length;
    return h`<div><h1>${!i ? 'Табло' : zakasneli ? broi(zakasneli, 'искане чака отговор днес', 'искания чакат отговор днес') : i.length ? 'Всичко е в срок' : 'Няма отворени искания'}</h1>${i && h`<p>${a.otvoreni ? `Отворени: ${broi(a.otvoreni, 'искане', 'искания')}.` : 'Новите искания за лични данни излизат тук.'}</p>`}</div>
    ${i?.length > 0 && h`<section class="karta"><h2>Чака ви</h2>${i.map((x) => h`<div class="red chaka"><p><b>${a.vidove[x.vid]}, ${chovekat(x)}</b><br><span class="s">Подадено ${denya(x.ot)}</span></p>${srok(x)}<a class="buton vtori" href="#iskaniya/${x.n}">Отворете</a></div>`)}</section>`}
    <div class="dve-karti ravni"><section class="karta"><h2>Профилите</h2>${fakt('Всички', t.hora)}${fakt('Нови за 7 дни', t.novi)}${fakt('С код от телефона', t.sKod)}${moga('hora') && h`<a href="#hora">Вижте хората</a>`}</section>
      <section class="karta"><h2>Услугите</h2>${['portal', 'cloud', 'booking', 'call', 'support'].map((u) => fakt(USLUGI[u], broi(t.uslugi.find((x) => x.usluga === u)?.hora ?? 0, 'човек', 'души')))}${fakt('БулВход', 'с отделен вход')}<a href="#uslugi">Повече</a></section></div>
    ${t.zhurnal && h`<section class="karta"><h2>Последно от екипа</h2>${t.zhurnal.length ? hod(t.zhurnal.map(redZhurnal)) : h`<p class="s">Още няма.</p>`}<a href="#zhurnal">Целият журнал</a></section>`}`;
  },
  async iskaniya(n) {
    if (n) return iskaneto(await prati('admin/iskane', { n }));
    redove = (await cheti('admin/iskaniya')).iskaniya;
    return h`<div class="glava"><div><h1>Искания за лични данни</h1><p>Срокът е един месец от подаването. При сложно искане може да се удължи с още два.</p></div><a class="buton vtori" href="#novo">Ново искане от писмо</a></div>
    <div class="filtri"><label>Търсете по номер, име или имейл<input type="search" id="filtar" autocomplete="off"></label><label>Състояние<select id="koi"><option value="">Всички</option><option value="novo">Отворени</option><option value="kray">Приключени</option></select></label></div><div id="spisak">${spisakIskaniya()}</div>`;
  },
  async novo() {
    return h`<a href="#iskaniya">Всички искания</a><h1>Ново искане</h1><section class="karta tyasna"><form id="f-novo"><label>Имейл на човека<small>Трябва да има профил в id.</small><input name="imeyl" type="email" autocomplete="off" required></label>
      <label>Какво иска<select name="vid">${Object.entries(a.vidove).map(([v, ime]) => h`<option value="${v}">${ime}</option>`)}</select></label>
      <label>Подробности<small>Как дойде искането и как проверихте човека. Без ЕГН.</small><textarea name="opisanie" minlength="10" maxlength="2000" required></textarea></label><p class="greshka" role="alert"></p><button class="buton">Запишете искането</button></form></section>`;
  },
  async hora(id) {
    if (id) return kartaChovek(await prati('admin/chovek', { profil: id }));
    const { hora, obshto } = await prati('admin/tarsi', { tekst: '' });
    return h`<div><h1>Хора</h1><p>${broi(obshto, 'профил', 'профила')} в id. Всяко отваряне на чужд профил остава в журнала.</p></div>
    <form class="tarsene" id="f-tarsi"><label>Намерете човек по имейл, име или номер<input name="tekst" type="search" autocomplete="off"></label><button class="buton">Намерете</button><p class="greshka" role="alert"></p></form>
    <div id="spisak" aria-live="polite"><h2>Последно регистрирани</h2>${tablitsa(HORA_KOLONI, hora.map(chovekRed), 'Още няма профили.')}</div>`;
  },
  async zhurnal() {
    redove = (await cheti('admin/zhurnal')).zhurnal;
    return h`<div class="glava"><div><h1>Журнал</h1><p>Кой от екипа е отварял или променял чужди данни и защо. Записите не се редактират и се пазят една година.</p></div><button type="button" class="buton vtori" id="svali">Свалете извадка</button></div>
    <div class="filtri"><label>Търсете човек, служител или причина<input type="search" id="filtar" autocomplete="off"></label></div><div id="spisak">${spisakZhurnal()}</div>`;
  },
  async uslugi() {
    const { uslugi } = await cheti('admin/uslugi'), na = (u) => uslugi.find((x) => x.usluga === u);
    return h`<div><h1>Услуги и връзки</h1><p>Кои услуги влизат през id и колко хора ги ползват.</p></div>${tablitsa(['Услуга', 'Влизане', 'Свързани хора', 'Влизали за 30 дни', 'Последно влизане'], [
      ...['portal', 'cloud', 'booking', 'call', 'support'].map((u) => [h`<b>${USLUGI[u]}</b>`, u === 'cloud' ? 'от id или с КЕП' : 'само от id', na(u)?.hora ?? 0, na(u)?.aktivni ?? 0, koga(na(u)?.posledno)]), [h`<b>БулВход</b>`, 'отделно, в БулВход', '', '', '']])}`;
  },
  async ekip() {
    const { ekip } = await cheti('admin/ekip');
    const DEYSTVIYA = [['Вижда и изпълнява искания', 'iskaniya'], ['Отваря чужд профил', 'hora'], ['Вижда целия журнал', 'zhurnal'], ['Маха код и спира профил', 'spirane'], ['Отказва искане', 'otkaz'], ['Добавя хора и сменя роли', 'ekip']];
    const PRAVA = { dlazhnostno: ['iskaniya', 'hora', 'zhurnal'], poddrazhka: ['hora', 'spirane'], upravitel: DEYSTVIYA.map((x) => x[1]) };
    return h`<div><h1>Екип</h1><p>Всеки влиза със служебния си Microsoft и с код от телефона. Ролята в id не дава права в портала, Cloud или БулВход.</p></div>
    ${tablitsa(['Човек', 'Роля', 'Последно в профила', 'Действие'], ekip.map((x) => [h`<b>${x.ime || 'Още не е влизал'}</b><span class="s">${x.imeyl}</span>`, ROLI[x.rolya], x.posledno ? koga(x.posledno) : 'не е влязъл в момента', x.postoyanen ? h`<span class="s">постоянен</span>` : h`<button type="button" class="link" data-mahni="${x.imeyl}">Махнете достъпа</button>`]), '')}
    <section class="karta tyasna"><h2>Добавете човек или сменете роля</h2><form id="f-ekip"><label>Служебен имейл в Microsoft<input name="imeyl" type="email" autocomplete="off" required></label><label>Роля<select name="rolya">${Object.entries(ROLI).map(([r, ime]) => h`<option value="${r}">${ime}</option>`)}</select></label><p class="greshka" role="alert"></p><button class="buton">Запазете</button></form><p class="s">Писмо не се праща. Кажете на човека да влезе в id.buladmin.eu с Microsoft, да включи код от телефона и да отвори id.buladmin.eu/admin/.</p></section>
    <h2>Кой какво може</h2>${tablitsa(['Действие', ...Object.values(ROLI)], DEYSTVIYA.map(([ime, p]) => [h`<b>${ime}</b>`, ...Object.keys(ROLI).map((r) => (PRAVA[r].includes(p) ? h`<b class="ok">да</b>` : h`<span class="s">не</span>`))]), '')}`;
  },
};

const tarsi = (poleta) => { const t = ($('#filtar')?.value ?? '').trim().toLowerCase(); return !t || poleta.some((x) => String(x ?? '').toLowerCase().includes(t)); };
const filtrirani = {
  iskaniya: () => redove.filter((x) => { const k = $('#koi')?.value; return (!k || (k === 'novo') === (x.sastoyanie === 'novo')) && tarsi([x.n, x.ime, x.imeyl]); }),
  zhurnal: () => redove.filter((x) => tarsi([x.koy, x.chiy, x.prichina, STAVA[x.kakvo]])),
};
const spisakIskaniya = () => tablitsa(['Искане', 'Право', 'Състояние', 'Срок'], filtrirani.iskaniya().map(iskaneRed), 'Няма такива искания.');
const spisakZhurnal = () => tablitsa(['Кога', 'Кой', 'Чии данни', 'Действие', 'Причина'], filtrirani.zhurnal().map((x) => [h`<b>${koga(x.koga)}</b>`, x.koy, x.profil && moga('hora') ? h`<a href="#hora/${x.profil}">${x.chiy}</a>` : x.chiy, STAVA[x.kakvo] ?? x.kakvo, x.prichina]), 'Още няма записи.');

function iskaneto(i) {
  const otvoreno = i.sastoyanie === 'novo', usl = i.uslugi.map((x) => USLUGI[x.usluga] ?? x.usluga);
  return h`<a href="#iskaniya">Всички искания</a><div><h1>${a.vidove[i.vid]}, ${chovekat(i)}</h1><p>${nomer(i.n)}, подадено ${koga(i.ot)}. ${otvoreno ? h`Отговор ${srok(i)}` : sastoyanie(i)}</p></div>
  <div class="dve-karti"><div class="kolona"><section class="karta"><h2>Какво иска</h2><p class="tekst">${i.opisanie || 'Не е написал подробности.'}</p>${i.belezhka && h`<h2>${otvoreno ? 'Защо е удължено' : 'Нашият отговор'}</h2><p class="tekst">${i.belezhka}</p>`}</section>
    ${otvoreno && h`<section class="karta"><h2>Отговорете</h2><p class="s">По-долу е какво пазят услугите за човека и кой го е отварял. Тук пишете отговора, а човекът го получава по имейл.</p><form id="f-reshi"><label>Отговор до човека<textarea name="belezhka" minlength="10" maxlength="2000" required></textarea></label><p class="greshka" role="alert"></p>
      <div class="butoni"><button class="buton" value="izpalni">Отбележете като изпълнено</button>${!i.udalzheno && h`<button class="buton vtori" value="udalzhi">Удължете срока с два месеца</button>`}${moga('otkaz') && h`<button class="buton vtori" value="otkazhi">Откажете с този мотив</button>`}</div></form>${!moga('otkaz') && h`<p class="s">Искане се отказва само от управителя.</p>`}</section>`}</div>
  <div class="kolona"><section class="karta"><h2>Чии са данните</h2>${fakt('Имейл', i.imeyl)}${fakt('Профил от', denya(i.sazdaden))}${fakt('Влиза с', [...i.svarzani.map((x) => NACHIN[x]), i.vtori && 'код от телефона'].filter(Boolean).join(', ') || 'имейл')}${fakt('Ползва', usl.join(', ') || 'само id')}<a href="#hora/${i.profil}">Отворете профила</a></section>
    <section class="karta"><h2>Ход на искането</h2>${hod([...i.hod.map((x) => ({ koga: x.koga, kakvo: STAVA[x.kakvo], oshte: x.koy })), { koga: i.ot, kakvo: 'Получено искане' }])}</section></div></div>
  <div class="kolona" id="obrabotvane" aria-live="polite"></div>`;
}
// ---- как са обработвани данните: id и трите услуги
const VSICHKI = { id: 'Общ профил', ...USLUGI };
/** Записът може да е само с ден, както в журнала на входа. */
const kogaZapis = (x) => (/^\d{4}-\d\d-\d\d$/.test(x) ? denya(Date.parse(`${x}T12:00:00Z`)) : koga(Date.parse(x)));
/** Записите на id идват с код, а на услугите с готов текст. */
const kakvoZapis = (z) => (Array.isArray(z.kakvo) ? (STAVA[z.kakvo[0]] ? [STAVA[z.kakvo[0]], z.kakvo[1]].filter(Boolean).join(': ') : (NA_CHOVEKA[z.kakvo[0]] ?? (() => z.kakvo[0]))(z.kakvo[1])) : z.kakvo);
const stoynost = (x) => (/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(x) ? koga(Date.parse(x)) : x);
const danniId = (d) => [{ ime: 'Общ профил', redove: [['Име', d.ime], ['Имейл', d.imeyl], ['Профил от', denya(d.sazdaden)], ['Влиза с', [...d.svarzani.map((x) => NACHIN[x] ?? x), d.parola && 'парола', d.kod && 'код от телефона'].filter(Boolean).join(', ') || 'връзка по имейл'], ['Отворени устройства', d.ustroystva.join(', ')], ['Свързани услуги', d.uslugi.map((x) => USLUGI[x.usluga] ?? x.usluga).join(', ')], ['Искания', String(d.iskaniya)]].filter(([, v]) => v) }];
const PRAVILA_ID = { zashto: 'За вход в профила и услугите (чл. 6, пар. 1, б. „б“) и за защитата му (б. „е“).', koy: 'Услугите, в които човекът влиза. Съхранява се в Microsoft 365 и Cloudflare.', srok: 'Профилът, докато се ползва. Записите за влизания и промени, една година.' };
const filtriraniZapisi = () => { const u = $('#o-usluga')?.value ?? '', samo = $('#o-ekip')?.checked, t = ($('#o-filtar')?.value ?? '').trim().toLowerCase(); return obrabotvane.zapisi.filter((z) => (!u || z.usluga === u) && (!samo || z.ekip) && (!t || [z.koy, z.kade, kakvoZapis(z)].some((x) => String(x ?? '').toLowerCase().includes(t)))); };
function spisakZapisi() {
  const r = filtriraniZapisi();
  return h`<p class="s">${broi(r.length, 'запис', 'записа')}</p>${tablitsa(['Кога', 'Къде', 'Кой', 'Какво'], r.slice(0, pokazani).map((z) => [h`<b>${kogaZapis(z.koga)}</b>`, h`${VSICHKI[z.usluga]}${z.kade && z.kade !== VSICHKI[z.usluga] && h`<span class="s">${z.kade}</span>`}`, h`${z.koy}${z.ekip && h`<span class="znak-ekip">служител</span>`}`, kakvoZapis(z)]), 'Няма такива записи.')}${r.length > pokazani && h`<button type="button" class="buton vtori" id="oshte">Покажете още</button>`}`;
}
function obrabotvaneto() {
  const { uslugi } = obrabotvane, bez = uslugi.filter((u) => u.greshka || u.nepalno?.length);
  const red = (u) => {
    const p = u.pravila ?? PRAVILA_ID, danni = u.usluga === 'id' ? danniId(u.danni) : u.danni ?? [];
    if (u.greshka) return h`<div class="red"><p><b>${VSICHKI[u.usluga]}</b><br><span class="zle">${u.greshka}</span></p></div>`;
    return h`<details><summary><span>${VSICHKI[u.usluga]}</span><span class="s">${u.nameren ? `${broi(u.broy, 'запис', 'записа')}, от служители ${u.otEkipa}` : 'няма данни за този човек'}</span></summary><div class="vatre">
      ${u.nepalno?.length > 0 && h`<p class="zle">Не отговориха: ${u.nepalno.join(', ')}. Справката е непълна.</p>`}
      ${danni.map((d) => h`<h3>${d.ime}</h3><div>${d.redove.map(([k, v]) => fakt(k, stoynost(v)))}</div>`)}
      <h3>Защо и докога</h3><div>${fakt('Цел', p.zashto)}${fakt('Кой ги вижда', p.koy)}${fakt('Срок', p.srok)}</div>
      ${u.belezhki?.map((b) => h`<p class="s">${b}</p>`)}</div></details>`;
  };
  return h`<h2>Как са обработвани данните</h2>${bez.length > 0 && h`<p class="zle" role="alert">Справката е непълна: ${bez.map((u) => VSICHKI[u.usluga]).join(', ')}. <button type="button" class="link" id="o-pak">Опитайте пак</button></p>`}
  <section class="karta uslugite">${uslugi.map(red)}</section>
  <div class="glava"><h2>Кой какво е правил</h2><button type="button" class="buton vtori" id="o-svali">Свалете записите</button></div>
  <div class="filtri"><label>Търсете служител, място или действие<input type="search" id="o-filtar" autocomplete="off"></label><label>Къде<select id="o-usluga"><option value="">Навсякъде</option>${uslugi.map((u) => h`<option value="${u.usluga}">${VSICHKI[u.usluga]}</option>`)}</select></label><label class="otmetka"><input type="checkbox" id="o-ekip"><span>Само от служители</span></label></div>
  <div id="o-spisak">${spisakZapisi()}</div>`;
}
async function zarediObrabotvane(n) {
  const kade = $('#obrabotvane'), chaka = h`<h2>Как са обработвани данните</h2><p class="s">Питаме портала, Cloud и БулВход. Отнема до половин минута.</p>`;
  if (!kade) return;
  kade.innerHTML = chaka;
  try { obrabotvane = await prati('admin/obrabotvane', { n }); } catch (g) { if (kade.isConnected) kade.innerHTML = h`<h2>Как са обработвани данните</h2><p class="greshka" role="alert">${g.message}</p>`; return; }
  if (!kade.isConnected) return; // междувременно е отворен друг екран
  pokazani = PARVI;
  kade.innerHTML = obrabotvaneto();
  const obnovi = () => { $('#o-spisak').innerHTML = spisakZapisi(); $('#oshte')?.addEventListener('click', () => { pokazani += 200; obnovi(); }); }, otnachalo = () => { pokazani = PARVI; obnovi(); };
  obnovi();
  $('#o-filtar').addEventListener('input', otnachalo); $('#o-usluga').addEventListener('change', otnachalo); $('#o-ekip').addEventListener('change', otnachalo);
  $('#o-pak')?.addEventListener('click', () => zarediObrabotvane(n));
  $('#o-svali').addEventListener('click', () => svaliCsv(`buladmin-iskane-${n}-${den(Date.now())}.csv`, [['Кога', 'Услуга', 'Къде', 'Кой', 'Служител', 'Какво'], ...filtriraniZapisi().map((z) => [z.koga.length > 10 ? new Date(z.koga).toLocaleString('bg-BG', SOFIA) : z.koga, VSICHKI[z.usluga], z.kade, z.koy, z.ekip ? 'да' : 'не', kakvoZapis(z)])]));
}
function svaliCsv(ime, redove) {
  // Апострофът спира Excel да изпълни текст, който започва като формула.
  const kletka = (x) => `"${String(x ?? '').replace(/^[=+\-@\t]/, "'$&").replaceAll('"', '""')}"`, l = document.createElement('a');
  l.href = URL.createObjectURL(new Blob([`\uFEFF${redove.map((r) => r.map(kletka).join(';')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' })); l.download = ime; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 1000);
}
function kartaChovek(c) {
  const chuzhd = c.id !== a.az;
  return h`<a href="#hora">Всички хора</a><div><h1>${c.ime || 'Без име'}</h1><p>${c.imeyl}, профил от ${denya(c.sazdaden)}${c.spryan && h`. <b class="zle">Спрян ${denya(c.spryan)}</b>`}</p></div>
  <div class="dve-karti"><div class="kolona"><section class="karta"><h2>Услуги</h2>${c.uslugi.length ? c.uslugi.map((u) => h`<div class="red"><p><b>${USLUGI[u.usluga] ?? u.usluga}</b><br><span class="s">Свързан ${denya(u.ot)}. Последно ${koga(u.posledno)}.</span></p><b class="ok">Свързан</b></div>`) : h`<p class="s">Още не е влизал в услуга през id.</p>`}</section>
    <section class="karta"><h2>Последно в профила</h2>${hod(c.zhurnal.map((x) => ({ koga: x.koga, kakvo: (NA_CHOVEKA[x.kakvo] ?? (() => x.kakvo))(x.podrobno), oshte: x.kakvo === 'vlizane' ? x.podrobno : '' })))}</section></div>
  <div class="kolona"><section class="karta"><h2>Профил</h2>${fakt('Код от телефона', c.kod ? 'включен' : 'изключен')}${fakt('Влизал с', c.svarzani.map((x) => NACHIN[x]).join(', ') || 'имейл')}${fakt('Отворени устройства', c.ustroystva)}${fakt('Отворени искания', c.iskaniya.filter((x) => x.sastoyanie === 'novo').length)}<p class="s nomer">Номер ${c.id}</p></section>
    ${chuzhd && moga('spirane') && h`<section class="karta">${c.kod && h`<details><summary>Махнете кода от телефона</summary><p>Само ако човекът е загубил и телефона, и резервните си кодове. Обадете му се на телефона от договора или портала. Имейл не стига, защото кодът пази точно от чужд човек в пощата.</p>${deystvie('mahnikod', 'Как проверихте човека', 'Говорих с човека и знам, че е той.', 'Махнете кода')}</details>`}
      <details><summary>${c.spryan ? 'Пуснете профила' : 'Спрете профила'}</summary><p>${c.spryan ? 'Човекът ще може отново да влиза.' : 'Човекът излиза от id веднага и не може да влезе. Вече отворените портал и Cloud се затварят до 12 часа.'}</p>${deystvie(c.spryan ? 'pusni' : 'spri', 'Причина', c.spryan ? 'Проверих и профилът може да работи.' : 'Проверих, че това е правилният профил.', c.spryan ? 'Пуснете профила' : 'Спрете профила')}</details></section>`}</div></div>`;
}
const deystvie = (kakvo, etiket, potvardi, buton) => h`<form data-kakvo="${kakvo}"><label>${etiket}<small>Без ЕГН и други лични данни. Остава в журнала.</small><input name="prichina" minlength="10" maxlength="200" required></label><label class="otmetka"><input type="checkbox" required><span>${potvardi}</span></label><p class="greshka" role="alert"></p><button class="buton">${buton}</button></form>`;

const kade = () => { const [e, id = ''] = location.hash.slice(1).split('/'); return Object.hasOwn(EKRANI, e) ? [e, id] : ['tablo', '']; };
async function pokazhi() {
  const [e, id] = kade(), tozi = ++broyach, menyu = e === 'novo' ? 'iskaniya' : e;
  $('#koy').textContent = a.ime; $('#rolya').textContent = ROLI[a.rolya] ?? '';
  if (a.stapka) { $('#menyu').innerHTML = ''; $('#ekran').innerHTML = h`<section class="karta tyasna">${STAPKI[a.stapka]}</section>`; zakachi('', ''); return; }
  $('#menyu').innerHTML = MENYU.filter(([, , p]) => !p || moga(p)).map(([k, ime]) => h`<a href="#${k}" ${k === menyu && h`aria-current="page"`}>${ime}${k === 'iskaniya' && a.otvoreni > 0 && h`<b>${a.otvoreni}</b>`}</a>`).join('');
  let t;
  try { t = await EKRANI[e](id); } catch (g) { if (g.status === 401) return location.replace('/vhod/'); t = h`<h1>Не се отвори</h1><p class="greshka" role="alert">${g.message}</p>`; }
  if (tozi !== broyach) return; // междувременно е отворен друг екран
  $('#ekran').innerHTML = h`${saobshtenie && h`<p class="saobshtenie" role="status">${saobshtenie}</p>`}${t}`;
  saobshtenie = '';
  zakachi(e, id);
}
function zakachi(e, id) {
  const f = (s, pri) => { const x = $(s); if (x) forma(x, pri); };
  const gotovo = async (t, kam) => { saobshtenie = t; scrollTo(0, 0); if (kam && `#${kam}` !== location.hash) { a = await cheti('admin/nachalo'); location.hash = kam; } else await zaredi(); };
  f('#f-kod', async (d) => { await prati('admin/kod', { kod: d.get('kod') }); await zaredi(); });
  f('#f-tarsi', async (d) => { const { hora } = await prati('admin/tarsi', { tekst: d.get('tekst') }); $('#spisak').innerHTML = h`<h2>${d.get('tekst').trim() ? 'Намерени' : 'Последно регистрирани'}</h2>${tablitsa(HORA_KOLONI, hora.map(chovekRed), 'Няма такъв човек.')}`; });
  f('#f-novo', async (d) => { const { n } = await prati('admin/novoiskane', Object.fromEntries(d)); await gotovo('Искането е записано.', `iskaniya/${n}`); });
  f('#f-ekip', async (d) => { await prati('admin/ekip', Object.fromEntries(d)); await gotovo(`${d.get('imeyl')} вече е ${ROLI[d.get('rolya')].toLowerCase()}.`); });
  const reshi = $('#f-reshi');
  if (reshi) {
    let kak = 'izpalni';
    for (const b of reshi.querySelectorAll('button')) b.addEventListener('click', () => { kak = b.value; });
    forma(reshi, async (d) => {
      const r = await prati(`admin/${kak}`, { n: id, belezhka: d.get('belezhka') });
      await gotovo(`${{ izpalni: 'Искането е изпълнено.', udalzhi: 'Срокът е удължен.', otkazhi: 'Искането е отказано.' }[kak]} ${r.pismo ? 'Изпратихме отговора на човека.' : 'Писмото не тръгна. Изпратете отговора на човека от своята поща.'}`);
    });
  }
  for (const x of document.querySelectorAll('form[data-kakvo]')) forma(x, async (d) => { const k = x.dataset.kakvo; await prati(`admin/${k}`, { profil: id, prichina: d.get('prichina') }); await gotovo({ mahnikod: 'Кодът е махнат. Изпращаме писмо на човека.', spri: 'Профилът е спрян.', pusni: 'Профилът е пуснат.' }[k]); });
  for (const b of document.querySelectorAll('[data-mahni]')) b.addEventListener('click', async () => {
    if (b.dataset.sigurno !== '1') { b.dataset.sigurno = '1'; b.textContent = 'Сигурно ли е? Натиснете пак'; return; }
    try { await prati('admin/ekip', { imeyl: b.dataset.mahni, rolya: '' }); await gotovo(`${b.dataset.mahni} вече няма достъп.`); } catch (g) { b.textContent = g.message; }
  });
  if (e === 'iskaniya' && id) zarediObrabotvane(Number(id));
  const obnovi = () => { $('#spisak').innerHTML = e === 'iskaniya' ? spisakIskaniya() : spisakZhurnal(); };
  if (!id) { $('#filtar')?.addEventListener('input', obnovi); $('#koi')?.addEventListener('change', obnovi); }
  $('#svali')?.addEventListener('click', () => {
    svaliCsv(`buladmin-zhurnal-${den(Date.now())}.csv`, [['Кога', 'Кой', 'Чии данни', 'Действие', 'Причина'], ...filtrirani.zhurnal().map((x) => [new Date(x.koga).toLocaleString('bg-BG', SOFIA), x.koy, x.chiy, STAVA[x.kakvo] ?? x.kakvo, x.prichina])]);
  });
}
async function zaredi() {
  try { a = await cheti('admin/nachalo'); } catch (g) { if (g.status === 401) return location.replace('/vhod/'); throw g; }
  await pokazhi();
}
addEventListener('hashchange', () => { if (a) { scrollTo(0, 0); pokazhi(); } });
$('#izlez').addEventListener('click', async () => { await prati('izlez').catch(() => {}); location.assign('/vhod/'); });
await zaredi().catch((g) => { $('#ekran').innerHTML = h`<p class="greshka" role="alert">${g.message}</p>`; });

// Страницата за вход. `z` е заявката на услугата, от която идва човекът; без нея след входа се отваря профилът.
import { cheti, forma, prati } from '../obshto/api.js';
import { $ } from '../obshto/html.js';

const q = new URLSearchParams(location.search), z = /^[0-9a-f]{64}$/.exec(q.get('z') ?? '')?.[0] ?? null;
const nachalo = (d) => `/api/oauth/${d}/nachalo${z ? `?z=${z}` : ''}`;
const IMENA = { google: 'Google', microsoft: 'Microsoft' }, dost = Object.hasOwn(IMENA, q.get('ot') ?? '') ? q.get('ot') : null, ot = IMENA[dost];
let zheton = /^#t=([0-9a-f]{64})$/.exec(location.hash)?.[1] ?? null;
history.replaceState(null, '', location.pathname + (z ? `?z=${z}` : '')); // връзката не остава в историята на браузъра

let otvorena = false;
function ekran(koy, zaglavie, obyasnenie = '') {
  for (const x of document.querySelectorAll('[data-ekran]')) x.hidden = x.dataset.ekran !== koy;
  $('#zaglavie').textContent = zaglavie;
  $('#obyasnenie').textContent = obyasnenie;
  $('#obyasnenie').hidden = !obyasnenie;
  $('#obshta').textContent = '';
  // При отваряне на страницата курсорът не скача в полето, за да не излиза клавиатурата на телефона.
  if (otvorena) $(`[data-ekran=${koy}] input:not([hidden])`)?.focus({ preventScroll: true });
  otvorena = true;
}
const rezhim = await cheti(`rezhim?z=${z ?? ''}`).catch((g) => ({ greshka: g.message, zatvoren: g.status === 503, vlizane: {} }));
const vhod = () => ekran('vhod', 'Влезте', rezhim.usluga ? `След това се връщате в ${rezhim.usluga}.` : 'След това се отваря профилът ви.');
const iskaKod = () => ekran('kod', 'Въведете кода от телефона', 'Отворете приложението за кодове и препишете шестте цифри за БУЛАДМИН.');
const poiskay = (nov) => ekran('poiskay', nov ? 'Нов профил' : 'Вход с връзка по имейл', nov ? 'Ще ви пратим връзка, с която да потвърдите имейла си.' : 'Ще ви пратим връзка. С нея влизате и може да сложите нова парола.');
function prateno(obyasnenie, telo) { ekran('prateno', 'Проверете пощата си', obyasnenie); $('#p-prateno').textContent = telo; $('#s-pak').hidden = true; }
/** Прекъснат вход с Google или Microsoft: същият бутон пак, другият доставчик или имейл. */
function nezavarshen(d) {
  const drug = Object.keys(IMENA).find((x) => x !== d && rezhim.vlizane[x]);
  $('#n-pak').href = nachalo(d);
  $('#n-drug').hidden = !drug;
  if (drug) { const b = $(`#d-${drug}`).cloneNode(true); b.removeAttribute('id'); $('#n-drug').replaceWith(b); }
  ekran('nezavarshen', `Входът с ${IMENA[d]} не завърши`, 'Прозорецът е затворен или организацията ви не разрешава този вход. Нищо не е променено в профила ви.');
}

/** След вход: обратно в услугата или в профила. */
async function gotovo(saglasen = false) {
  if (!z) return location.assign('/profil/');
  const r = await prati('prodalzhi', { z, saglasen });
  if (r.kam) return location.assign(r.kam);
  ekran('potvardi', `Свържете профила си с ${r.potvardi}`, `Влезли сте като ${r.ime ? `${r.ime}, ` : ''}${r.imeyl}. После ще влизате с този профил. Услугата получава името и имейла ви.`);
}
const sled = (r) => (r.kod ? iskaKod() : gotovo());
async function otvori(t) {
  zheton = t;
  const v = await prati('vizhvrazka', { t });
  if (v.nyama) { poiskay(false); $('#obshta').textContent = 'Връзката е използвана или изтекла. Поискайте нова.'; return; }
  const f = $('#f-aktivirai');
  f.elements.imeyl.value = v.imeyl;
  f.elements.ime.value = v.ime;
  f.elements.ime.required = v.nov;
  $('#p-ime').hidden = $('#p-danni').hidden = !v.nov;
  $('#p-parola').textContent = v.imaParola ? 'Нова парола' : 'Парола';
  // Първо влизане с Google или Microsoft: човекът вижда кой акаунт се свързва. Парола не му трябва.
  const d = IMENA[v.nachin];
  $('#akaunt').hidden = !d;
  $('#p-zapomni').hidden = Boolean(d);
  $('#p-red-parola').hidden = Boolean(d);
  $('#b-aktivirai').textContent = !d ? 'Продължете' : v.nov ? 'Създайте профила' : 'Свържете и влезте';
  if (d) {
    $('#a-znak').replaceChildren($(`#d-${v.nachin} :is(svg, img)`).cloneNode(true));
    $('#a-ime').textContent = v.ime || d;
    $('#a-imeyl').textContent = `${v.imeyl}, потвърден`;
    ekran('aktivirai', v.nov ? 'Нов профил' : 'Вече имате профил', v.nov ? `От ${d} получаваме само името и имейла ви. После влизате с един бутон.` : `Свържете го с ${d} и после ще влизате и така.${v.imaParola ? ' Паролата ви остава.' : ''}`);
  } else ekran('aktivirai', v.nov ? 'Създайте профил' : 'Потвърдете входа', `Имейлът ${v.imeyl} е потвърден.`);
}
async function drugProfil() { await prati('izlez').catch(() => {}); vhod(); }

forma($('#f-parola'), async (d) => sled(await prati('parola', { imeyl: d.get('imeyl'), parola: d.get('parola'), zapomni: d.has('zapomni') })));
forma($('#f-imeyl'), async (d) => { const m = d.get('imeyl').trim(), r = await prati('vrazka', { imeyl: m, z }); if (r.t) await otvori(r.t); else prateno(`Ако адресът е верен, връзката идва до минута на ${m}.`, 'Отворете я в този браузър. Ако я няма, вижте и в нежелана поща.'); });
forma($('#f-aktivirai'), async (d) => sled(await prati('aktivirai', { t: zheton, ime: d.get('ime'), parola: d.get('parola'), zapomni: d.has('zapomni') })));
forma($('#f-kod'), async (d) => { await prati('vtorikod', { kod: d.get('kod'), zapomni: d.has('zapomni') }); await gotovo(); });
forma($('#f-potvardi'), () => gotovo(true));
$('#s-vrazka').addEventListener('click', () => poiskay(false));
$('#s-nov').addEventListener('click', () => poiskay(true));
$('#s-drug').addEventListener('click', drugProfil);
$('#s-drug2').addEventListener('click', drugProfil);
for (const b of document.querySelectorAll('[data-nazad]')) b.addEventListener('click', vhod);

$('#proba').hidden = !rezhim.primer;
for (const [d, ima] of Object.entries(rezhim.vlizane)) {
  $(`#d-${d}`).hidden = !ima;
  $(`#d-${d}`).href = nachalo(d);
  if (ima) $('#dostavchitsi').hidden = false;
}
const GRESHKI = { spryan: 'Профилът е спрян. Пишете на call@buladmin.eu.', usluga: 'Услугата не е позната на БУЛАДМИН. Влизането е спряно.', dostavchik: 'Входът не завърши. Опитайте пак или влезте с имейл.', mnogo: 'Поискахте твърде много връзки. Опитайте след час.' };
const kazhi = (g) => { $('#obshta').textContent = g; };
if (rezhim.zatvoren) { const [, z1, z2] = /^(.*?)\.\s*(.*)$/s.exec(rezhim.greshka) ?? [, rezhim.greshka, '']; ekran('zatvoren', z1, z2); }
else if (rezhim.greshka) { vhod(); kazhi(rezhim.greshka); }
else if (q.get('greshka') === 'dostavchik' && rezhim.vlizane[dost]) nezavarshen(dost);
else if (q.has('greshka')) { vhod(); kazhi(GRESHKI[q.get('greshka')] ?? GRESHKI.dostavchik); }
else if (q.has('prateno')) {
  prateno(ot ? `${ot} не потвърди, че имейлът е ваш. Това е обичайно при служебен акаунт.` : '', `Пратихме ви връзка. Отворете я в този браузър, срокът ѝ е в писмото.${ot ? ` Следващия път влизате направо с ${ot}.` : ''}`);
  if (rezhim.vlizane[dost]) { $('#s-pak').href = nachalo(dost); $('#s-pak').hidden = false; }
  if (zheton) { const t = zheton; $('#s-primerno').hidden = false; $('#s-primerno').addEventListener('click', () => otvori(t).catch((g) => kazhi(g.message))); }
}
else if (zheton) await otvori(zheton).catch((g) => { vhod(); kazhi(g.message); });
else {
  // Влезлият продължава направо; иначе се показва формата.
  const s = await cheti('profil').then(() => 'da', (g) => (g.kod ? 'kod' : 'ne'));
  if (s === 'kod') iskaKod();
  else if (s === 'da') await gotovo().catch((g) => { vhod(); kazhi(g.message); });
  else if (z && Object.hasOwn(IMENA, q.get('idp') ?? '') && rezhim.vlizane[q.get('idp')]) location.replace(nachalo(q.get('idp')));
  else vhod();
}

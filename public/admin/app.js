// Администрацията: намира един човек по имейл и маха кода от телефона му.
import { cheti, forma, prati } from '../obshto/api.js';
import { $, h } from '../obshto/html.js';

const koga = (ms, chas = true) => new Date(ms).toLocaleString('bg-BG', { timeZone: 'Europe/Sofia', dateStyle: 'long', ...(chas && { timeStyle: 'short' }) });
const STAPKI = {
  microsoft: h`<h1>Влезте с Microsoft</h1><p>Администрацията се отваря само със служебния Ви профил в Microsoft.</p><a class="buton" href="/api/oauth/microsoft/nachalo">Влезте с Microsoft</a>`,
  vklyuchi: h`<h1>Включете код от телефона</h1><p>За администрацията кодът е задължителен. Включете го от профила си и се върнете тук.</p><a class="buton" href="/profil/">Към профила</a>`,
  kod: h`<h1>Въведете кода от телефона</h1><p>За администрацията се иска код, дори устройството да е запомнено.</p><form id="f-kod"><label>Код от телефона или резервен код<input name="kod" autocomplete="one-time-code" maxlength="10" required></label><p class="greshka" role="alert"></p><button class="buton">Продължете</button></form>`,
};
let a, chovek = null, saobshtenie = '';

const kartaChovek = () => h`<section class="karta"><h1>${chovek.ime || 'Без име'}</h1><p class="s">${chovek.imeyl}, профил от ${koga(chovek.sazdaden, false)}</p>
  <div class="red"><span>Код от телефона</span><b>${chovek.kod ? `включен от ${koga(chovek.kod, false)}` : 'изключен'}</b></div>
  ${chovek.kod && h`<h2>Махнете кода</h2><p>Само ако човекът е загубил и телефона, и резервните си кодове. Проверете кой Ви моли: обадете се на телефона от договора или портала. Имейл не стига, защото кодът пази точно от чужд човек в пощата.</p>
  <form id="f-mahni"><label>Как проверихте човека<small>Без ЕГН и други лични данни. Остава в журнала.</small><input name="prichina" minlength="10" maxlength="200" required placeholder="Обадих се на телефона от договора"></label>
  <label class="otmetka"><input type="checkbox" required><span>Говорих с човека и знам, че е той.</span></label><p class="greshka" role="alert"></p><button class="buton">Махнете кода</button></form>`}</section>`;
function pokazhi() {
  $('#koy').textContent = a.ime;
  $('#ekran').innerHTML = a.stapka ? h`<section class="karta">${STAPKI[a.stapka]}</section>` : h`<form class="tarsene" id="f-tarsi"><label>Намерете човек по имейл<input name="imeyl" type="email" value="${chovek?.imeyl ?? ''}" autocomplete="off" required></label><button class="buton">Намерете</button><p class="greshka" role="alert"></p></form>
  <p class="zelen" role="status">${saobshtenie}</p>${chovek && kartaChovek()}
  <section class="karta"><h2>Махнати от Вас кодове</h2>${a.zhurnal.length ? a.zhurnal.map((x) => { const [, profil, prichina] = /^([^:]*): (.*)$/.exec(x.podrobno) ?? []; return h`<div class="red"><p><b>${prichina}</b><br><span class="s">${koga(x.koga)}, профил ${profil}</span></p></div>`; }) : h`<p class="s">Още няма.</p>`}</section>`;
  const f = (id, pri) => { const x = $(id); if (x) forma(x, pri); };
  f('#f-kod', async (d) => { await prati('admin/kod', { kod: d.get('kod') }); await zaredi(); });
  f('#f-tarsi', async (d) => { saobshtenie = ''; chovek = null; chovek = await prati('admin/tarsi', { imeyl: d.get('imeyl') }); pokazhi(); });
  f('#f-mahni', async (d) => {
    await prati('admin/mahnikod', { profil: chovek.id, prichina: d.get('prichina') });
    saobshtenie = `Кодът на ${chovek.ime || chovek.imeyl} е махнат. Изпращаме писмо на човека.`; chovek = null;
    await zaredi();
  });
}
async function zaredi() {
  try { a = await cheti('admin/nachalo'); } catch (g) { if (g.status === 401) return location.replace('/vhod/'); throw g; }
  pokazhi();
}
$('#izlez').addEventListener('click', async () => { await prati('izlez').catch(() => {}); location.assign('/vhod/'); });
await zaredi().catch((g) => { $('#ekran').innerHTML = h`<p class="greshka" role="alert">${g.message}</p>`; });

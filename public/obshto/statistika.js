// Избор за статистика. Без съгласие рамката с Google Analytics изобщо не се отваря. В /admin/ я няма.
// Рамката е на друг адрес (хранилище site, statistika-id/), за да не стига програмата на Google до паролите и бисквитките тук.
const KLYUCH = 'statistika', SROK = 365 * 864e5;
const stranitsa = location.pathname.split('/')[1];
let lenta = null, ramka = null;

function cheti() {
  try { const x = JSON.parse(localStorage.getItem(KLYUCH)); return x && Date.now() - x.koga < SROK ? x : null; } catch { return null; }
}
function zapishi(x) { try { localStorage.setItem(KLYUCH, JSON.stringify(x)); } catch { /* частен режим: ще питаме пак */ } }
/** Номер на посещението: важи, докато разделът е отворен. */
function seans() {
  const nov = String(Math.floor(Date.now() / 1000));
  try { const s = sessionStorage.getItem(KLYUCH) ?? nov; sessionStorage.setItem(KLYUCH, s); return s; } catch { return nov; }
}
function pusni(chovek) {
  if (ramka) return;
  ramka = document.createElement('iframe');
  ramka.hidden = true;
  ramka.title = 'Статистика';
  ramka.setAttribute('sandbox', 'allow-scripts allow-same-origin');
  ramka.src = `https://www.buladmin.eu/statistika-id/#${stranitsa}&${chovek}&${seans()}`;
  document.body.append(ramka);
}
function reshi(da) {
  const chovek = `${crypto.getRandomValues(new Uint32Array(1))[0]}.${Math.floor(Date.now() / 1000)}`;
  zapishi({ da, koga: Date.now(), ...(da && { chovek }) });
  lenta.remove();
  ramka?.remove();
  ramka = null;
  if (da) pusni(chovek);
}
function pitay(fokus) {
  lenta?.remove();
  lenta = document.createElement('section');
  lenta.className = 'saglasie';
  lenta.setAttribute('aria-label', 'Избор за статистика');
  const p = document.createElement('p'), a = document.createElement('a'), d = document.createElement('div');
  a.href = '/lichni-danni/#statistika';
  a.textContent = 'Какво се събира';
  p.append('Може ли да броим посещенията с Google Analytics? Паролата, името и имейлът ви не стигат до там. ', a);
  for (const [tekst, da] of [['Приемам', true], ['Отказвам', false]]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'buton vtori';
    b.textContent = tekst;
    b.addEventListener('click', () => reshi(da));
    d.append(b);
  }
  lenta.append(p, d);
  document.querySelector('main').append(lenta);
  if (fokus) { lenta.scrollIntoView({ block: 'center' }); d.firstChild.focus({ preventScroll: true }); }
}
for (const b of document.querySelectorAll('[data-statistika]')) { b.hidden = false; b.addEventListener('click', () => pitay(true)); }
const izbor = cheti();
if (!izbor) pitay(false);
else if (izbor.da) pusni(izbor.chovek);

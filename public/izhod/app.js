// Човекът току-що е излязъл от услуга. Който не е влязъл в id, няма какво да избира и се връща направо.
import { cheti, prati } from '../obshto/api.js';
import { $ } from '../obshto/html.js';

const x = await cheti(`izhod?ot=${encodeURIComponent(new URLSearchParams(location.search).get('ot') ?? '')}`).catch(() => ({ adres: '/vhod/', vlyazal: false }));
if (!x.vlyazal) location.replace(x.adres);
else {
  $('#obyasnenie').textContent = `${x.usluga ? `Излязохте от ${x.usluga}. ` : ''}Профилът ${x.imeyl} още е отворен в този браузър.`;
  $('#vapros').hidden = false;
  $('#da').addEventListener('click', async (e) => {
    e.target.disabled = true;
    try { await prati('izlez'); location.replace(x.adres); } catch (g) { $('#obshta').textContent = g.message; e.target.disabled = false; }
  });
}

// QR код като SVG. Прави се в браузъра, за да не излиза ключът никъде.
import qrcode from './qr/qrcode.js';
import { Html, esc } from './html.js';

export function qr(tekst, etiket) {
  qrcode.stringToBytes = (t) => [...new TextEncoder().encode(t)];
  const q = qrcode(0, 'M');
  q.addData(tekst);
  q.make();
  const n = q.getModuleCount() + 8; // със светлата рамка, без която телефонът не го чете
  let put = '';
  for (let y = 0; y < n - 8; y++) for (let x = 0; x < n - 8; x++) if (q.isDark(y, x)) put += `M${x + 4} ${y + 4}h1v1h-1z`;
  return new Html(`<svg class="qr" viewBox="0 0 ${n} ${n}" role="img" aria-label="${esc(etiket)}"><path fill="#000" d="${put}"/></svg>`);
}

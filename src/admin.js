// Администрацията: кой има право и какво може. Действията са в Profili.
import { sabiri } from './obrabotvane.js';

const NYAMA = { status: 404, greshka: 'Няма такъв адрес.' }; // същото като за непознат адрес: не издава, че има администрация
const NYAMATE = { status: 403, greshka: 'Ролята Ви не позволява това.' };
const imeyli = (env) => String(env.ADMINI ?? '').toLowerCase().split(/[\s,;]+/).filter(Boolean);

/** Правата по роли. Ролята тук не дава права в портала, Cloud или БулВход. */
export const ROLI = {
  dlazhnostno: ['iskaniya', 'hora', 'zhurnal'],
  poddrazhka: ['hora', 'spirane'],
  upravitel: ['iskaniya', 'hora', 'zhurnal', 'spirane', 'otkaz', 'ekip'],
};
const PRAVO = {
  'GET iskaniya': 'iskaniya', 'POST iskane': 'iskaniya', 'POST obrabotvane': 'iskaniya', 'POST novoiskane': 'iskaniya', 'POST izpalni': 'iskaniya', 'POST udalzhi': 'iskaniya', 'POST otkazhi': 'otkaz',
  'POST tarsi': 'hora', 'POST chovek': 'hora', 'POST mahnikod': 'spirane', 'POST spri': 'spirane', 'POST pusni': 'spirane',
  'GET zhurnal': 'zhurnal', 'GET ekip': 'ekip', 'POST ekip': 'ekip', 'GET tablo': null, 'GET uslugi': null,
};

/** null, когато човекът има право, иначе какво му липсва. */
async function lipsva(env, profili, az) {
  // Локално няма организация и влиза измисленият човек.
  if (az.nachin !== 'microsoft' || (!env.PRIMER && !(env.SP_TENANT && (await profili.sluzheben(az.profil, env.SP_TENANT))))) return { stapka: 'microsoft' };
  if (!(await profili.imaVtori(az.profil))) return { stapka: 'vklyuchi' };
  return az.sKod ? null : { stapka: 'kod' };
}
const tekst = (x, nay) => String(x ?? '').trim().slice(0, nay + 1);
const prichinata = (x) => tekst(x, 200).replace(/\s+/g, ' ');

export async function otgovori(env, profili, az, deystvie, t, { token, ustroystvo, vidove, imeylLi, pisma }) {
  const rolya = imeyli(env).includes(az.imeyl) ? 'upravitel' : await profili.rolya(az.imeyl), prava = Object.hasOwn(ROLI, rolya ?? '') ? ROLI[rolya] : null;
  if (!prava) return NYAMA;
  const pred = await lipsva(env, profili, az);
  if (deystvie === 'GET nachalo') return { ime: az.ime || az.imeyl, az: az.profil, stapka: pred?.stapka ?? null, ...(!pred && { rolya, prava, vidove, otvoreni: prava.includes('iskaniya') ? await profili.otvoreniIskaniya() : 0 }) };
  // Запомненото устройство влиза без код, но тук кодът е задължителен.
  if (deystvie === 'POST kod' && pred?.stapka === 'kod') return profili.vtoriKod(token, az.profil, t.kod, { ustroystvo });
  if (pred) return { status: 403, greshka: 'Влезте с Microsoft и с код от телефона.' };
  if (!Object.hasOwn(PRAVO, deystvie)) return NYAMA;
  if (PRAVO[deystvie] && !prava.includes(PRAVO[deystvie])) return NYAMATE;

  const profil = String(t?.profil ?? ''), n = Number(t?.n) || 0;
  switch (deystvie) {
    case 'GET tablo': { // всеки вижда само частта, за която има право
      const { iskaniya, zhurnal, ...x } = await profili.adminTablo();
      return { ...x, ...(prava.includes('iskaniya') && { iskaniya }), ...(prava.includes('zhurnal') && { zhurnal }) };
    }
    case 'GET uslugi': return { uslugi: await profili.adminUslugi() };
    case 'GET zhurnal': return { zhurnal: await profili.adminZhurnal() };
    case 'GET iskaniya': return { iskaniya: await profili.adminIskaniya() };
    case 'GET ekip': return { ekip: await profili.ekip(imeyli(env)) };
    case 'POST tarsi': return profili.adminHora(tekst(t.tekst, 200));
    case 'POST chovek': return profili.adminChovek(az.profil, profil);
    case 'POST iskane': return profili.adminIskane(az.profil, n);
    case 'POST obrabotvane': { // само по записано искане, и остава в журнала
      const r = await profili.adminObrabotvane(az.profil, n);
      return r.greshka ? r : sabiri(env, r.tuk, r.chovek);
    }
    case 'POST novoiskane': {
      const imeyl = tekst(t.imeyl, 254).toLowerCase(), vid = Object.hasOwn(vidove, String(t.vid ?? '')) ? t.vid : null, opisanie = tekst(t.opisanie, 2000);
      if (!vid) return { status: 422, greshka: 'Изберете какво иска човекът.' };
      if (opisanie.length < 10) return { status: 422, greshka: 'Опишете искането и как проверихте човека.' };
      const chiy = await profili.poImeyl(imeyl);
      return chiy ? { n: await profili.iskane(chiy, vid, opisanie, az.profil) } : { status: 404, greshka: 'Няма профил с този имейл.' };
    }
    case 'POST izpalni': case 'POST udalzhi': case 'POST otkazhi': {
      const kak = { izpalni: 'izpalneno', udalzhi: 'udalzheno', otkazhi: 'otkazano' }[deystvie.slice(5)], belezhka = tekst(t.belezhka, 2000);
      if (belezhka.length < 10 || belezhka.length > 2000) return { status: 422, greshka: 'Напишете отговора до човека, между 10 и 2000 знака.' };
      const r = await profili.adminReshi(az.profil, n, kak, belezhka);
      if (r.greshka) return r;
      return { ok: true, pismo: await pisma.otgovor(r.imeyl, { vid: vidove[r.vid], kak, belezhka, srok: r.srok }) };
    }
    case 'POST mahnikod': case 'POST spri': case 'POST pusni': {
      const prichina = prichinata(t.prichina);
      if (profil === az.profil) return { status: 422, greshka: deystvie === 'POST mahnikod' ? 'Своя код не може да махнете сами. Помолете друг администратор.' : 'Своя профил не може да спрете.' };
      if (prichina.length < 10 || prichina.length > 200) return { status: 422, greshka: 'Напишете причината, между 10 и 200 знака.' };
      if (deystvie !== 'POST mahnikod') return profili.adminSpri(az.profil, profil, prichina, deystvie === 'POST spri');
      const r = await profili.adminMahniKod(az.profil, profil, prichina);
      if (r.greshka) return r;
      pisma.kod(r.imeyl);
      return { ok: true };
    }
    case 'POST ekip': {
      const imeyl = tekst(t.imeyl, 254).toLowerCase(), nova = t.rolya === '' ? null : String(t.rolya ?? '');
      if (!imeylLi(imeyl)) return { status: 422, greshka: 'Въведете имейл като ime@primer.bg.' };
      if (nova !== null && !Object.hasOwn(ROLI, nova)) return { status: 422, greshka: 'Изберете роля.' };
      if (imeyli(env).includes(imeyl)) return { status: 422, greshka: 'Този човек е постоянен управител. Променя се от настройките на сървъра.' };
      if (imeyl === az.imeyl) return { status: 422, greshka: 'Своята роля не може да промените сами.' };
      return profili.ekipZaday(az.profil, imeyl, nova);
    }
  }
  return NYAMA;
}

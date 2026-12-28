// Услугите на БУЛАДМИН. Услуга с `obratno` може да влиза през id; останалите само се показват в списъка.
// Адресът за връщане се сравнява буква по буква: непознат адрес никога не получава код.
export const USLUGI = {
  portal: {
    ime: 'Портал', vIzrechenie: 'портала', opisanie: 'Заявки за услуги и документи', adres: 'https://portal.buladmin.eu/',
    osnova: (env) => env.PORTAL_ADRES, obratno: '/api/auth/buladmin/callback', nachalo: '/api/auth/buladmin/start', tayna: (env) => env.USLUGA_PORTAL_TAYNA,
  },
  cloud: {
    ime: 'Cloud', opisanie: 'Клиенти, оферти и фактури за фирми', adres: 'https://cloud.buladmin.eu/',
    osnova: (env) => env.CLOUD_ADRES, obratno: '/api/auth/buladmin/callback', nachalo: '/api/auth/buladmin/start', tayna: (env) => env.USLUGA_CLOUD_TAYNA,
  },
  booking: {
    ime: 'Booking', vIzrechenie: 'резервациите', opisanie: 'Запазени часове за разговор', adres: 'https://booking.buladmin.eu/',
    osnova: (env) => env.BOOKING_ADRES, obratno: '/api/auth/buladmin/callback', nachalo: '/api/auth/buladmin/start?kam=/moite/', tayna: (env) => env.USLUGA_BOOKING_TAYNA,
  },
  // Общата поща е само за служители, затова не се показва на клиентите.
  call: {
    ime: 'Обща поща', vIzrechenie: 'общата поща', opisanie: 'Писмата до call@buladmin.eu', adres: 'https://call.buladmin.eu/', vatreshna: true,
    osnova: (env) => env.CALL_ADRES, obratno: '/api/auth/buladmin/callback', nachalo: '/api/auth/buladmin/start', tayna: (env) => env.USLUGA_CALL_TAYNA,
  },
  support: {
    ime: 'Support', opisanie: 'Въпроси и проблеми с услугите', adres: 'https://support.buladmin.eu/',
    osnova: (env) => env.SUPPORT_ADRES, obratno: '/api/auth/buladmin/callback', nachalo: '/api/auth/buladmin/start', tayna: (env) => env.USLUGA_SUPPORT_TAYNA,
  },
  bulvhod: { ime: 'БулВход', opisanie: 'Каса, книга и събрания на входа', adres: 'https://www.bulvhod.eu/', otdelen: true },
};

/** Името след „в“ и „към“: „Вход в портала“. */
const imeV = (u) => u.vIzrechenie ?? u.ime;
/** Услугата, която може да влиза през id, или null. */
export function klient(env, id) {
  const u = Object.hasOwn(USLUGI, id ?? '') ? USLUGI[id] : null;
  if (!u?.obratno || !u.osnova(env) || !u.tayna(env)) return null;
  return { id, ime: imeV(u), adres: `${u.osnova(env)}/`, obratno: u.osnova(env) + u.obratno, tayna: u.tayna(env) };
}
/** За екрана „Моите услуги“. */
export const spisak = (env) => Object.entries(USLUGI).filter(([, u]) => !u.vatreshna).map(([id, u]) => {
  const vklyuchena = Boolean(klient(env, id));
  return { id, ime: u.ime, vIzrechenie: imeV(u), opisanie: u.opisanie, vklyuchena, otdelen: u.otdelen === true, adres: vklyuchena ? u.osnova(env) + u.nachalo : u.adres };
});

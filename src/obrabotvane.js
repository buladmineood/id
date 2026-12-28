// Цялата справка по искане за лични данни: какво пазят id, порталът, Cloud и БулВход за човека и кой какво е правил с данните му.
// Всяка услуга отговаря сама, през вътрешна връзка (LichniDanni). Услуга, която не отговори, се показва като такава, а не като празна.
const CHAKA_MS = 25_000;
const VRAZKI = { portal: 'LD_PORTAL', cloud: 'LD_CLOUD', booking: 'LD_BOOKING', call: 'LD_CALL', support: 'LD_SUPPORT', bulvhod: 'LD_BULVHOD' };
const NE = 'Услугата не отговори. Опитайте пак, преди да отговорите на човека.';

const srok = (obeshtanie) => {
  let t;
  return Promise.race([obeshtanie, new Promise((_, ne) => { t = setTimeout(() => ne(new Error('няма отговор навреме')), CHAKA_MS); })]).finally(() => clearTimeout(t));
};
/** Измислени отговори за локална работа: там другите услуги ги няма. */
const primer = (usluga) => ({
  nameren: usluga !== 'cloud', nepalno: [], belezhki: ['Измислени данни за локална работа.'], pravila: { zashto: 'За заявените услуги.', koy: 'Операторите на БУЛАДМИН.', srok: 'Докато се ползва профилът.' },
  danni: usluga === 'cloud' ? [] : [{ ime: usluga === 'portal' ? 'Клиент Елена Тодорова' : 'Вход Примерен вход', redove: [['Телефон', '+359 00 000 0000'], ['ЕГН/ЛНЧ', '••••••••18']] }],
  zapisi: usluga === 'cloud' ? [] : [
    { koga: '2026-12-20T09:15:00Z', kade: usluga === 'portal' ? 'Профил на клиента' : 'Примерен вход', koy: 'Оператор Пример', kakvo: usluga === 'portal' ? 'Преглед на пълното ЕГН' : 'Отвори входа', ekip: true },
    { koga: '2026-12-19', kade: usluga === 'portal' ? 'Заявка BA-1' : 'Примерен вход', koy: 'Елена Тодорова', kakvo: 'Създаден запис', ekip: false },
  ],
});

async function pitay(env, usluga, chovek) {
  const vrazka = env[VRAZKI[usluga]];
  if (!vrazka) return env.PRIMER ? primer(usluga) : { greshka: NE };
  try { return await srok(vrazka.obrabotvane(chovek)); } catch (g) {
    console.error('Справка за лични данни:', usluga, g?.message);
    return { greshka: NE };
  }
}
/** `tuk` е справката на самия id. Записите са в един ред, най-новите първи. */
export async function sabiri(env, tuk, chovek) {
  const drugi = await Promise.all(Object.keys(VRAZKI).map(async (usluga) => ({ usluga, ...(await pitay(env, usluga, chovek)) })));
  const vsichki = [{ usluga: 'id', nameren: true, ...tuk }, ...drugi], ms = (z) => Date.parse(z.koga) || 0;
  return {
    uslugi: vsichki.map(({ zapisi = [], ...u }) => ({ ...u, broy: zapisi.length, otEkipa: zapisi.filter((z) => z.ekip).length })),
    zapisi: vsichki.flatMap((u) => (u.zapisi ?? []).map(({ koga, kade, koy, kakvo, ekip }) => ({ usluga: u.usluga, koga, kade, koy, kakvo, ekip: ekip === true }))).sort((a, b) => ms(b) - ms(a)),
  };
}

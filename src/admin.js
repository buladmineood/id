// Администрацията: кой има право и какво може. Действията са в Profili.
const NYAMA = { status: 404, greshka: 'Няма такъв адрес.' }; // същото като за непознат адрес: не издава, че има администрация
const imeyli = (env) => String(env.ADMINI ?? '').toLowerCase().split(/[\s,;]+/).filter(Boolean);

/** null, когато човекът има право, иначе какво му липсва. */
async function lipsva(env, profili, az) {
  if (!imeyli(env).includes(az.imeyl)) return NYAMA;
  // Локално няма организация и влиза измисленият човек.
  if (az.nachin !== 'microsoft' || (!env.PRIMER && !(env.SP_TENANT && (await profili.sluzheben(az.profil, env.SP_TENANT))))) return { stapka: 'microsoft' };
  if (!(await profili.imaVtori(az.profil))) return { stapka: 'vklyuchi' };
  return az.sKod ? null : { stapka: 'kod' };
}
export async function otgovori(env, profili, az, deystvie, t, { token, ustroystvo, pismo }) {
  const pred = await lipsva(env, profili, az);
  if (pred?.greshka) return pred;
  if (deystvie === 'GET nachalo') return { ime: az.ime, stapka: pred?.stapka ?? null, zhurnal: pred ? [] : await profili.adminZhurnal(az.profil) };
  // Запомненото устройство влиза без код, но тук кодът е задължителен.
  if (deystvie === 'POST kod' && pred?.stapka === 'kod') return profili.vtoriKod(token, az.profil, t.kod, { ustroystvo });
  if (pred) return { status: 403, greshka: 'Влезте с Microsoft и с код от телефона.' };
  switch (deystvie) {
    case 'POST tarsi': return profili.adminTarsi(az.profil, String(t.imeyl ?? '').trim().toLowerCase());
    case 'POST mahnikod': {
      const profil = String(t.profil ?? ''), prichina = String(t.prichina ?? '').trim().replace(/\s+/g, ' ');
      if (profil === az.profil) return { status: 422, greshka: 'Своя код не може да махнете сами. Помолете друг администратор.' };
      if (prichina.length < 10 || prichina.length > 200) return { status: 422, greshka: 'Напишете как проверихте човека, между 10 и 200 знака.' };
      const r = await profili.adminMahniKod(az.profil, profil, prichina);
      if (r.greshka) return r;
      pismo(r.imeyl);
      return { ok: true };
    }
  }
  return NYAMA;
}

// Измислен човек минава целия път в истинския сайт: запис, промяна, възстановяване, изтриване.
// Само преди пускане: ако в сайта вече има профили, пробата отказва. Трие единствено своите редове.
import { env, runInDurableObject } from 'cloudflare:test';
import { exports } from 'cloudflare:workers';
import { expect, test } from 'vitest';
import opis from './spisatsi.json';
import { Graph } from '../src/graph.js';
import { Profili } from '../src/profili.js';

const IMEYL = `proba-${crypto.randomUUID()}@example.com`;
const graph = new Graph(env);
async function vSayta() {
  const spisatsi = new Map((await graph.vsichki(`/sites/${env.SP_SAYT}/lists?$select=id,displayName`)).map((x) => [x.displayName, x.id])), x = {};
  for (const s of opis.spisatsi) x[s.id] = (await graph.vsichki(`/sites/${env.SP_SAYT}/lists/${spisatsi.get(s.ime)}/items?$expand=fields&$top=1000`)).map((r) => r.fields);
  return x;
}
const broy = (x) => Object.fromEntries(Object.entries(x).map(([k, r]) => [k, r.length]));
const sObekt = (ime, f) => runInDurableObject(exports.Profili.getByName(ime), async (_, state) => {
  const p = new Profili(state, { ...env, BAZA: '1' });
  try { return await f(p, state.storage.sql); } finally { await state.storage.deleteAlarm(); }
});
const PRAZNO = { profili: 0, identichnosti: 0, uslugi: 0, zhurnal: 0 };

test('истинският сайт: запис, промяна, възстановяване и изтриване', async () => {
  expect(broy(await vSayta()), 'В сайта вече има данни. Пробата е само за празен сайт.').toEqual(PRAZNO);
  await sObekt('parvi', async (p, sql) => {
    await p.baza.gotova();
    try {
      const klyuch = `google|${IMEYL}`;
      const { token } = await p.otvoriVrazka(await p.novaVrazka(IMEYL), { ime: 'Проба Измислена', ustroystvo: 'Chrome на Windows', svarzhi: { klyuch, imeyl: IMEYL } });
      const { profil } = await p.koy(token);
      p.vlizaVUsluga(profil, 'portal');
      await p.baza.prati();
      await p.smeniIme(profil, "Проба О'Нова");
      p.vtoriNachalo(profil, IMEYL);
      sql.exec('UPDATE vtori SET ot = 1');
      // Изгубен отговор: редът е записан, но номерът му не се знае. Трябва да се намери по ключа.
      sql.exec("DELETE FROM redove WHERE spisak IN ('profili', 'identichnosti', 'uslugi')");
      sql.exec("UPDATE identichnosti SET profil = profil"); sql.exec('UPDATE uslugi SET posledno = posledno');
      sql.exec('UPDATE opashka SET opit = 1');
      await p.baza.prati();
      const tam = await vSayta();
      expect(broy(tam)).toEqual({ profili: 1, identichnosti: 1, uslugi: 1, zhurnal: sql.exec('SELECT COUNT(*) AS n FROM zhurnal').one().n });
      expect(tam.profili[0]).toMatchObject({ Klyuch: profil, Imeyl: IMEYL, Ime: "Проба О'Нова", Kod: true });

      const z = (s) => s.exec('SELECT n, profil, koga / 1000 AS koga, kakvo, podrobno FROM zhurnal ORDER BY n').toArray();
      const ochakvano = z(sql);
      await sObekt('vtori', async (v, sql2) => {
        await v.baza.gotova();
        expect([v.poImeyl(IMEYL), v.svarzaniyat(klyuch), v.svarzanaUsluga(profil, 'portal'), v.imaVtori(profil), v.baza.chakat()]).toEqual([profil, profil, true, true, 0]);
        expect(z(sql2)).toEqual(ochakvano);
      });
    } finally {
      for (const t of ['vtori', 'identichnosti', 'uslugi', 'zhurnal', 'profili']) sql.exec(`DELETE FROM ${t}`);
      sql.exec('UPDATE opashka SET opit = 1');
      await p.baza.prati();
    }
  });
  expect(broy(await vSayta())).toEqual(PRAZNO);
});

test('приложението няма достъп до сайта на портала', async () => {
  await expect(graph.zayavka('GET', '/sites/bulmaileu.sharepoint.com:/sites/buladmin?$select=id')).rejects.toMatchObject({ status: 403 });
});

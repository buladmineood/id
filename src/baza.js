// Базата на id е в SharePoint. Тук, в Durable Object, стои работното ѝ копие: входът не чака SharePoint и работи и без него.
// Тригери отбелязват всеки променен ред в опашка в същата транзакция, затова запис не може да се пропусне.
// В SharePoint не отиват пароли, сесии, връзки, кодове и ключове. Поправка направо в списък не сменя профила:
// иначе всеки с достъп до сайта би могъл да впише своя имейл в чужд профил.
import opis from '../sharepoint/spisatsi.json';
import { Graph, GreshkaGraph } from './graph.js';
import { novaTayna } from './vtori.js';

const PAKET = 20;
const data = (ms) => new Date(ms).toISOString();
const uspeh = (r) => r.status >= 200 && r.status < 300;

/** За всеки списък: редът от работното копие като колони, и обратно при възстановяване. */
const SPISATSI = {
  profili: {
    koloni(sql, k) {
      const [r] = sql.exec('SELECT p.imeyl, p.ime, p.sazdaden, v.ot AS kod FROM profili p LEFT JOIN vtori v ON v.profil = p.id WHERE p.id = ?', k).toArray();
      return r && { Imeyl: r.imeyl, Ime: r.ime, Sazdaden: data(r.sazdaden), Kod: r.kod !== null };
    },
    varni(sql, k, f) {
      sql.exec('INSERT INTO profili (id, imeyl, ime, sazdaden) VALUES (?, ?, ?, ?)', k, f.Imeyl, f.Ime ?? '', Date.parse(f.Sazdaden));
      // Тайната на кода не е в SharePoint. Профилът остава заключен с код, който никой няма: пощата сама не бива да го отвори.
      if (f.Kod) sql.exec('INSERT INTO vtori (profil, tayna, ot) VALUES (?, ?, ?)', k, novaTayna(), Date.now());
    },
  },
  identichnosti: {
    koloni(sql, k) {
      const [r] = sql.exec('SELECT profil FROM identichnosti WHERE klyuch = ?', k).toArray();
      return r && { Profil: r.profil, Dostavchik: k.split('|')[0] };
    },
    varni(sql, k, f) { sql.exec('INSERT INTO identichnosti VALUES (?, ?)', k, f.Profil); },
  },
  uslugi: {
    koloni(sql, k) {
      const [r] = sql.exec('SELECT * FROM uslugi WHERE profil = ? AND usluga = ?', ...k.split('|')).toArray();
      return r && { Profil: r.profil, Usluga: r.usluga, Ot: data(r.ot), Posledno: data(r.posledno) };
    },
    varni(sql, k, f) { sql.exec('INSERT INTO uslugi VALUES (?, ?, ?, ?)', ...k.split('|'), Date.parse(f.Ot), Date.parse(f.Posledno)); },
  },
  zhurnal: {
    koloni(sql, k) {
      const [r] = sql.exec('SELECT * FROM zhurnal WHERE n = ?', Number(k)).toArray();
      return r && { Profil: r.profil, Koga: data(r.koga), Kakvo: r.kakvo, Podrobno: r.podrobno };
    },
    varni(sql, k, f) { sql.exec('INSERT INTO zhurnal VALUES (?, ?, ?, ?, ?)', Number(k), f.Profil, Date.parse(f.Koga), f.Kakvo, f.Podrobno ?? ''); },
  },
};

// Коя промяна кой ред засяга. Новата парола не е тук: тя не излиза от Cloudflare.
const TRIGERI = [
  ['profili', 'INSERT', 'profili', 'NEW.id'], ['profili', 'UPDATE OF imeyl, ime', 'profili', 'NEW.id'], ['profili', 'DELETE', 'profili', 'OLD.id'],
  ['vtori', 'INSERT', 'profili', 'NEW.profil'], ['vtori', 'UPDATE OF ot', 'profili', 'NEW.profil'], ['vtori', 'DELETE', 'profili', 'OLD.profil'],
  ['identichnosti', 'INSERT', 'identichnosti', 'NEW.klyuch'], ['identichnosti', 'UPDATE', 'identichnosti', 'NEW.klyuch'], ['identichnosti', 'DELETE', 'identichnosti', 'OLD.klyuch'],
  ['uslugi', 'INSERT', 'uslugi', "NEW.profil || '|' || NEW.usluga"], ['uslugi', 'UPDATE', 'uslugi', "NEW.profil || '|' || NEW.usluga"], ['uslugi', 'DELETE', 'uslugi', "OLD.profil || '|' || OLD.usluga"],
  ['zhurnal', 'INSERT', 'zhurnal', 'NEW.n'], ['zhurnal', 'DELETE', 'zhurnal', 'OLD.n'],
];
/** Вика се, след като таблиците на профилите вече ги има. */
export function podgotvi(sql) {
  // `versiya` е случайна: ако редът се смени, докато се праща, той остава в опашката и тръгва пак.
  sql.exec(`
    CREATE TABLE IF NOT EXISTS opashka (spisak TEXT NOT NULL, klyuch TEXT NOT NULL, versiya INTEGER NOT NULL, opit INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (spisak, klyuch));
    CREATE TABLE IF NOT EXISTS redove (spisak TEXT NOT NULL, klyuch TEXT NOT NULL, nomer TEXT NOT NULL, PRIMARY KEY (spisak, klyuch));
  `);
  TRIGERI.forEach(([tablitsa, koga, spisak, klyuch], i) => sql.exec(`
    CREATE TRIGGER IF NOT EXISTS kam_sharepoint_${i} AFTER ${koga} ON ${tablitsa} BEGIN
      INSERT INTO opashka (spisak, klyuch, versiya) VALUES ('${spisak}', CAST(${klyuch} AS TEXT), abs(random() % 1000000000))
      ON CONFLICT (spisak, klyuch) DO UPDATE SET versiya = excluded.versiya;
    END;`));
}

export class Baza {
  #adresi = null; #zarezhda = null;
  constructor(storage, env) { this.storage = storage; this.sql = storage.sql; this.sayt = env.SP_SAYT; this.graph = new Graph(env); }

  async #vzemiAdresi() {
    if (this.#adresi) return this.#adresi;
    if (!this.sayt) throw new GreshkaGraph(0, 'липсва SP_SAYT', 'сайт');
    const poIme = new Map((await this.graph.vsichki(`/sites/${this.sayt}/lists?$select=id,displayName`)).map((x) => [x.displayName, x.id]));
    const lipsvat = opis.spisatsi.filter((x) => !poIme.has(x.ime)).map((x) => x.ime);
    if (lipsvat.length) throw new GreshkaGraph(404, `липсват списъци: ${lipsvat.join(', ')}`, 'сайт');
    return (this.#adresi = Object.fromEntries(opis.spisatsi.map((x) => [x.id, `/sites/${this.sayt}/lists/${poIme.get(x.ime)}/items`])));
  }
  #ima(q) { return this.sql.exec(`SELECT EXISTS (${q}) AS x`).one().x === 1; }
  chakat() { return this.sql.exec('SELECT COUNT(*) AS n FROM opashka').one().n; }

  // ---- първо отваряне и възстановяване
  /** Докато не се знае какво има в SharePoint, никой не влиза: иначе старите хора биха получили нови, празни профили. */
  gotova() {
    if (this.#ima("SELECT 1 FROM nastroyki WHERE ime = 'baza'")) return true;
    return (this.#zarezhda ??= this.#zaredi().finally(() => { this.#zarezhda = null; }));
  }
  async #zaredi() {
    const adresi = await this.#vzemiAdresi(), procheteno = [];
    for (const { id } of opis.spisatsi) procheteno.push([id, await this.graph.vsichki(`${adresi[id]}?$expand=fields&$top=1000`)]); // един по един: SharePoint ограничава едновременните заявки
    const imaTam = procheteno.some(([, r]) => r.length > 0), imaTuk = this.#ima('SELECT 1 FROM profili');
    if (imaTam && imaTuk) throw new Error('И в SharePoint, и в Cloudflare вече има профили. Нищо не е променено.');
    this.storage.transactionSync(() => {
      if (imaTam) {
        for (const [spisak, redove] of procheteno) {
          for (const { id, fields } of redove) {
            SPISATSI[spisak].varni(this.sql, fields.Klyuch, fields);
            this.sql.exec('INSERT INTO redove VALUES (?, ?, ?)', spisak, fields.Klyuch, String(id));
          }
        }
        this.sql.exec('DELETE FROM opashka'); // тригерите току-що отбелязаха същите редове
      }
      this.sql.exec("INSERT INTO nastroyki VALUES ('baza', '1')");
    });
    return true;
  }

  // ---- прехвърляне
  /** Прехвърля опашката. При грешка спира; останалото чака следващия опит. */
  async prati() {
    for (;;) {
      // Редовете с повече опити са накрая, за да не спре един развален ред останалите.
      const paket = this.sql.exec('SELECT o.spisak, o.klyuch, o.versiya, o.opit, r.nomer FROM opashka o LEFT JOIN redove r ON r.spisak = o.spisak AND r.klyuch = o.klyuch ORDER BY o.opit, o.rowid LIMIT ?', PAKET).toArray();
      if (paket.length === 0) return;
      const adresi = await this.#vzemiAdresi(), greshki = [];
      const koloni = (x) => SPISATSI[x.spisak].koloni(this.sql, x.klyuch) ?? null;
      const provaleno = (x, r, kade) => greshki.push(new GreshkaGraph(r.status, r.body?.error?.code ?? '', `${kade} ${x.spisak}`));
      this.storage.transactionSync(() => { for (const x of paket) this.sql.exec('UPDATE opashka SET opit = opit + 1 WHERE spisak = ? AND klyuch = ?', x.spisak, x.klyuch); });

      // Ако отговор се е изгубил, редът може вече да е записан. Затова при втори опит и при изтриване първо се търси.
      const tarsi = paket.filter((x) => !x.nomer && (x.opit > 0 || !koloni(x)));
      const namereni = await this.graph.paket(tarsi.map((x) => ({ metod: 'GET', pat: `${adresi[x.spisak]}?$select=id&$filter=${encodeURIComponent(`fields/Klyuch eq '${x.klyuch.replaceAll("'", "''")}'`)}` })));
      const neyasni = new Set();
      namereni.forEach((r, i) => {
        if (uspeh(r)) tarsi[i].nomer = r.body.value[0]?.id ?? null;
        else { neyasni.add(tarsi[i]); provaleno(tarsi[i], r, 'търсене'); }
      });

      const zayavki = [];
      for (const x of paket) {
        if (neyasni.has(x)) continue;
        const f = koloni(x), a = adresi[x.spisak];
        if (f) zayavki.push({ x, ...(x.nomer ? { metod: 'PATCH', pat: `${a}/${x.nomer}/fields`, telo: f } : { metod: 'POST', pat: a, telo: { fields: { Klyuch: x.klyuch, ...f } } }) });
        else if (x.nomer) zayavki.push({ x, metod: 'DELETE', pat: `${a}/${x.nomer}` });
        else this.#gotovo(x, null);
      }
      (await this.graph.paket(zayavki)).forEach((r, i) => {
        const { x, metod } = zayavki[i];
        if (uspeh(r)) this.#gotovo(x, metod === 'DELETE' ? null : x.nomer ?? r.body.id);
        else if (metod === 'DELETE' && r.status === 404) this.#gotovo(x, null);
        else {
          if (r.status === 404) this.sql.exec('DELETE FROM redove WHERE spisak = ? AND klyuch = ?', x.spisak, x.klyuch); // изтрит на ръка: следващия път се създава наново
          provaleno(x, r, metod);
        }
      });
      if (greshki.length) throw greshki[0];
    }
  }
  #gotovo(x, nomer) {
    this.storage.transactionSync(() => {
      if (nomer) this.sql.exec('INSERT OR REPLACE INTO redove VALUES (?, ?, ?)', x.spisak, x.klyuch, String(nomer));
      else this.sql.exec('DELETE FROM redove WHERE spisak = ? AND klyuch = ?', x.spisak, x.klyuch);
      this.sql.exec('DELETE FROM opashka WHERE spisak = ? AND klyuch = ? AND versiya = ?', x.spisak, x.klyuch, x.versiya);
    });
  }
}

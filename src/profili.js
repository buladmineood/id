// Профилите: кой е човекът, с какво влиза, къде е влязъл и с кои услуги е свързан. Основата е от БулВход.
// Пазят се само отпечатъци на връзките, паролите, сесиите и кодовете. Ролите в услугите не са тук: всяка услуга ги решава сама.
// Профилът има собствен номер. Имейлът може да се смени някога, а услугите познават човека по номера.
import { DurableObject } from 'cloudflare:workers';
import { b64url, hash, slucheen } from './obshti.js';
import * as vtori from './vtori.js';
import { Baza, podgotvi } from './baza.js';

const MIN = 60_000, CHAS = 60 * MIN, DEN = 24 * CHAS;
export const SESIYA_MS = 12 * CHAS, ZAPOMNENA_MS = 30 * DEN; // обикновено и със „Запомнете това устройство“
const OTBELYAZVA_MS = 5 * MIN; // колко рядко се записва последното ползване
const VRAZKA_MS = { nov: DEN, vlizane: CHAS };
const VRAZKI_NA_CHAS = 5, VRAZKI_OT_MREZHA = 30, OPITI_PAROLA = 10, OPITI_OT_MREZHA = 60;
const ZHURNAL_MS = 365 * DEN;
const PRATI_SLED = 1_000, NAY_RYADKO = 15 * MIN; // кога редовете тръгват към SharePoint и най-дългата пауза след грешка
/** Същият ден след толкова месеца; 31 януари плюс месец е последният ден на февруари. */
const sMesetsi = (ms, broy) => { const d = new Date(ms), den = d.getUTCDate(); d.setUTCMonth(d.getUTCMonth() + broy); if (d.getUTCDate() !== den) d.setUTCDate(0); return d.getTime(); };
const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };

export class Profili extends DurableObject {
  #neuspeshni = 0; #pauzaDo = 0;
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS profili (id TEXT PRIMARY KEY, imeyl TEXT NOT NULL UNIQUE, ime TEXT NOT NULL DEFAULT '', parola TEXT, parolaOt INTEGER, sazdaden INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS vrazki (hash TEXT PRIMARY KEY, imeyl TEXT NOT NULL, do INTEGER NOT NULL, nachin TEXT NOT NULL, ime TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS vlizaniya (hash TEXT PRIMARY KEY, id TEXT NOT NULL, profil TEXT NOT NULL, nachin TEXT NOT NULL, ot INTEGER NOT NULL, do INTEGER NOT NULL, posledno INTEGER NOT NULL, ustroystvo TEXT NOT NULL, chakaKod INTEGER NOT NULL, sKod INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS vlizaniya_profil ON vlizaniya (profil);
      CREATE TABLE IF NOT EXISTS identichnosti (klyuch TEXT PRIMARY KEY, profil TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS chakashti (hash TEXT PRIMARY KEY, vid TEXT NOT NULL, danni TEXT NOT NULL, do INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS granitsi (klyuch TEXT PRIMARY KEY, broy INTEGER NOT NULL, do INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS vtori (profil TEXT PRIMARY KEY, tayna TEXT NOT NULL, ot INTEGER, broyach INTEGER NOT NULL DEFAULT 0, rezervni TEXT NOT NULL DEFAULT '[]');
      CREATE TABLE IF NOT EXISTS doverni (hash TEXT NOT NULL, profil TEXT NOT NULL, do INTEGER NOT NULL, PRIMARY KEY (hash, profil));
      CREATE TABLE IF NOT EXISTS uslugi (profil TEXT NOT NULL, usluga TEXT NOT NULL, ot INTEGER NOT NULL, posledno INTEGER NOT NULL, PRIMARY KEY (profil, usluga));
      CREATE TABLE IF NOT EXISTS zhurnal (n INTEGER PRIMARY KEY AUTOINCREMENT, profil TEXT NOT NULL, koga INTEGER NOT NULL, kakvo TEXT NOT NULL, podrobno TEXT NOT NULL DEFAULT '');
      CREATE INDEX IF NOT EXISTS zhurnal_profil ON zhurnal (profil, n);
      CREATE TABLE IF NOT EXISTS spreni (profil TEXT PRIMARY KEY, ot INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS ekip (imeyl TEXT PRIMARY KEY, rolya TEXT NOT NULL, ot INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS iskaniya (n INTEGER PRIMARY KEY AUTOINCREMENT, profil TEXT NOT NULL, vid TEXT NOT NULL, opisanie TEXT NOT NULL, ot INTEGER NOT NULL, srok INTEGER NOT NULL, udalzheno INTEGER NOT NULL DEFAULT 0, sastoyanie TEXT NOT NULL, kray INTEGER, belezhka TEXT NOT NULL DEFAULT '');
      CREATE TABLE IF NOT EXISTS nastroyki (ime TEXT PRIMARY KEY, stoynost TEXT NOT NULL);
    `);
    podgotvi(this.sql);
    this.baza = env.BAZA ? new Baza(ctx.storage, env) : null; // локално и в тестовете няма SharePoint
  }
  // ---- базата в SharePoint
  /** true, когато профилите са налице. Преди това id не бива да пуска никого. */
  async gotova() {
    if (!this.baza) return true;
    try { await this.baza.gotova(); } catch (g) { console.error('Базата в SharePoint не се отваря:', g?.message); return false; }
    if (this.baza.chakat()) await this.#nasrochi();
    return true;
  }
  /** Будилникът е един: остава по-ранният час, но не и преди края на паузата след грешка. */
  async #nasrochi() {
    if (!this.baza) return;
    const koga = Math.max(Date.now() + PRATI_SLED, this.#pauzaDo), ima = await this.ctx.storage.getAlarm();
    if (ima === null || ima > koga) await this.ctx.storage.setAlarm(koga);
  }
  async alarm() {
    if (!this.baza) return;
    try { await this.baza.gotova(); await this.baza.prati(); this.#neuspeshni = 0; this.#pauzaDo = 0; } catch (g) {
      // Записите са приети и стоят в опашката. Прехвърлят се, когато SharePoint отговори.
      console.error(`SharePoint: чакат ${this.baza.chakat()} реда.`, g?.message);
      this.#pauzaDo = Date.now() + Math.min(NAY_RYADKO, 30_000 * 2 ** this.#neuspeshni++);
      await this.ctx.storage.setAlarm(this.#pauzaDo);
    }
  }
  #edin(q, ...a) { return this.sql.exec(q, ...a).toArray()[0] ?? null; }
  #zapishi(profil, kakvo, podrobno = '') {
    this.sql.exec('INSERT INTO zhurnal (profil, koga, kakvo, podrobno) VALUES (?, ?, ?, ?)', profil, Date.now(), kakvo, podrobno);
    this.sql.exec('DELETE FROM zhurnal WHERE koga < ?', Date.now() - ZHURNAL_MS);
    this.ctx.waitUntil(this.#nasrochi());
  }

  // ---- ограничения
  /** Брои опит. false, когато са станали твърде много за периода. */
  dopuska(klyuch, nay, ms) {
    const sega = Date.now(), r = this.#edin('SELECT broy, do FROM granitsi WHERE klyuch = ?', klyuch);
    const broy = r && r.do > sega ? r.broy + 1 : 1;
    this.sql.exec('INSERT OR REPLACE INTO granitsi VALUES (?, ?, ?)', klyuch, broy, broy === 1 ? sega + ms : r.do);
    if (broy === 1) this.sql.exec('DELETE FROM granitsi WHERE do < ?', sega);
    return broy <= nay;
  }

  // ---- кратки записи: влизане отвън, заявка от услуга, код за услуга. `vid` не позволява едното да мине за другото.
  async zapomni(vid, danni, ms) {
    const t = slucheen(), h = await hash(t), sega = Date.now();
    this.sql.exec('DELETE FROM chakashti WHERE do < ?', sega);
    this.sql.exec('INSERT INTO chakashti VALUES (?, ?, ?, ?)', h, vid, JSON.stringify(danni), sega + ms);
    return t;
  }
  async pogledni(vid, t) {
    const r = this.#edin('SELECT danni FROM chakashti WHERE hash = ? AND vid = ? AND do > ?', await hash(String(t)), vid, Date.now());
    return r && JSON.parse(r.danni);
  }
  /** Взима се веднъж. */
  async vzemi(vid, t) {
    const [r] = this.sql.exec('DELETE FROM chakashti WHERE hash = ? AND vid = ? RETURNING danni, do', await hash(String(t)), vid).toArray();
    return r && r.do > Date.now() ? JSON.parse(r.danni) : null;
  }

  // ---- връзка по имейл
  /** Жетонът за писмото или null, ако са поискани твърде много. */
  async novaVrazka(imeyl, { ip = null, dokazan = false, nachin = 'vrazka', ime = '' } = {}) {
    const t = slucheen(), h = await hash(t), sega = Date.now();
    if (!dokazan && ((ip && !this.dopuska(`vrazka|${ip}`, VRAZKI_OT_MREZHA, CHAS)) || !this.dopuska(`vrazka|${imeyl}`, VRAZKI_NA_CHAS, CHAS))) return null;
    this.sql.exec('DELETE FROM vrazki WHERE do < ?', sega);
    this.sql.exec('INSERT INTO vrazki VALUES (?, ?, ?, ?, ?)', h, imeyl, sega + VRAZKA_MS[this.poImeyl(imeyl) ? 'vlizane' : 'nov'], nachin, ime);
    return t;
  }
  poImeyl(imeyl) { return this.#edin('SELECT id FROM profili WHERE imeyl = ?', imeyl)?.id ?? null; }
  /** Само поглежда: програмите, които проверяват връзките в пощата, не я изразходват. */
  async vizhVrazka(t) {
    const r = this.#edin('SELECT v.imeyl, v.ime, v.nachin, v.do, p.id, p.parola FROM vrazki v LEFT JOIN profili p ON p.imeyl = v.imeyl WHERE v.hash = ? AND v.do > ?', await hash(t), Date.now());
    return r && { imeyl: r.imeyl, ime: r.ime, nachin: r.nachin, do: r.do, nov: !r.id, imaParola: Boolean(r.parola) };
  }
  /** Изразходва връзката, при нужда създава профила и отваря сесия. */
  async otvoriVrazka(t, { ime = '', otpechatak = null, svarzhi = null, ...otkade } = {}) {
    const h = await hash(t), [r] = this.sql.exec('DELETE FROM vrazki WHERE hash = ? AND do > ? RETURNING imeyl, nachin, ime', h, Date.now()).toArray();
    if (!r) return null;
    this.sql.exec('DELETE FROM vrazki WHERE imeyl = ?', r.imeyl); // и по-старите писма спират да важат
    let profil = this.poImeyl(r.imeyl);
    if (!profil) {
      profil = crypto.randomUUID();
      this.sql.exec('INSERT INTO profili (id, imeyl, ime, sazdaden) VALUES (?, ?, ?, ?)', profil, r.imeyl, ime || r.ime, Date.now());
      this.#zapishi(profil, 'profil');
    }
    if (svarzhi?.imeyl === r.imeyl) this.svarzhi(svarzhi.klyuch, profil);
    const s = await this.sesiya(profil, r.nachin, otkade);
    // С включен код от телефона паролата се сменя чак след него: достъпът до пощата сам не стига.
    if (otpechatak && !s.chakaKod && !s.spryan) await this.smeniParola(profil, otpechatak, s.token);
    return s;
  }

  // ---- парола
  /** Записаният отпечатък за сравнение. `spryan`: твърде много опити, остава влизането с връзка по имейл. */
  zaParola(imeyl, ip) {
    if ((ip && !this.dopuska(`parola|${ip}`, OPITI_OT_MREZHA, 15 * MIN)) || !this.dopuska(`parola|${imeyl}`, OPITI_PAROLA, 15 * MIN)) return { spryan: true };
    const r = this.#edin('SELECT id, parola FROM profili WHERE imeyl = ?', imeyl);
    return { profil: r?.id ?? null, parola: r?.parola ?? null };
  }
  vernaParola(profil, imeyl, otkade) { this.sql.exec('DELETE FROM granitsi WHERE klyuch = ?', `parola|${imeyl}`); return this.sesiya(profil, 'parola', otkade); }
  /** Новата парола прекратява другите сесии. */
  async smeniParola(profil, otpechatak, token) {
    const h = await hash(token);
    this.ctx.storage.transactionSync(() => {
      this.sql.exec('UPDATE profili SET parola = ?, parolaOt = ? WHERE id = ?', otpechatak, Date.now(), profil);
      this.sql.exec('DELETE FROM vlizaniya WHERE profil = ? AND hash <> ?', profil, h);
      this.sql.exec('DELETE FROM doverni WHERE profil = ?', profil);
      this.#zapishi(profil, 'parola');
    });
  }

  // ---- Google и Microsoft
  svarzaniyat(klyuch) { return this.#edin('SELECT profil FROM identichnosti WHERE klyuch = ?', klyuch)?.profil ?? null; }
  svarzhi(klyuch, profil) { this.sql.exec('INSERT OR REPLACE INTO identichnosti VALUES (?, ?)', klyuch, profil); this.#zapishi(profil, 'svarzan', klyuch.split('|')[0]); }
  /** Без Google и Microsoft човекът влиза с парола или с връзка по имейл. */
  razvarzhi(profil, dostavchik) {
    if (this.sql.exec("DELETE FROM identichnosti WHERE profil = ? AND klyuch LIKE ? || '|%' RETURNING klyuch", profil, dostavchik).toArray().length) this.#zapishi(profil, 'razvarzan', dostavchik);
  }

  // ---- сесии
  spryan(profil) { return Boolean(this.#edin('SELECT 1 AS x FROM spreni WHERE profil = ?', profil)); }
  async sesiya(profil, nachin, { ustroystvo = '', klyuchUstroystvo = null, zapomni = false } = {}) {
    if (this.spryan(profil)) return { spryan: true, token: null, chakaKod: false };
    const token = slucheen(), ht = await hash(token), hu = klyuchUstroystvo && (await hash(klyuchUstroystvo)), sega = Date.now();
    const doveren = hu && this.#edin('SELECT 1 AS x FROM doverni WHERE hash = ? AND profil = ? AND do > ?', hu, profil, sega);
    const chakaKod = this.imaVtori(profil) && !doveren ? 1 : 0;
    this.sql.exec('DELETE FROM vlizaniya WHERE do < ?', sega);
    this.sql.exec('INSERT INTO vlizaniya (hash, id, profil, nachin, ot, do, posledno, ustroystvo, chakaKod) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', ht, slucheen().slice(0, 16), profil, nachin, sega, sega + (zapomni ? ZAPOMNENA_MS : SESIYA_MS), sega, String(ustroystvo).slice(0, 80), chakaKod);
    if (!chakaKod) this.#zapishi(profil, 'vlizane', ustroystvo);
    return { token, chakaKod: Boolean(chakaKod) };
  }
  async koy(token) {
    const h = await hash(token), sega = Date.now();
    const r = this.#edin('SELECT v.id AS sesiya, v.profil, v.nachin, v.ot, v.posledno, v.chakaKod, v.sKod, p.imeyl, p.ime, p.parola FROM vlizaniya v JOIN profili p ON p.id = v.profil WHERE v.hash = ? AND v.do > ?', h, sega);
    if (!r) return null;
    if (sega - r.posledno > OTBELYAZVA_MS) this.sql.exec('UPDATE vlizaniya SET posledno = ? WHERE hash = ?', sega, h);
    if (r.chakaKod) return { chakaKod: true, profil: r.profil };
    return { sesiya: r.sesiya, profil: r.profil, imeyl: r.imeyl, ime: r.ime, nachin: r.nachin, ot: r.ot, sKod: Boolean(r.sKod), imaParola: Boolean(r.parola) };
  }
  /** Излиза от едно устройство или от всички без текущото. */
  krayNaSesiya(profil, id, tekushta) {
    this.sql.exec(`DELETE FROM vlizaniya WHERE profil = ? AND ${id ? 'id = ?' : 'id <> ?'}`, profil, id ?? tekushta);
    if (!id) this.sql.exec('DELETE FROM doverni WHERE profil = ?', profil);
    this.#zapishi(profil, 'izlizane', id ? '' : 'vsichki');
  }
  async izlez(token) { this.sql.exec('DELETE FROM vlizaniya WHERE hash = ?', await hash(token)); }
  profil(id) {
    return {
      ...this.#edin('SELECT id, imeyl, ime, sazdaden, parolaOt FROM profili WHERE id = ?', id),
      vtori: this.imaVtori(id), rezervni: this.#rezervni(id).length,
      svarzani: [...new Set(this.sql.exec('SELECT klyuch FROM identichnosti WHERE profil = ?', id).toArray().map((r) => r.klyuch.split('|')[0]))],
      sesii: this.sql.exec('SELECT id, ustroystvo, nachin, ot, posledno, do FROM vlizaniya WHERE profil = ? AND do > ? AND chakaKod = 0 ORDER BY posledno DESC', id, Date.now()).toArray(),
      uslugi: this.sql.exec('SELECT usluga, ot, posledno FROM uslugi WHERE profil = ?', id).toArray(),
      iskaniya: this.sql.exec('SELECT n, vid, ot AS koga, srok, sastoyanie, kray FROM iskaniya WHERE profil = ? ORDER BY n DESC LIMIT 5', id).toArray(),
      zhurnal: this.sql.exec('SELECT koga, kakvo, podrobno FROM zhurnal WHERE profil = ? ORDER BY n DESC LIMIT 30', id).toArray(),
    };
  }
  async smeniIme(profil, ime) { this.sql.exec('UPDATE profili SET ime = ? WHERE id = ?', ime, profil); await this.#nasrochi(); }

  // ---- код от телефона
  imaVtori(profil) { return Boolean(this.#edin('SELECT 1 AS x FROM vtori WHERE profil = ? AND ot IS NOT NULL', profil)); }
  #rezervni(profil) { return JSON.parse(this.#edin('SELECT rezervni FROM vtori WHERE profil = ?', profil)?.rezervni ?? '[]'); }
  /** Новият ключ не работи, докато не бъде потвърден с код от него. */
  vtoriNachalo(profil, imeyl) {
    if (this.imaVtori(profil)) return { status: 422, greshka: 'Кодът от телефона вече е включен.' };
    const tayna = vtori.novaTayna();
    this.sql.exec('INSERT OR REPLACE INTO vtori (profil, tayna) VALUES (?, ?)', profil, tayna);
    return { tayna, adres: vtori.adres(imeyl, tayna) };
  }
  /** Верен ли е кодът. Всеки код се приема веднъж, а резервният се изразходва. */
  async #veren(profil, kod) {
    const r = this.#edin('SELECT tayna, rezervni FROM vtori WHERE profil = ?', profil), k = String(kod ?? '').toUpperCase().replace(/[\s-]/g, '');
    if (!r) return false;
    if (/^\d{6}$/.test(k)) {
      const b = await vtori.proveri(r.tayna, k, Date.now());
      return b !== null && this.sql.exec('UPDATE vtori SET broyach = ? WHERE profil = ? AND broyach < ? RETURNING 1 AS x', b, profil, b).toArray().length > 0;
    }
    const h = await hash(k), vsichki = JSON.parse(r.rezervni), ostavat = vsichki.filter((x) => x !== h);
    return ostavat.length < vsichki.length && this.sql.exec('UPDATE vtori SET rezervni = ? WHERE profil = ? AND rezervni = ? RETURNING 1 AS x', JSON.stringify(ostavat), profil, r.rezervni).toArray().length > 0;
  }
  async #kod(profil, kod) {
    if (!this.dopuska(`kod|${profil}`, 8, 15 * MIN)) return { status: 429, greshka: 'Твърде много опити. Изчакайте 15 минути.' };
    if (!(await this.#veren(profil, kod))) return { status: 422, greshka: 'Кодът не е верен. Проверете дали часът на телефона е точен и въведете новия код.' };
    this.sql.exec('DELETE FROM granitsi WHERE klyuch = ?', `kod|${profil}`);
    return null;
  }
  async vtoriPotvardi(profil, kod, token) {
    if (this.imaVtori(profil)) return { status: 422, greshka: 'Кодът от телефона вече е включен.' };
    const g = await this.#kod(profil, /^\d{6}$/.test(String(kod ?? '').replace(/\s/g, '')) ? kod : '');
    if (g) return g;
    const kodove = vtori.rezervni(), otpechatatsi = await Promise.all(kodove.map((x) => hash(x.replace('-', '')))), h = await hash(token);
    this.sql.exec('UPDATE vtori SET ot = ?, rezervni = ? WHERE profil = ?', Date.now(), JSON.stringify(otpechatatsi), profil);
    this.sql.exec('UPDATE vlizaniya SET sKod = 1 WHERE hash = ?', h);
    this.sql.exec('DELETE FROM vlizaniya WHERE profil = ? AND hash <> ?', profil, h); // другите устройства влизат отново, вече с код
    this.#zapishi(profil, 'kod', 'включен');
    return { kodove };
  }
  async vtoriSpri(profil, kod) {
    const g = await this.#kod(profil, kod);
    if (g) return g;
    this.sql.exec('DELETE FROM vtori WHERE profil = ?', profil);
    this.sql.exec('DELETE FROM doverni WHERE profil = ?', profil);
    this.#zapishi(profil, 'kod', 'изключен');
    return { ok: true };
  }
  /** Втората стъпка на влизането. */
  async vtoriKod(token, profil, kod, { zapomni = false, klyuchUstroystvo = null, ustroystvo = '' } = {}) {
    const g = await this.#kod(profil, kod);
    if (g) return g;
    this.sql.exec('UPDATE vlizaniya SET chakaKod = 0, sKod = 1 WHERE hash = ?', await hash(token));
    if (zapomni && klyuchUstroystvo) this.sql.exec('INSERT OR REPLACE INTO doverni VALUES (?, ?, ?)', await hash(klyuchUstroystvo), profil, Date.now() + ZAPOMNENA_MS);
    this.sql.exec('DELETE FROM doverni WHERE do < ?', Date.now());
    this.#zapishi(profil, 'vlizane', ustroystvo);
    return { ok: true };
  }

  // ---- администрацията. Кой има право, решава admin.js; тук всяко действие остава в журнала.
  sluzheben(profil, organizatsiya) { return Boolean(this.#edin('SELECT 1 AS x FROM identichnosti WHERE profil = ? AND klyuch LIKE ?', profil, `microsoft|${organizatsiya}|%`)); }
  /** Краткият ред за човек в списъците. */
  #hora(kade, ...a) { return this.sql.exec(`SELECT p.id, p.imeyl, p.ime, p.sazdaden, v.ot AS kod, s.ot AS spryan, (SELECT MAX(posledno) FROM vlizaniya WHERE profil = p.id) AS posledno FROM profili p LEFT JOIN vtori v ON v.profil = p.id LEFT JOIN spreni s ON s.profil = p.id ${kade}`, ...a).toArray(); }
  /** Без текст са последните 50 регистрирани. */
  adminHora(tekst) {
    if (!tekst) return { hora: this.#hora('ORDER BY p.sazdaden DESC LIMIT 50'), obshto: this.#edin('SELECT COUNT(*) AS x FROM profili').x };
    // LIKE в SQLite не свежда кирилицата до малки букви, затова имената се сравняват тук.
    const t = tekst.toLowerCase();
    return { hora: this.#hora('ORDER BY p.sazdaden DESC').filter((x) => [x.imeyl, x.ime.toLowerCase(), x.id].some((y) => y.includes(t))).slice(0, 50) };
  }
  adminChovek(admin, profil) {
    const [chovek] = this.#hora('WHERE p.id = ?', profil);
    if (!chovek) return { status: 404, greshka: 'Няма такъв профил.' };
    if (admin !== profil) this.#zapishi(admin, 'adminTarsi', profil);
    const { svarzani, sesii, uslugi, iskaniya, zhurnal } = this.profil(profil);
    return { ...chovek, svarzani, ustroystva: sesii.length, uslugi, iskaniya, zhurnal: zhurnal.filter((x) => !x.kakvo.startsWith('admin')) };
  }
  /** Маха кода и затваря всички сесии. Паролата остава. Връща имейла, до който отива писмото. */
  adminMahniKod(admin, profil, prichina) {
    const r = this.#edin('SELECT imeyl FROM profili WHERE id = ?', profil);
    if (!r || !this.imaVtori(profil)) return { status: 422, greshka: 'Този профил няма включен код от телефона.' };
    this.ctx.storage.transactionSync(() => {
      for (const t of ['vtori', 'doverni', 'vlizaniya']) this.sql.exec(`DELETE FROM ${t} WHERE profil = ?`, profil);
      this.#zapishi(profil, 'kodMahnat');
      this.#zapishi(admin, 'adminKod', `${profil}: ${prichina}`);
    });
    return { imeyl: r.imeyl };
  }
  /** Спреният профил не влиза никъде. Отворените услуги се затварят сами до 12 часа. */
  adminSpri(admin, profil, prichina, spri) {
    if (!this.#edin('SELECT 1 AS x FROM profili WHERE id = ?', profil)) return { status: 404, greshka: 'Няма такъв профил.' };
    if (this.spryan(profil) === spri) return { status: 422, greshka: spri ? 'Профилът вече е спрян.' : 'Профилът не е спрян.' };
    this.ctx.storage.transactionSync(() => {
      if (spri) { this.sql.exec('INSERT INTO spreni VALUES (?, ?)', profil, Date.now()); for (const t of ['doverni', 'vlizaniya']) this.sql.exec(`DELETE FROM ${t} WHERE profil = ?`, profil); } else this.sql.exec('DELETE FROM spreni WHERE profil = ?', profil);
      this.#zapishi(profil, spri ? 'spryan' : 'pusnat');
      this.#zapishi(admin, spri ? 'adminSpri' : 'adminPusni', `${profil}: ${prichina}`);
    });
    return { ok: true };
  }
  /** Какво е правил екипът. Подробностите започват с номера на чуждия профил. */
  adminZhurnal(broy = 200) {
    const redove = this.sql.exec("SELECT z.koga, z.kakvo, z.podrobno, p.ime, p.imeyl FROM zhurnal z LEFT JOIN profili p ON p.id = z.profil WHERE z.kakvo LIKE 'admin%' ORDER BY z.n DESC LIMIT ?", broy).toArray();
    return redove.map(({ podrobno, ime, imeyl, ...x }) => {
      const [, chiy, prichina] = /^([0-9a-f-]{36})(?:: (.*))?$/s.exec(podrobno) ?? [, null, podrobno], c = chiy && this.#edin('SELECT ime, imeyl FROM profili WHERE id = ?', chiy);
      return { ...x, koy: ime || imeyl || 'изтрит профил', profil: c ? chiy : null, chiy: c ? c.ime || c.imeyl : '', prichina: prichina ?? '' };
    });
  }
  adminTablo() {
    const sega = Date.now(), broy = (q, ...a) => this.#edin(q, ...a).x;
    return {
      hora: broy('SELECT COUNT(*) AS x FROM profili'), novi: broy('SELECT COUNT(*) AS x FROM profili WHERE sazdaden > ?', sega - 7 * DEN), sKod: broy('SELECT COUNT(*) AS x FROM vtori WHERE ot IS NOT NULL'),
      uslugi: this.adminUslugi(), iskaniya: this.adminIskaniya(true).slice(0, 5), zhurnal: this.adminZhurnal(5),
    };
  }
  adminUslugi() { return this.sql.exec('SELECT usluga, COUNT(*) AS hora, SUM(posledno > ?) AS aktivni, MAX(posledno) AS posledno FROM uslugi GROUP BY usluga', Date.now() - 30 * DEN).toArray(); }

  // ---- исканията за лични данни. Описанието стои само тук; в SharePoint отива ходът им, през журнала.
  /** Срокът тече от подаването, затова искането се записва, дори писмото до длъжностното лице да не тръгне. */
  iskane(profil, vid, opisanie = '', admin = null) {
    const sega = Date.now(), [{ n }] = this.sql.exec('INSERT INTO iskaniya (profil, vid, opisanie, ot, srok, sastoyanie) VALUES (?, ?, ?, ?, ?, ?) RETURNING n', profil, vid, opisanie, sega, sMesetsi(sega, 1), 'novo').toArray();
    this.#zapishi(profil, 'iskane', vid);
    if (admin) this.#zapishi(admin, 'adminNovo', `${profil}: искане ${n}`);
    return n;
  }
  otvoreniIskaniya() { return this.#edin("SELECT COUNT(*) AS x FROM iskaniya WHERE sastoyanie = 'novo'").x; }
  adminIskaniya(samoOtvoreni = false) {
    return this.sql.exec(`SELECT i.n, i.profil, i.vid, i.ot, i.srok, i.udalzheno, i.sastoyanie, i.kray, p.ime, p.imeyl FROM iskaniya i LEFT JOIN profili p ON p.id = i.profil ${samoOtvoreni ? "WHERE i.sastoyanie = 'novo'" : ''} ORDER BY i.sastoyanie <> 'novo', CASE WHEN i.sastoyanie = 'novo' THEN i.srok ELSE -i.kray END LIMIT 300`).toArray();
  }
  adminIskane(admin, n) {
    const r = this.#edin('SELECT i.*, p.ime, p.imeyl, p.sazdaden FROM iskaniya i JOIN profili p ON p.id = i.profil WHERE i.n = ?', n);
    if (!r) return { status: 404, greshka: 'Няма такова искане.' };
    this.#zapishi(admin, 'adminIskane', `${r.profil}: искане ${n}`);
    const { svarzani, uslugi } = this.profil(r.profil);
    return { ...r, svarzani, uslugi, vtori: this.imaVtori(r.profil), hod: this.adminZhurnal(500).filter((x) => x.profil === r.profil && !['adminIskane', 'adminObrabotvane'].includes(x.kakvo) && new RegExp(`^искане ${n}(?!\\d)`).test(x.prichina)) };
  }
  /** Какво пази id за човека по искане `n` и кой от екипа го е отварял. Останалото го дават услугите. */
  adminObrabotvane(admin, n) {
    const r = this.#edin('SELECT p.id, p.imeyl, p.ime, p.sazdaden, p.parolaOt FROM iskaniya i JOIN profili p ON p.id = i.profil WHERE i.n = ?', n);
    if (!r) return { status: 404, greshka: 'Няма такова искане.' };
    this.#zapishi(admin, 'adminObrabotvane', `${r.id}: искане ${n}`);
    const { svarzani, sesii, uslugi, iskaniya } = this.profil(r.id), redove = this.sql.exec("SELECT z.koga, z.kakvo, z.podrobno, z.profil, p.ime, p.imeyl FROM zhurnal z LEFT JOIN profili p ON p.id = z.profil WHERE (z.profil = ? AND z.kakvo NOT LIKE 'admin%') OR (z.kakvo LIKE 'admin%' AND substr(z.podrobno, 1, 36) = ?) ORDER BY z.n DESC", r.id, r.id).toArray();
    return {
      chovek: { profil: r.id, imeyl: r.imeyl },
      tuk: {
        danni: { ime: r.ime, imeyl: r.imeyl, sazdaden: r.sazdaden, parola: r.parolaOt !== null, kod: this.imaVtori(r.id), svarzani, uslugi, ustroystva: sesii.map((x) => x.ustroystvo), iskaniya: iskaniya.length },
        zapisi: redove.map((z) => { const ekip = z.kakvo.startsWith('admin'); return { koga: new Date(z.koga).toISOString(), kade: 'Общ профил', koy: ekip ? z.ime || z.imeyl || 'изтрит профил' : r.ime || r.imeyl, kakvo: [z.kakvo, ekip ? z.podrobno.slice(38) : z.podrobno], ekip }; }),
      },
    };
  }
  /** `kak`: izpalneno, otkazano или udalzheno. Удължава се веднъж, с два месеца, както е по чл. 12 от GDPR. */
  adminReshi(admin, n, kak, belezhka) {
    const r = this.#edin('SELECT i.*, p.imeyl FROM iskaniya i JOIN profili p ON p.id = i.profil WHERE i.n = ?', n);
    if (!r) return { status: 404, greshka: 'Няма такова искане.' };
    if (r.sastoyanie !== 'novo') return { status: 422, greshka: 'Искането вече е приключено.' };
    if (kak === 'udalzheno' && r.udalzheno) return { status: 422, greshka: 'Срокът вече е удължаван. Повече не може.' };
    const srok = kak === 'udalzheno' ? sMesetsi(r.ot, 3) : r.srok;
    if (kak === 'udalzheno') this.sql.exec('UPDATE iskaniya SET udalzheno = 1, srok = ?, belezhka = ? WHERE n = ?', srok, belezhka, n);
    else this.sql.exec('UPDATE iskaniya SET sastoyanie = ?, kray = ?, belezhka = ? WHERE n = ?', kak, Date.now(), belezhka, n);
    this.#zapishi(r.profil, 'iskaneOtgovor', kak);
    this.#zapishi(admin, { izpalneno: 'adminIzpalni', otkazano: 'adminOtkazhi', udalzheno: 'adminUdalzhi' }[kak], `${r.profil}: искане ${n}`);
    return { imeyl: r.imeyl, vid: r.vid, srok };
  }

  // ---- екипът. Хората от ADMINI не са тук: те са управители и не може да бъдат махнати от екрана.
  rolya(imeyl) { return this.#edin('SELECT rolya FROM ekip WHERE imeyl = ?', imeyl)?.rolya ?? null; }
  ekip(postoyanni) {
    const dobaveni = this.sql.exec('SELECT imeyl, rolya FROM ekip ORDER BY ot').toArray();
    return [...postoyanni.map((imeyl) => ({ imeyl, rolya: 'upravitel', postoyanen: true })), ...dobaveni].map((x) => { const [c] = this.#hora('WHERE p.imeyl = ?', x.imeyl); return { ...x, ime: c?.ime ?? '', posledno: c?.posledno ?? null, kod: Boolean(c?.kod) }; });
  }
  ekipZaday(admin, imeyl, rolya) {
    if (rolya) this.sql.exec('INSERT INTO ekip VALUES (?, ?, ?) ON CONFLICT (imeyl) DO UPDATE SET rolya = excluded.rolya', imeyl, rolya, Date.now()); else this.sql.exec('DELETE FROM ekip WHERE imeyl = ?', imeyl);
    this.#zapishi(admin, 'adminEkip', `${imeyl.slice(0, 200)}: ${rolya ?? 'без достъп'}`);
    return { ok: true };
  }

  // ---- услугите
  svarzanaUsluga(profil, usluga) { return Boolean(this.#edin('SELECT 1 AS x FROM uslugi WHERE profil = ? AND usluga = ?', profil, usluga)); }
  vlizaVUsluga(profil, usluga) {
    const sega = Date.now(), nova = !this.svarzanaUsluga(profil, usluga);
    this.sql.exec('INSERT INTO uslugi VALUES (?, ?, ?, ?) ON CONFLICT (profil, usluga) DO UPDATE SET posledno = excluded.posledno', profil, usluga, sega, sega);
    this.#zapishi(profil, nova ? 'novaUsluga' : 'usluga', usluga);
  }

  // ---- ключът, с който id подписва потвържденията за услугите. Създава се веднъж и не напуска обекта.
  async #klyuch() {
    const ima = () => this.#edin("SELECT stoynost FROM nastroyki WHERE ime = 'podpis'");
    if (!ima()) {
      const { privateKey } = await crypto.subtle.generateKey({ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify']);
      this.sql.exec("INSERT OR IGNORE INTO nastroyki VALUES ('podpis', ?)", JSON.stringify({ kid: slucheen().slice(0, 16), jwk: await crypto.subtle.exportKey('jwk', privateKey) }));
    }
    return JSON.parse(ima().stoynost);
  }
  async yavniKlyuchove() { const { kid, jwk } = await this.#klyuch(); return { keys: [{ kty: 'RSA', use: 'sig', alg: 'RS256', kid, n: jwk.n, e: jwk.e }] }; }
  async podpishi(danni) {
    const { kid, jwk } = await this.#klyuch(), klyuch = await crypto.subtle.importKey('jwk', jwk, RSA, false, ['sign']);
    const t = [{ alg: 'RS256', typ: 'JWT', kid }, danni].map((x) => b64url(JSON.stringify(x))).join('.');
    return `${t}.${b64url(await crypto.subtle.sign(RSA, klyuch, new TextEncoder().encode(t)))}`;
  }
}

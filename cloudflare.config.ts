import { bindings, defineConfig, exports, triggers } from "cf/config";

// PRIMER показва връзките от писмата на екрана и важи само локално.
// Празно OTVOREN затваря публикуваната версия за хората.
export default defineConfig(({ mode }) => ({
  accountId: "936eef401ba0c57af7ed70b06505bf6e", // профилът в Cloudflare, в който е buladmin.eu
  worker: {
    name: "buladmin-id",
    compatibilityDate: "2026-12-17",
    compatibilityFlags: ["nodejs_compat"], // scrypt за паролите
    entrypoint: "./src/index.js",
    observability: { enabled: true, logs: { enabled: true } },
    assets: { runWorkerFirst: true, notFoundHandling: "404-page" }, // и страниците минават през Worker-а: той праща http към https
    env: {
      STRANITSI: bindings.assets(),
      PRIMER: bindings.text(mode === "production" ? "" : "1"),
      OTVOREN: bindings.text("1"),
      OBSHT_DOMEYN: bindings.text(mode === "production" ? "buladmin.eu" : ""),
      PORTAL_ADRES: bindings.text(mode === "production" ? "https://portal.buladmin.eu" : "http://localhost:8788"),
      CLOUD_ADRES: bindings.text(mode === "production" ? "https://cloud.buladmin.eu" : "http://localhost:8789"),
      BOOKING_ADRES: bindings.text(mode === "production" ? "https://booking.buladmin.eu" : "http://localhost:8791"),
      CALL_ADRES: bindings.text(mode === "production" ? "https://call.buladmin.eu" : "http://localhost:8792"),
      SUPPORT_ADRES: bindings.text(mode === "production" ? "https://support.buladmin.eu" : "http://localhost:8793"),
      USLUGA_SUPPORT_TAYNA: mode === "production" ? bindings.secret() : bindings.text("samo-za-lokalna-proba"),
      USLUGA_CALL_TAYNA: mode === "production" ? bindings.secret() : bindings.text("samo-za-lokalna-proba"),
      USLUGA_BOOKING_TAYNA: mode === "production" ? bindings.secret() : bindings.text("samo-za-lokalna-proba"),
      USLUGA_CLOUD_TAYNA: mode === "production" ? bindings.secret() : bindings.text("samo-za-lokalna-proba"),
      USLUGA_PORTAL_TAYNA: mode === "production" ? bindings.secret() : bindings.text("samo-za-lokalna-proba"),
      // Кой влиза в /admin/: служебни имейли, със запетая. Локално е измисленият човек от Microsoft.
      ADMINI: mode === "production" ? bindings.secret() : bindings.text("maria@firma.example.com"),
      PODATEL: bindings.text("no-reply@buladmin.eu"),
      DLZD: bindings.text("dpo@buladmin.eu"), // тук отиват исканията за лични данни
      // Входът с Google и Microsoft. Локално е с измислени хора, освен при npm run dev:istinski.
      ...((mode === "production" || process.env.ISTINSKI_VHOD) && {
        GOOGLE_KLIENT: bindings.secret(), GOOGLE_TAYNA: bindings.secret(),
        MS_KLIENT: bindings.secret(), MS_KLYUCH: bindings.secret(), MS_SERTIFIKAT: bindings.secret(), // от sharepoint/vlizane.ps1
      }),
      // Базата в SharePoint. Локално е изключена, за да не стигат измислени хора до истинските списъци.
      BAZA: bindings.text(mode === "production" ? "1" : ""),
      // Справката по искане за лични данни идва от самите услуги, през вътрешни връзки. Локално е с измислени данни.
      ...(mode === "production" && {
        LD_PORTAL: bindings.worker({ worker: "buladmin-portal-api", exportName: "LichniDanni" }),
        LD_CLOUD: bindings.worker({ worker: "buladmin-cloud-api", exportName: "LichniDanni" }),
        LD_BOOKING: bindings.worker({ worker: "buladmin-booking", exportName: "LichniDanni" }),
        LD_CALL: bindings.worker({ worker: "buladmin-call", exportName: "LichniDanni" }),
        LD_SUPPORT: bindings.worker({ worker: "buladmin-support", exportName: "LichniDanni" }),
        LD_BULVHOD: bindings.worker({ worker: "bulvhod", exportName: "LichniDanni" }),
      }),
      // Записва ги sharepoint/nastroy.ps1 в .dev.vars.
      ...(mode === "production" && {
        SP_TENANT: bindings.secret(), SP_KLIENT: bindings.secret(), SP_KLYUCH: bindings.secret(), SP_SERTIFIKAT: bindings.secret(), SP_SAYT: bindings.secret(),
      }),
    },
    // Маршрут, както при портала: DNS записът на id.buladmin.eu остава, а Worker-ът отговаря вместо него.
    ...(mode === "production" && { triggers: [triggers.fetch({ pattern: "id.buladmin.eu/*", zone: "buladmin.eu" })] }),
    workersDev: false,
    previewUrls: false,
    exports: {
      Profili: exports.durableObject({ storage: "sqlite" }),
      Parolnik: exports.durableObject({ storage: "sqlite" }),
    },
  },
}));

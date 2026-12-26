import { bindings, defineConfig, exports } from "cf/config";

// Прототип: няма домейн и не се публикува. PRIMER показва връзките от писмата на екрана и важи само локално.
// Празно OTVOREN затваря публикуваната версия, докато няма писма, условия и политика за лични данни.
export default defineConfig(({ mode }) => ({
  worker: {
    name: "buladmin-id",
    compatibilityDate: "2026-12-17",
    compatibilityFlags: ["nodejs_compat"], // scrypt за паролите
    entrypoint: "./src/index.js",
    observability: { enabled: true, logs: { enabled: true } },
    assets: { runWorkerFirst: ["/api/*", "/oauth/*", "/.well-known/*"], notFoundHandling: "404-page" },
    env: {
      PRIMER: bindings.text(mode === "production" ? "" : "1"),
      OTVOREN: bindings.text(""),
      OBSHT_DOMEYN: bindings.text(mode === "production" ? "buladmin.eu" : ""),
      PORTAL_ADRES: bindings.text(mode === "production" ? "https://portal.buladmin.eu" : "http://localhost:8788"),
      USLUGA_PORTAL_TAYNA: mode === "production" ? bindings.secret() : bindings.text("samo-za-lokalna-proba"),
      // Кой влиза в /admin/: служебни имейли, със запетая. Локално е измисленият човек от Microsoft.
      ADMINI: mode === "production" ? bindings.secret() : bindings.text("maria@firma.example.com"),
      PODATEL: bindings.text("no-reply@buladmin.eu"),
      // Входът с Google и Microsoft. Локално е с измислени хора, освен при npm run dev:istinski.
      ...((mode === "production" || process.env.ISTINSKI_VHOD) && {
        GOOGLE_KLIENT: bindings.secret(), GOOGLE_TAYNA: bindings.secret(),
        MS_KLIENT: bindings.secret(), MS_KLYUCH: bindings.secret(), MS_SERTIFIKAT: bindings.secret(), // от sharepoint/vlizane.ps1
      }),
      // Базата в SharePoint. Локално е изключена, за да не стигат измислени хора до истинските списъци.
      BAZA: bindings.text(mode === "production" ? "1" : ""),
      // Записва ги sharepoint/nastroy.ps1 в .dev.vars.
      ...(mode === "production" && {
        SP_TENANT: bindings.secret(), SP_KLIENT: bindings.secret(), SP_KLYUCH: bindings.secret(), SP_SERTIFIKAT: bindings.secret(), SP_SAYT: bindings.secret(),
      }),
    },
    exports: {
      Profili: exports.durableObject({ storage: "sqlite" }),
      Parolnik: exports.durableObject({ storage: "sqlite" }),
    },
  },
}));

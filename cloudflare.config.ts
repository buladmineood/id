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
    },
    exports: {
      Profili: exports.durableObject({ storage: "sqlite" }),
      Parolnik: exports.durableObject({ storage: "sqlite" }),
    },
  },
}));

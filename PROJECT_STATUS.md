# Stav projektu SketchDuel

- ✅ Node.js, Express, Socket.IO, moduly v `src/` a `public/js/`; bez DB a frameworků.
- ✅ Server `0.0.0.0:3000`; health `/health/live`, `/health/ready` = 200.
- ✅ Místnosti v paměti, 6 znaků, 2–6 hráčů, čekárna, připravenost.
- ✅ Server řídí kolo, slovo jen kreslíř, body, konec kola/hry, čisté časovače.
- ✅ `draw:*`: dávky bodů, normalizované souřadnice, guma, clear, sync; server ověřuje práva i data.
- ✅ Canvas a tmavé responzivní UI: lobby, čekárna, hra, výsledky; bez knihoven.
- ✅ Testy: `npm test` 15/15 vč. 3 hráčů, kreslení a kontroly obrazovek.
- ✅ Docker: `Dockerfile` (node:22-alpine, USER node, exec CMD, healthcheck), `compose.yaml`, `.dockerignore`.
- ✅ README.md: Docker i lokální běh, pravidla hry, health endpointy.
- ✅ Ověřeno: `npm ci --omit=dev`, YAML, health, Socket.IO přes LAN IP, SIGTERM, `npm test` 15/15.
- ⚠️ Docker CLI zde není nainstalován – `docker compose up --build` nešlo v tomto prostředí spustit.
- ✅ Server po ověření zastaven.
- ⏳ Zbývá: Kubernetes (ClusterIP + Ingress).

Poslední aktualizace: 2026-11-29

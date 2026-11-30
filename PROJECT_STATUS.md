# Stav projektu SketchDuel

- ✅ Node.js, Express, Socket.IO, moduly v `src/` a `public/js/`; bez DB a frameworků.
- ✅ Server `0.0.0.0:3000`; health `/health/live`, `/health/ready` = 200.
- ✅ Místnosti v paměti, 6 znaků, 2–6 hráčů, čekárna, připravenost.
- ✅ Server řídí kolo, slovo jen kreslíř, body, konec kola/hry, čisté časovače.
- ✅ `draw:*`: dávky bodů, normalizované souřadnice, guma, clear, sync; server ověřuje práva i data.
- ✅ Světlý cartoon design: krémové pozadí, pastelové barvy, zaoblené karty, stíny a ilustrace.
- ✅ Nové UI: hlavní nabídka, náhled přihlášení/registrace, čekárna, hra, nástroje, chat, hráči, výsledky.
- ✅ Kreslicí plocha zůstává čistá a bílá; responzivní rozvržení a jemné animace.
- ✅ Zachovány všechny Socket.IO události a herní handlery; backend beze změn.
- ✅ Testy: `npm test` 15/15; Socket.IO hra (vytvoření, připravenost, start, tah, tip, clear) ověřena.
- ✅ Statické soubory a health endpointy 200; auth náhled ověřen (open/taby/zavření/Escape).
- ✅ Docker: `node:22-alpine`, uživatel `node`, healthcheck, `compose.yaml` na 0.0.0.0:3000.
- ⏳ Zbývá: Kubernetes (ClusterIP + Ingress).

Poslední aktualizace: 2026-11-30

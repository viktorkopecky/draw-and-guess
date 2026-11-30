# Stav projektu SketchDuel

- ✅ Node.js, Express, Socket.IO, moduly v `src/` a `public/js/`; bez DB a frameworků.
- ✅ Server `0.0.0.0:3000`; health `/health/live`, `/health/ready` = 200.
- ✅ Místnosti v paměti, 6 znaků, 2–6 hráčů, čekárna, připravenost.
- ✅ Nastavení hry: délka kola 30–180 s (výchozí 60) a 1–5 kol na hráče (výchozí 2).
- ✅ Nastavení mění jen zakladatel před startem; server validuje, synchronizuje a zamyká.
- ✅ Server řídí kolo, slovo jen kreslíř, body, konec kola/hry, čisté časovače.
- ✅ Pořadí kreslení se opakuje, takže každý hráč kreslí zvolený počet kol.
- ✅ `draw:*`: dávky bodů, normalizované souřadnice, guma, clear, sync; server ověřuje práva i data.
- ✅ Světlý cartoon design: krémové pozadí, pastelové barvy, zaoblené karty, stíny a ilustrace.
- ✅ UI: hlavní nabídka, náhled přihlášení/registrace, čekárna s nastavením, hra, nástroje, chat, výsledky.
- ✅ Kreslicí plocha zůstává čistá a bílá; responzivní rozvržení a jemné animace.
- ✅ Zachovány všechny Socket.IO události a herní handlery.
- ✅ Testy: `npm test` 26/26; Socket.IO ověřeno (kolo, tip, kreslení, synchronizace nastavení, oprávnění, zámek).
- ✅ Docker: `node:22-alpine`, uživatel `node`, healthcheck, `compose.yaml` na 0.0.0.0:3000.
- ⏳ Zbývá: Kubernetes (ClusterIP + Ingress).

Poslední aktualizace: 2026-11-30

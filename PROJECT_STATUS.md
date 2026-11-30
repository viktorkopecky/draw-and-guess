# Stav projektu SketchDuel

- ✅ Node.js, Express, Socket.IO, moduly v `src/` a `public/js/`; bez DB a frameworků.
- ✅ Server `0.0.0.0:3000`; health `/health/live`, `/health/ready` = 200.
- ✅ Místnosti v paměti, 6 znaků, 2–6 hráčů, čekárna, připravenost.
- ✅ Nastavení hry: délka kola 30–180 s (výchozí 60) a 1–5 kol na hráče (výchozí 2).
- ✅ Nastavení mění jen zakladatel před startem; server validuje, synchronizuje a zamyká.
- ✅ Server řídí kolo, slovo jen kreslíř, body, konec kola/hry, čisté časovače; nová hra resetuje skóre jen v dané místnosti.
- ✅ Nápovědy: po 1/3 a 2/3 času kola se náhodně odhalí jedno písmeno; masku řídí server a celé slovo neprozradí.
- ✅ Pořadí kreslení se opakuje, takže každý hráč kreslí zvolený počet kol.
- ✅ `draw:*`: dávky bodů, normalizované souřadnice, guma, clear, sync; server ověřuje práva i data.
- ✅ Světlý cartoon design: krémové pozadí, pastelové barvy, zaoblené karty, stíny a ilustrace.
- ✅ UI: hlavní nabídka, náhled přihlášení/registrace, čekárna s nastavením, hra, nástroje, chat, výsledky.
- ✅ Kreslicí plocha zůstává čistá a bílá; responzivní rozvržení a jemné animace.
- ✅ Zachovány Socket.IO události; klient počítá čas z `endsAt` a překresluje jen změněné části.
- ✅ Testy: `npm test` 38/38; Socket.IO ověřeno (kolo, tip, kreslení, nápovědy, nastavení, skóre, oprávnění, zámek, 6 hráčů).
- ✅ Docker: `node:22-alpine`, uživatel `node`, healthcheck, `compose.yaml` na 0.0.0.0:3000.
- ⏳ Zbývá: Kubernetes (ClusterIP + Ingress).

Poslední aktualizace: 2026-11-30

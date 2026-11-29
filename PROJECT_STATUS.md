# Stav projektu SketchDuel

- ✅ Node.js, Express, Socket.IO, moduly v `src/` a `public/js/`; bez DB a frameworků.
- ✅ Server `0.0.0.0:3000`; `/health/live` a `/health/ready` = 200; Socket.IO klient dostupný.
- ✅ Místnosti v paměti, 6 znaků, 2–6 hráčů, čekárna, připravenost, žebříček.
- ✅ Server řídí kolo (60 s), slovo jen kreslíř, body +2/+1, konec kola a hry, čisté časovače.
- ✅ `draw:*` protokol: dávky bodů, normalizované souřadnice/tloušťka, guma, clear, sync.
- ✅ Server ověřuje kreslíře, aktivní kolo, barvu, body, tloušťku, velikost i frekvenci.
- ✅ Canvas: myš + dotyk, barva, tloušťka, guma, vymazání, DPI a responzivní velikost.
- ✅ Vymazání i nové kolo rozesílá server všem; historie tahů pro pozdějšího hráče.
- ✅ Testy: `npm test` 14/14 (3–4 hráči, odmítnutí cizího tahu, clear, validace).
- ✅ Health po poslední etapě 200; server po ověření zastaven.
- ⏳ Zbývá: Docker/Kubernetes (ClusterIP + Ingress).

Poslední aktualizace: 2026-11-29

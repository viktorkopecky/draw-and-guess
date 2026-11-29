# Stav projektu SketchDuel

- ✅ Node.js, Express, Socket.IO, moduly v `src/` a `public/js/`; bez DB a frameworků.
- ✅ Server `0.0.0.0:3000`; health `/health/live`, `/health/ready` = 200.
- ✅ Místnosti v paměti, 6 znaků, 2–6 hráčů, čekárna, připravenost.
- ✅ Server řídí kolo, slovo jen kreslíř, body, konec kola/hry, čisté časovače.
- ✅ `draw:*`: dávky bodů, normalizované souřadnice, guma, clear, sync; server ověřuje práva i data.
- ✅ Canvas: myš/dotek, paleta, tloušťka, guma, vymazání, DPI, responzivita.
- ✅ Dark UI: lobby, čekárna, hra (timer, slovo/maska, chat, hráči, skóre) a výsledky s vítězem.
- ✅ Kreslící hráč zvýrazněn, uhádnutí označeni; výsledky umožňují novou hru.
- ✅ Animace, přechody a textContent pro uživatelské texty; bez nových knihoven.
- ✅ Testy: `npm test` 15/15 vč. 3 hráčů a kontroly všech obrazovek; health 200.
- ✅ Server po ověření zastaven.
- ⏳ Zbývá: Docker/Kubernetes (ClusterIP + Ingress).

Poslední aktualizace: 2026-11-29

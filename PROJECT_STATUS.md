# Stav projektu SketchDuel

- ✅ Základ: Node.js, Express, Socket.IO, moduly v `src/` a `public/js/`.
- ✅ Server poslouchá na `0.0.0.0:3000`; health endpointy vracejí 200.
- ✅ Místnosti v paměti (`src/roomManager.js`), 6místný kód, kapacita 2–6 hráčů.
- ✅ Vytvoření a připojení místnosti, validace kódu, jména a duplicit (`src/validation.js`).
- ✅ Seznam hráčů s přezdívkami, připraveností a označením zakladatele.
- ✅ Start hry jen zakladatelem a jen při alespoň dvou připravených hráčích.
- ✅ Odpojení/odchod hráče, převod zakladatele, ukončení hry při poklesu pod 2 hráče.
- ✅ Každá místnost je samostatná Socket.IO room; server je autoritou pro stav.
- ✅ Klient: čekárna, místnost, tlačítka a chybové hlášky (`lobby.js`, `room.js`).
- ✅ Otestováno 3+ hráči: create/join/list/ready/start/full/duplicate/disconnect/abort.
- ✅ Syntaxe JS, index 200, health 200, log bez chyb; testovací server zastaven.
- ℹ️ Dohodnuté volby: 2 kola na hráče, ~100 slov, ClusterIP + Ingress.
- ⏳ Etapa 3: herní logika, slovo, body a časovač (`src/game.js`).
- ⏳ Etapa 4: kreslení přes Canvas a Docker/Kubernetes.

Poslední aktualizace: 2026-11-29

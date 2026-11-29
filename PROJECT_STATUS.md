# Stav projektu SketchDuel

- ✅ Základ: Node.js, Express, Socket.IO, moduly v `src/` a `public/js/`.
- ✅ Server na `0.0.0.0:3000`; health endpointy `/health/live` a `/health/ready` = 200.
- ✅ Místnosti v paměti, kód 6 znaků, 2–6 hráčů, čekárna a připravenost.
- ✅ Herní logika v `src/game.js` oddělená od Socket.IO handlerů.
- ✅ Slovník `src/words.js`: 120 unikátních českých slov.
- ✅ Kolo 60 s řídí server; pořadí kreslířů = pořadí v místnosti, 1 kolo na hráče.
- ✅ Slovo jen pro kreslíře (`word:assign`); ostatní vidí masku, ne tajné slovo.
- ✅ Body: hádající +2, kreslíř +1 za uhádnutí; opakované bodování odmítnuto.
- ✅ Konec kola po uhádnutí všemi nebo po čase, odhalení slova a výsledné pořadí.
- ✅ Přeskočení kola při odpojení kreslíře; ukončení hry při méně než 2 hráčích.
- ✅ Časovače se čistí při konci hry, návratu do čekárny i smazání místnosti.
- ✅ Klient zobrazuje kolo, čas, tipy, slovo kreslíře a žebříček.
- ✅ Testy: `npm test` 8/8, integrační test 3 hráčů, regrese multiplayeru; server zastaven.
- ℹ️ Pravidlo aktualizováno: každý hráč kreslí jednou; ClusterIP + Ingress.
- ⏳ Etapa 4: kreslení přes Canvas a Docker/Kubernetes.

Poslední aktualizace: 2026-11-29

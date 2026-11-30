# SketchDuel

Multiplayerová hra Draw & Guess v prohlížeči. Jeden hráč kreslí vytažené slovo, ostatní
je hádají v chatu a sbírají body. Server je autorita pro stav místnosti, slova, skóre
a časovač; klient jen zobrazuje data z Socket.IO.

## Rychlý start s Dockerem

```bash
docker compose up --build
```

Aplikace bude dostupná na <http://localhost:3000>. Ze jiného počítače ve stejné síti
použijte `http://<IP-adresa-hosta>:3000` (např. `http://192.168.1.20:3000`).

Zastavení:

```bash
docker compose down
```

Kontejner běží jako uživatel `node`, používá oficiální LTS image `node:22-alpine`,
nedělá žádné zápisy na disk a nemá žádné externí závislosti (žádná databáze ani Redis).
Signály `SIGTERM`/`SIGINT` jsou předávány přímo Node procesu. Healthcheck dotazuje
`/health/ready` pomocí vestavěného `fetch`.

## Jak hrát

1. Zadejte přezdívku a vytvořte místnost, nebo se připojte šestimístným kódem.
2. V čekárně zakladatel nastaví délku kola (30–180 s, výchozí 60 s) a počet kol
   na hráče (1–5, výchozí 2). Ostatní vidí zvolené hodnoty a změny se jim ihned
   synchronizují. Po startu se nastavení uzamkne.
3. Všichni se označí jako připravení; zakladatel spustí hru.
4. Kreslící hráč vidí slovo a nástroje (barva, tloušťka, guma, vymazání). Ostatní
   vidí masku slova; po první a druhé třetině času se jako nápověda náhodně odhalí
   jedno písmeno. Kresbu sledují v reálném čase a tipují do chatu. Zbývající čas
   si klient počítá lokálně z času ukončení kola, o konci kola rozhoduje server.
5. Každý hráč kreslí zvolený počet kol. Uhádnuvší dostává 2 body, kreslíř 1 bod.
6. Po posledním kole se zobrazí výsledky a zakladatel může připravit novou hru.

## Health endpointy

- `GET /health/live` – proces běží
- `GET /health/ready` – aplikace přijímá provoz

Oba vracejí `200` s JSON odpovědí.

## Struktura

- `server.js` – HTTP server, Express a Socket.IO
- `src/` – místnosti, herní logika a nápovědy, nastavení hry, validace, kreslení, healthcheck
- `public/` – HTML, CSS a vanilla JavaScript (lobby, místnost, canvas)
- `test/` – jednotkové a integrační testy (synchronizace hráčů i nastavení místnosti)

Stav místností je pouze v paměti jednoho procesu. Při restartu se hry ztratí
a pro správný provoz je třeba jedna instance (žádné sdílení stavu mezi procesy).

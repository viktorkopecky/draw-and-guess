# SketchDuel – trvalá pravidla projektu

- Technologie: Node.js, Express, Socket.IO, HTML/CSS a vanilla JavaScript. Žádný React, TypeScript ani databáze.
- Server je autorita pro stav hry, skóre a časovač; klient jen zobrazuje data přijatá ze serveru.
- Stav místností je v paměti jednoho serveru; žádné externí úložiště.
- Kód děl do malých modulů: `server.js`, `src/*.js`, `public/js/*.js`. Vyhni se jednomu velkému souboru.
- Nové funkce přidávej po etapách a pokaždé je ověř (server + `/health/live`, `/health/ready`).
- Po každé etapě aktualizuj `PROJECT_STATUS.md` a udržuj ho stručný (max. 20 řádků).
- Zachovávej jednoduchý, čitelný kód bez zbytečných závislostí a souborů.

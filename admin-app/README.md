# Muthu Maligai Admin (React)

Separate React admin app. The customer website (`../index.html`) and the
original admin (`../admin.html`) are unchanged; this app talks to the same
Google Sheet / Apps Script backend with the same CRUD contract
(sheetIds gradual seeding + deletedIds tombstones).

## Rebuild

```bash
cd admin-app
npm install
npm run build
```

Build output is written to `../admin-react/` (Vite `base: './'`, relative
asset paths), which the existing Vercel static deploy serves at
`/admin-react/` with no build command. Commit/push the source (excluding
`node_modules/`, see `.gitignore`) plus the `admin-react/` build output.

`src/data.js` (API_URL, 80-product STARTER, CATS) was extracted
programmatically from `../admin.html` — re-extract if the starter
catalogue ever changes there.

# Muthu Maligai — One Stop Shop for All Your Daily Needs

Full-stack catalogue app for **Muthu Maligai**, TMS Complex, Near SBI, Dindigul Road,
Manapparai, Tamil Nadu 621306. Built by **DMS (Digital Marketing Service & Academy)**.

Customers browse grocery and kids products Flipkart-style, check availability and ratings,
and add products to **My Shopping List** to remember and buy easily at the shop.
There is **no online ordering, checkout or payment, and no prices are shown** — by design.

## Live links

| Stack | URL | Backend |
|---|---|---|
| Vercel (main) | https://muthu-maligai.vercel.app | Google Sheet + Apps Script API |
| Cloudflare (full stack) | https://muthu-maligai.pages.dev | Cloudflare Pages Functions + D1 database |

Admin: `/admin.html` and React admin `/admin-react/` on both stacks (owner password required).

## Full stack architecture

### 1. Vercel + Google Sheet stack
- **Frontend:** static HTML/CSS/JS (`index.html`), installable PWA (`manifest.webmanifest`, `sw.js`)
- **Admin:** `admin.html` + React admin (`admin-app/` source, built to `admin-react/`)
- **Backend API:** Google Apps Script web app (`apps-script/Code.gs`)
- **Database:** Google Sheet — tabs `Products`, `Users`, `Lists`, `Deleted`
- **Deploy:** push to GitHub `main` → Vercel auto-deploys

### 2. Cloudflare full stack (₹0 free tier)
- **Frontend:** Cloudflare Pages
- **Backend API:** Pages Functions Worker (`_worker.js`)
- **Database:** Cloudflare D1 (SQLite), binding `DB`, database `muthu-maligai-db`
- **Free-limit optimisations:**
  - Product API responses cached 5 minutes (Cache API, `cache-control: public, max-age=300`);
    cache purged after admin product changes. 1,000 customers in 5 minutes = 1 database read.
  - Pagination: `GET /api?page=1&limit=30` → 30 products per page with `total` / `totalPages`;
    shopfront loads the first page, then the rest in the background.
- **Deploy:** upload the full-stack ZIP in Cloudflare dashboard →
  Workers & Pages → `muthu-maligai` → Create deployment

## Features

- Flipkart-style browsing: search with suggestions (English + Tamil), category pages
  (Rice, Flours, Pulses, Oils, Spices, Snacks, Tea & Coffee, Breakfast, Cleaning,
  Personal Care, Car Toys, Soft Toys, Educational, School, Baby Care), Deals, Best Sellers,
  Top Rated, Kids Zone, Recently Viewed, filters/sort, product detail pages
- Every product: **Available / Out of Stock**, two-line description, rating, branded pack image,
  English + Tamil name
- **My Shopping List:** weight selector (250g/500g/1kg/5kg/1 Pack), search popup inside My List,
  custom item box, Repeat Previous List, clear-list reminder popup on every My List visit
- **Send List to Shop** on WhatsApp (customer presses Send), thank-you screen
- **Customer login:** Name + Phone only (no PIN/password); list saved in backend, synced across phones
- **Installable app (PWA):** link open → Install popup → easy login; QR scan → Welcome → Install;
  New Year wishes card on app open (seasonal)
- **Shop status:** Open / Lunch Break / Closed badge (automatic by shop hours, admin override)
- **Admin dashboard:** members logged in, total products, available, out of stock,
  products added in My List, top products in My List; full product CRUD + stock toggle
- Local SEO: title/meta/keywords, GroceryStore JSON-LD, `robots.txt`, `sitemap.xml`

## Data model

Product: `id, name, category (grocery/kids), subcategory, description, rating,
available, keywords, image`. Starter catalogue: 110 products (incl. Sakthi Masala range).
Product images are big-brand packs hosted with permanent URLs in `images/`.

## Branding

Deep green `#003B0A` + gold `#F2C230`, shop's original header/footer artwork,
yellow outer line on the app icon only.

## Notes

- No prices anywhere — the shop has not given real prices; never invent them.
- Admin link is never shown on the customer shopfront.
- Sheet seeding is done in small batches from the admin ("Add next products"), never bulk.

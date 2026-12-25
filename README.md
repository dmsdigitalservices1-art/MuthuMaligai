# Muthu Maligai — One Stop Shop for All Your Daily Needs

Standing catalogue website for **Muthu Maligai**, TMS Complex, Near SBI, Dindigul Road, Manapparai.

Customers browse grocery and kids products Flipkart-style, check availability and ratings,
and add products to **My Shopping List** to remember and buy easily when they visit the shop.
There is no online ordering, checkout or payment, and no prices are shown.

## Pages

- `index.html` — shopfront: search with suggestions, category pages (Rice, Flours, Pulses,
  Oils, Spices, Snacks, Tea & Coffee, Breakfast, Cleaning, Personal Care, Car Toys, Soft Toys,
  Educational, School, Baby Care), Deals of the Day, Best Sellers, Top Rated, Kids Zone,
  Recently Viewed, filters/sort, product pages, wishlist and My List.
- `admin.html` — shop owner admin: add / edit / delete products, Available–Out of Stock toggle,
  search and category filters, Export JSON / Import JSON, reset to the starter catalogue.

## How data works (static site)

This is a plain static site for GitHub Pages — no backend. The catalogue, shopping list and
wishlist are stored in the visitor's browser (`localStorage`), so admin changes made on one
device show in the shop on that same device immediately. Use **Export JSON** in the admin to
back up or move the catalogue, and commit the exported file to GitHub to keep a copy.

## Branding

Deep green `#003B0A` + gold `#F2C230`, using the shop's original header/footer artwork.
Product images are original real product photographs (Wikimedia Commons).

Built by DMS (Digital Marketing Service & Academy).

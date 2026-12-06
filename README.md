# QUILTED ICONS

The shop at quiltedicons.com. Everything runs from this repo, with no server and no monthly fees.

## ADD A QUILT

1. Copy `quilts/_template` and rename the copy to the quilt's web address, for example `quilts/autumn-star`.
2. Edit `quilt.txt` with the name, price, size and description.
3. Drop the photos into the same folder. They show in file name order, so name them `01.png`, `02.png` and so on. The first is the main photo and the last is used as the close up.
4. Commit. The site rebuilds itself and, once Stripe is connected, the quilt gets its own single use checkout.

Photos with a transparent background look best. Any size works.

## WHEN A QUILT SELLS

Nothing to do. Stripe closes the checkout the moment it is paid, so nobody else can buy it. Within about 15 minutes the site moves the quilt to Found Homes with the month it sold.

Sold it some other way? Put `Status: Sold` in its `quilt.txt`.

To hide a quilt completely use `Status: Hidden`.

To put a returned quilt back on sale, remove that quilt's entry from `data/state.json` and clear its `Status:` line. It gets a fresh checkout.

## CHANGE THE BANNER

The fading banner on the home page is listed under `banner` in `site.config.json`, in the order the photos appear. To add one, drop a wide photo into `site/img/banner/` and add a line with its file name, the folder name of the quilt it shows, a short description, and `focus` (which part of the photo to keep in view when it is cropped, as left and top percentages).

## ONE TIME SETUP

1. Settings, Pages, set Source to GitHub Actions. On a free GitHub plan the repo has to be public for this.
2. In Stripe, create a restricted key with write access to Products, Prices and Payment Links. Add it here under Settings, Secrets and variables, Actions as `STRIPE_SECRET_KEY`.
3. Settings, Pages, Custom domain, enter `quiltedicons.com` and point the domain's DNS at GitHub Pages.

Until step 2 is done every quilt shows an Enquire to buy button instead of checkout.

## HOW IT WORKS

- `quilts/` one folder per quilt
- `site/` styles, script and shared images
- `site.config.json` shop name, email and shipping countries
- `scripts/sync.mjs` creates Stripe checkouts and spots sales
- `scripts/build.mjs` builds the site into `dist/`
- `data/state.json` what the shop knows about each quilt, updated automatically
- `original-site/` a copy of the old Nicepage site and its images

Run `npm install`, then `npm run build` to build locally and `npm test` to check the sales logic.

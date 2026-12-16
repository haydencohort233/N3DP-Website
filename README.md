# Nashville3DPrints — nashville3dprints.com

React (Vite) front end + Node/Express API + MySQL, hosted on cPanel behind Cloudflare.

```
src/                 React site
  config/            Site settings, SEO (Seo.js), gallery (galleryData.js)
  pages/admin/       Admin at /admin (quotes, orders, products, settings)
scripts/             Build helpers (image optimizer, pre-renderer)
backend/             API (quotes, shop, Stripe checkout, admin)
deploy/              .htaccess rules to merge on cPanel
```

## Everyday tasks

| I want to… | Do this |
|---|---|
| Add / edit / hide a **shop product** | `/admin` → Products. Photos are resized automatically. |
| Change **stock** | `/admin` → Products → Stock (blank = made to order, 0 = sold out). Paid orders reduce stock automatically. |
| See **quotes** and their files | `/admin` → Quotes. Files auto-delete after 90 days unless **Preserve files** is ticked. |
| Ship an **order** | `/admin` → Orders → add tracking → **Mark shipped**. Refunds are done in Stripe. |
| Change **shipping price** / free-shipping threshold | `/admin` → Settings |
| Add a **gallery** photo | Put the image in `public/assets/gallery/`, add an entry in `src/config/galleryData.js`, rebuild. |
| Change **titles / descriptions / business info** for Google | `src/config/Seo.js`, rebuild. |

## Local development

```bash
npm install
npm run dev            # site on http://localhost:5173 (optimizes new photos first)
```

The shop, quotes and admin need the API running too. `/api` is proxied to `http://localhost:3000`:

```bash
cd backend
npm install
cp .env.example .env   # fill in a local/dev MySQL database
npm start
```

## Build & deploy

```bash
npm run build          # -> build/   (optimizes photos, builds, pre-renders pages + sitemap)
```

1. Upload the contents of `build/` to the site's document root (e.g. `public_html`).
2. **First time only:** merge `deploy/htaccess-snippet.txt` into the existing `.htaccess` (don't replace it — cPanel's Node.js settings live there).
3. Backend changes: upload `backend/` (without `node_modules`, `.env`, `uploads`) to the Node app folder, run **NPM Install** in cPanel → Setup Node.js App, then **Restart**. Database tables/columns are created automatically on start.

Product pages added in the admin work immediately. Their link previews (Facebook/iMessage) and sitemap entries update on the next `npm run build` + upload.

## Backend environment variables

See `backend/.env.example`. Set them in cPanel → Setup Node.js App → Environment variables.

- **Admin password:** `cd backend && node scripts/hash-password.js "your password"` → paste the printed `ADMIN_PASSWORD_HASH=…` line. Also set `ADMIN_SESSION_SECRET` to a long random string.
- **Stripe:** `STRIPE_SECRET_KEY` (start with `sk_test_…`). In Stripe Dashboard → Developers → Webhooks, add endpoint `https://nashville3dprints.com/api/stripe/webhook` with events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, then copy its signing secret into `STRIPE_WEBHOOK_SECRET`. Test with card `4242 4242 4242 4242`, then switch both to live values.
- Random secrets: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

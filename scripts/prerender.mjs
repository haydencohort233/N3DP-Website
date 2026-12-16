// scripts/prerender.mjs
// ---------------------------------------------------------------------------
// Runs at the end of `npm run build`. Because this is a React single-page app,
// every URL would otherwise get the same HTML — so link previews (Facebook,
// iMessage, Discord) and Google would only ever see the homepage.
//
// This script writes static HTML with the right <title>, description,
// Open Graph image and structured data for:
//   • every page in src/config/Seo.js            -> build/<route>/index.html
//   • every shop product                         -> build/shop/<id>/index.html
//   • every gallery item                         -> build/gallery/<id>/index.html
// plus build/404.html and build/sitemap.xml.
//
// Products come from the live API (what's in the admin). If the API can't be
// reached, it falls back to backend/seed/products.json. Products added in the
// admin after a build still work (the app loads them); only their link
// previews wait for the next build.
//   PRERENDER_API_BASE=http://localhost:3000 npm run build   (to use a local API)
// ---------------------------------------------------------------------------
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = path.join(ROOT, "build");
const load = async (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

const { default: seo, absoluteUrl, buildLocalBusinessJsonLd, productJsonLd } = await load("src/config/Seo.js");
const { default: galleryData } = await load("src/config/galleryData.js");
const { optimizedSrc } = await load("src/utils/images.js");

async function loadProducts() {
  const base = (process.env.PRERENDER_API_BASE || seo.siteUrl).replace(/\/+$/, "");
  try {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 8000);
    const res = await fetch(`${base}/api/products`, { signal: ac.signal });
    clearTimeout(t);
    const data = await res.json();
    if (!res.ok || !Array.isArray(data.products)) throw new Error(`HTTP ${res.status}`);
    console.log(`[prerender] Loaded ${data.products.length} products from ${base}`);
    return data.products;
  } catch (e) {
    const seed = JSON.parse(await fs.readFile(path.join(ROOT, "backend/seed/products.json"), "utf8"));
    console.warn(`[prerender] Couldn't reach ${base}/api/products (${e.message}) — using backend/seed/products.json`);
    return seed.map((p) => ({ ...p, priceCents: p.price_cents, price: p.price_cents / 100 }));
  }
}

const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const ldScript = (obj) =>
  `<script data-rh="true" type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;

// data-rh="true" lets react-helmet-async take over these tags once the app
// loads, instead of leaving duplicates behind.
function headTags(route, page) {
  const url = absoluteUrl(route);
  const image = absoluteUrl(page.image || seo.ogImage);
  const isDefaultImage = !page.image;
  const meta = (attr, key, content) =>
    content ? `<meta data-rh="true" ${attr}="${key}" content="${esc(content)}"/>` : "";

  return [
    page.noindex ? "" : `<link data-rh="true" rel="canonical" href="${esc(url)}"/>`,
    meta("name", "robots", page.noindex ? "noindex,nofollow" : "index,follow"),
    meta("name", "description", page.description),
    meta("name", "keywords", seo.keywords),
    meta("name", "author", seo.author),
    meta("property", "og:title", page.title),
    meta("property", "og:description", page.description),
    meta("property", "og:image", image),
    isDefaultImage ? meta("property", "og:image:width", "1200") : "",
    isDefaultImage ? meta("property", "og:image:height", "630") : "",
    page.noindex ? "" : meta("property", "og:url", url),
    meta("property", "og:type", page.ogType || "website"),
    meta("property", "og:site_name", seo.siteName),
    meta("property", "og:locale", "en_US"),
    meta("name", "twitter:card", "summary_large_image"),
    meta("name", "twitter:title", page.title),
    meta("name", "twitter:description", page.description),
    meta("name", "twitter:image", image),
    page.noindex ? "" : ldScript(buildLocalBusinessJsonLd()),
    page.jsonLd ? ldScript(page.jsonLd) : "",
  ].filter(Boolean).join("");
}

const PLACEHOLDER = /<meta name="seo-placeholder"[^>]*>/;

function renderPage(template, route, page) {
  if (!PLACEHOLDER.test(template)) {
    throw new Error('build/index.html is missing <meta name="seo-placeholder">');
  }
  return template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(page.title)}</title>`)
    .replace(PLACEHOLDER, headTags(route, page));
}

async function writePage(template, route, page) {
  const out = route === "/" ? path.join(BUILD, "index.html") : path.join(BUILD, ...route.split("/").filter(Boolean), "index.html");
  await fs.mkdir(path.dirname(out), { recursive: true });
  await fs.writeFile(out, renderPage(template, route, page));
}

const photosOf = (item) => (item.photos?.length ? item.photos : item.src ? [{ src: item.src }] : []).filter((p) => p?.src);

// ---------------------------------------------------------------------------
const template = await fs.readFile(path.join(BUILD, "index.html"), "utf8");
const products = await loadProducts();
const sitemap = []; // { loc, priority, images: [] }

// 1. Main pages
for (const [route, page] of Object.entries(seo.pages)) {
  await writePage(template, route, page);
  sitemap.push({ loc: route, priority: page.priority || "0.5", images: [] });
}

// 2. Product pages
for (const p of products.filter((x) => x.active !== false)) {
  const route = `/shop/${p.id}`;
  await writePage(template, route, {
    title: `${p.title} — ${seo.siteName}`,
    description: p.description || seo.pages["/shop"].description,
    image: photosOf(p)[0]?.src,
    ogType: "product",
    jsonLd: productJsonLd(p),
  });
  sitemap.push({ loc: route, priority: "0.8", images: photosOf(p).map((x) => optimizedSrc(x.src)) });
}

// 3. Gallery item pages
for (const g of galleryData) {
  const route = `/gallery/${g.id}`;
  await writePage(template, route, {
    title: `${g.title} — ${seo.siteName}`,
    description: g.description || seo.pages["/gallery"].description,
    image: photosOf(g)[0]?.src,
  });
  sitemap.push({ loc: route, priority: "0.5", images: photosOf(g).map((x) => optimizedSrc(x.src)) });
}

// 4. 404 page (noindex) for hosts that serve build/404.html
await fs.writeFile(
  path.join(BUILD, "404.html"),
  renderPage(template, "/", { title: `Page Not Found — ${seo.siteName}`, description: seo.description, noindex: true })
);

// 5. Sitemap (with images for Google Images)
const today = new Date().toISOString().slice(0, 10);
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${sitemap.map((u) => `  <url>
    <loc>${esc(absoluteUrl(u.loc))}</loc>
    <lastmod>${today}</lastmod>
    <priority>${u.priority}</priority>${u.images.map((i) => `
    <image:image><image:loc>${esc(absoluteUrl(i))}</image:loc></image:image>`).join("")}
  </url>`).join("\n")}
</urlset>
`;
await fs.writeFile(path.join(BUILD, "sitemap.xml"), xml);

console.log(`[prerender] Wrote ${Object.keys(seo.pages).length} pages, ${products.length} products, ${galleryData.length} gallery items, 404.html and sitemap.xml (${sitemap.length} URLs)`);

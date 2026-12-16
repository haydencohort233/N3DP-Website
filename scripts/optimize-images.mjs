// scripts/optimize-images.mjs
// ---------------------------------------------------------------------------
// Makes small, fast WebP copies of site photos. Runs automatically before
// `npm start` and `npm run build` (see package.json), or manually with
// `npm run images`. Only new/changed photos are processed, so it's quick.
//
// For each photo in public/assets/gallery, public/assets/shop and the
// public/assets/hero* images it writes:
//   public/assets/opt/<same path>.webp        — full size (max 1600px, hero 2400px)
//   public/assets/opt/<same path>-thumb.webp  — grid thumbnail (max 800px)
//
// Your original files are never modified. Keep adding photos and referencing
// them in galleryData.js exactly like before (shop products are managed in /admin) — the site
// picks the optimized version automatically (src/utils/images.js).
//
// It also creates public/assets/og-image.jpg (the 1200x630 link-preview
// image) if it doesn't exist. Replace that file with your own any time.
// ---------------------------------------------------------------------------
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const ASSETS = path.join(ROOT, "public", "assets");
const OUT = path.join(ASSETS, "opt");
const EXT = new Set([".png", ".jpg", ".jpeg", ".webp"]);

const FULL_MAX = 1600;
const HERO_MAX = 2400;
const THUMB_MAX = 800;
const QUALITY = 80;

async function walk(dir) {
  const out = [];
  let entries = [];
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else if (EXT.has(path.extname(e.name).toLowerCase())) out.push(p);
  }
  return out;
}

async function mtime(p) {
  try {
    return (await fs.stat(p)).mtimeMs;
  } catch {
    return 0;
  }
}

async function collectSources() {
  const files = [
    ...(await walk(path.join(ASSETS, "gallery"))),
    ...(await walk(path.join(ASSETS, "shop"))),
  ];
  for (const name of await fs.readdir(ASSETS)) {
    if (/^hero.*\.(png|jpe?g|webp)$/i.test(name)) files.push(path.join(ASSETS, name));
  }
  return files;
}

async function processOne(src) {
  const rel = path.relative(ASSETS, src);
  const base = rel.slice(0, -path.extname(rel).length);
  const isHero = /^hero/i.test(path.basename(rel));
  const fullOut = path.join(OUT, `${base}.webp`);
  const thumbOut = path.join(OUT, `${base}-thumb.webp`);

  const srcTime = await mtime(src);
  const upToDate =
    (await mtime(fullOut)) >= srcTime && (await mtime(thumbOut)) >= srcTime;
  if (upToDate) return { rel, skipped: true };

  await fs.mkdir(path.dirname(fullOut), { recursive: true });
  const input = await fs.readFile(src);

  await sharp(input)
    .rotate() // respect phone-camera orientation
    .resize({ width: isHero ? HERO_MAX : FULL_MAX, height: isHero ? HERO_MAX : FULL_MAX, fit: "inside", withoutEnlargement: true })
    .webp({ quality: QUALITY })
    .toFile(fullOut);

  await sharp(input)
    .rotate()
    .resize({ width: THUMB_MAX, height: THUMB_MAX, fit: "inside", withoutEnlargement: true })
    .webp({ quality: QUALITY })
    .toFile(thumbOut);

  const [a, b, c] = await Promise.all([src, fullOut, thumbOut].map((p) => fs.stat(p)));
  return { rel, before: a.size, full: b.size, thumb: c.size };
}

async function makeOgImage() {
  const out = path.join(ASSETS, "og-image.jpg");
  if (await mtime(out)) return false;

  const W = 1200;
  const H = 630;
  const bg = await sharp(path.join(ASSETS, "hero1-wide.png"))
    .resize(W, H, { fit: "cover" })
    .modulate({ brightness: 0.55 })
    .toBuffer();
  const logo = await sharp(path.join(ASSETS, "logo.png")).resize(190, 190).toBuffer();
  const text = Buffer.from(`
    <svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <style>
        .t { font: 800 78px 'Segoe UI', Arial, sans-serif; fill: #fff; }
        .s { font: 600 38px 'Segoe UI', Arial, sans-serif; fill: #e8e8e8; }
      </style>
      <text x="600" y="420" text-anchor="middle" class="t">Nashville3DPrints</text>
      <text x="600" y="485" text-anchor="middle" class="s">Custom 3D Printing in Nashville, TN</text>
      <text x="600" y="540" text-anchor="middle" class="s">Free Quotes · nashville3dprints.com</text>
    </svg>`);

  await sharp(bg)
    .composite([
      { input: logo, top: 120, left: (W - 190) / 2 },
      { input: text, top: 0, left: 0 },
    ])
    .jpeg({ quality: 85, mozjpeg: true })
    .toFile(out);
  return true;
}

async function main() {
  const sources = await collectSources();
  let before = 0, after = 0, done = 0, skipped = 0;

  // Small worker pool so big batches don't run out of memory
  const queue = [...sources];
  const workers = Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const src = queue.shift();
      try {
        const r = await processOne(src);
        if (r.skipped) {
          skipped++;
        } else {
          done++;
          before += r.before;
          after += r.full;
        }
      } catch (e) {
        console.warn(`[images] Skipped ${path.relative(ROOT, src)}: ${e.message}`);
      }
    }
  });
  await Promise.all(workers);

  const og = await makeOgImage();
  const mb = (n) => (n / 1024 / 1024).toFixed(1);
  if (done) {
    console.log(`[images] Optimized ${done} photo(s): ${mb(before)} MB -> ${mb(after)} MB (full size). ${skipped} already up to date.`);
  } else {
    console.log(`[images] All ${skipped} photos already optimized.`);
  }
  if (og) console.log("[images] Created public/assets/og-image.jpg");
}

main().catch((e) => {
  console.error("[images] Failed:", e);
  process.exit(1);
});

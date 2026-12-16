// src/utils/images.js
// Maps an original photo path to its optimized WebP version.
//
// Static photos (made by scripts/optimize-images.mjs):
//   /assets/gallery/photo1.png  ->  /assets/opt/gallery/photo1.webp
//                                   /assets/opt/gallery/photo1-thumb.webp
// Photos uploaded in the admin (already WebP, resized in the browser):
//   /api/media/products/abc.webp -> same file / abc-thumb.webp
//
// Anything else is returned unchanged.

const OPTIMIZED = /^\/assets\/(gallery\/.+|shop\/.+|hero[^/]*)\.(png|jpe?g|webp)$/i;
const UPLOADED = /^(\/api\/media\/products\/[\w-]+)\.(webp|jpg)$/;

/** @param {"full"|"thumb"} variant */
export function optimizedSrc(src, variant = "full") {
  if (typeof src !== "string") return src;
  const up = src.match(UPLOADED);
  if (up) return variant === "thumb" ? `${up[1]}-thumb.${up[2]}` : src;
  const m = src.match(OPTIMIZED);
  if (!m) return src;
  return `/assets/opt/${m[1]}${variant === "thumb" ? "-thumb" : ""}.webp`;
}

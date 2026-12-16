// backend/lib/quoteDetails.js
// The quote form's structured answers (stored as JSON in quotes.details).
// Keep the option lists in step with src/config/quoteOptions.js.

export const PURPOSES = {
  replacement: "Replacement / repair part",
  gift: "Gift or decor",
  prototype: "Prototype / engineering",
  figure: "Figure or miniature",
  cosplay: "Cosplay or prop",
  other: "Something else",
};

export const STARTING_POINTS = {
  file: "Has a 3D file",
  photos: "Has photos, a sketch or measurements",
  idea: "Just an idea (needs design)",
};

export const USES = {
  display: "Display / decoration",
  everyday: "Everyday use",
  strong: "Needs to be strong",
  outdoor: "Outdoors or heat (car, sun)",
  flexible: "Flexible / rubbery",
};

const text = (v, max) => String(v ?? "").trim().slice(0, max);
const pick = (v, options) => (Object.hasOwn(options, v) ? v : "");

/** Keep only known keys with sane lengths. Returns null when nothing was given. */
export function cleanDetails(raw) {
  const d = raw && typeof raw === "object" ? raw : {};
  const out = {
    purpose: pick(d.purpose, PURPOSES),
    starting_point: pick(d.starting_point, STARTING_POINTS),
    size: text(d.size, 120),
    color: text(d.color, 120),
    use: pick(d.use, USES),
    material: text(d.material, 40),
    strength: text(d.strength, 40),
    quality: text(d.quality, 40),
  };
  for (const k of Object.keys(out)) if (!out[k]) delete out[k];
  return Object.keys(out).length ? out : null;
}

/** "Label: value" lines for Discord and the admin. */
export function detailLines(details) {
  if (!details) return [];
  const rows = [
    ["Project", PURPOSES[details.purpose]],
    ["Starting from", STARTING_POINTS[details.starting_point]],
    ["Size", details.size],
    ["Color", details.color],
    ["Use", USES[details.use]],
    ["Material", details.material],
    ["Strength", details.strength],
    ["Quality", details.quality],
  ];
  return rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
}

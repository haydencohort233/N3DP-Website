// Gallery photos and shop products often show the same print.
// Two titles match when they share at least two meaningful words.
const STOP = new Set(["the", "a", "an", "and", "of", "for", "with", "3d", "printed", "holder", "container", "display", "stand", "case"]);
const words = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !STOP.has(w));

export function makeShopMatcher(products = []) {
  const sets = products.map((p) => ({ p, w: new Set(words(p.title)) }));
  return (title) => {
    const w = words(title);
    let best = null, bestScore = 1;
    for (const { p, w: set } of sets) {
      const score = w.filter((x) => set.has(x)).length;
      if (score > bestScore) { best = p; bestScore = score; }
    }
    return best;
  };
}

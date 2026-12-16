// routes/printroulette.js — ES Module
import express from 'express';
import { fetchRandom as printablesFetch  } from '../adapters/printables.js';
import { fetchRandom as thingiverseFetch } from '../adapters/thingiverse.js';
import { fetchRandom as makerworldFetch  } from '../adapters/makerworld.js';

const router = express.Router();

const ADAPTERS = {
  printables:  printablesFetch,
  thingiverse: thingiverseFetch,
  makerworld:  makerworldFetch,
};

const MAX_RETRIES = 5;

router.get('/random', async (req, res) => {
  const {
    sources      = 'printables,thingiverse,makerworld',
    minLikes     = '0',
    minDownloads = '0',
    minComments  = '0',
    minYear      = '0',
    keyword      = '',
    categoryId   = '',
    exclude      = '', // comma-separated "source:id" pairs to skip (already-saved items)
  } = req.query;

  // Parse "source:id" pairs into a Set for fast lookup
  const excludeSet = new Set(
    String(exclude).split(',').filter(Boolean)
  );

  const filters = {
    minLikes:     parseInt(minLikes, 10)     || 0,
    minDownloads: parseInt(minDownloads, 10) || 0,
    minComments:  parseInt(minComments, 10)  || 0,
    minYear:      parseInt(minYear, 10)      || 0,
    keyword:      String(keyword).trim(),
    categoryId:   String(categoryId).trim(),
  };

  const requested = String(sources)
    .split(',')
    .map(s => s.trim().toLowerCase())
    .filter(s => ADAPTERS[s]);

  if (requested.length === 0) {
    return res.status(400).json({ error: 'No valid sources specified.' });
  }

  let lastError = null;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const source = requested[Math.floor(Math.random() * requested.length)];
    const fetchFn = ADAPTERS[source];

    try {
      const model = await fetchFn(filters);
      if (!model) continue; // didn't pass filters, retry

      // Skip already-saved items — retry with a fresh pick instead
      const key = `${model.source}:${model.id}`;
      if (excludeSet.has(key)) continue;

      return res.json(model);
    } catch (err) {
      console.error(`[PrintRoulette] ${source} error:`, err.message);
      lastError = err;
    }
  }

  // Exhausted retries — if everything we found was excluded, it's better to
  // return something than to error out, so fall through to one more
  // unfiltered attempt rather than show the user a dead end.
  try {
    const fallbackSource = requested[Math.floor(Math.random() * requested.length)];
    const fallback = await ADAPTERS[fallbackSource](filters);
    if (fallback) return res.json(fallback);
  } catch (_) { /* fall through to error below */ }

  return res.status(502).json({
    error: lastError?.message || 'Could not fetch a model. Try adjusting your filters or sources.',
  });
});

router.get('/sources', (_req, res) => {
  res.json({ sources: Object.keys(ADAPTERS) });
});

export default router;

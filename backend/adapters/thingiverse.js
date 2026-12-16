const BASE = 'https://api.thingiverse.com';

async function get(path) {
  const token = process.env.THINGIVERSE_TOKEN || '';
  if (!token) throw new Error('Thingiverse token not configured');
  const res = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Thingiverse API error: ${res.status}`);
  return res.json();
}

export async function fetchRandom(filters = {}) {
  const page = Math.floor(Math.random() * 50) + 1;
  const data = await get(`/popular?page=${page}&per_page=20`);
  if (!Array.isArray(data) || data.length === 0) throw new Error('No results from Thingiverse');

  // Apply likes/downloads/comments filters on list data first
  const preFiltered = applyCountFilters(data, filters);
  if (preFiltered.length === 0) return null;

  // Pick a random item and fetch full detail (which includes date)
  const pick = preFiltered[Math.floor(Math.random() * preFiltered.length)];
  let detail = pick;
  try { detail = await get(`/things/${pick.id}`); } catch (_) {}

  // Now apply year filter on the detail which has the actual date
  if (filters.minYear > 0 && detail.added) {
    const year = new Date(detail.added).getFullYear();
    if (year < filters.minYear) return null; // will trigger a retry in the route
  }

  return normalize(detail);
}

function applyCountFilters(items, { minLikes = 0, minDownloads = 0, minComments = 0 }) {
  return items.filter(item =>
    (item.like_count    || 0) >= minLikes &&
    (item.download_count|| 0) >= minDownloads &&
    (item.comment_count || 0) >= minComments
  );
}

function normalize(item) {
  return {
    source: 'thingiverse',
    id: String(item.id),
    title: item.name,
    description: item.description_html
      ? item.description_html.replace(/<[^>]+>/g, '').trim().slice(0, 400)
      : null,
    thumbnail:     item.thumbnail || item.default_image?.url || null,
    url:           item.public_url || `https://www.thingiverse.com/thing:${item.id}`,
    likes:         item.like_count     ?? null,
    downloads:     item.download_count ?? null,
    comments:      item.comment_count  ?? null,
    datePublished: item.added          || null,
  };
}

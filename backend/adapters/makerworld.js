const THREE_DROP_BASE = 'https://three-drop.com';

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:151.0) Gecko/20100101 Firefox/151.0',
  'Referer': 'https://three-drop.com/',
  'Accept': 'application/json',
};

let endpointCache = { path: null, fetchedAt: 0 };

async function getSearchPath() {
  const now = Date.now();
  if (endpointCache.path && now - endpointCache.fetchedAt < 30 * 60 * 1000) return endpointCache.path;
  const res = await fetch(`${THREE_DROP_BASE}/api/search-endpoint`, { headers: HEADERS, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`3Drop endpoint lookup failed: ${res.status}`);
  const json = await res.json();
  if (!json?.path) throw new Error('3Drop returned no search path');
  endpointCache = { path: json.path, fetchedAt: now };
  return json.path;
}

const KEYWORDS = [
  'holder', 'organizer', 'stand', 'mount', 'box', 'case', 'bracket',
  'tool', 'clip', 'hook', 'rack', 'tray', 'cover', 'plate', 'cap',
  'adapter', 'fixture', 'base', 'frame', 'handle', 'grip', 'fan',
  'enclosure', 'shelf', 'drawer', 'hinge', 'gear', 'knob', 'wheel',
  'clamp', 'lamp', 'light', 'cable', 'phone', 'tablet', 'keyboard',
  'desk', 'kitchen', 'garden', 'outdoor', 'bike', 'drone', 'camera',
  'miniature', 'figurine', 'vase', 'planter', 'coaster', 'puzzle',
  'game', 'dice', 'toy', 'robot', 'cosplay', 'prop', 'ring', 'pendant',
];

export async function fetchRandom(filters = {}) {
  const path = await getSearchPath();
  const keyword = filters.keyword || KEYWORDS[Math.floor(Math.random() * KEYWORDS.length)];
  const page = Math.floor(Math.random() * 5) + 1;

  const params = new URLSearchParams({
    query: keyword,
    page: String(page),
    sort: 'relevance',
    displayOrder: 'intersperse',
    websites: 'makerworld',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:151.0) Gecko/20100101 Firefox/151.0',
  });

  const res = await fetch(`${THREE_DROP_BASE}${path}?${params}`, {
    headers: HEADERS,
    signal: AbortSignal.timeout(10000),
  });

  if (res.status === 429) throw new Error('3Drop rate limited — try again in a moment');
  if (!res.ok) throw new Error(`3Drop search failed: ${res.status}`);

  const json = await res.json();
  if (!json?.success) throw new Error(json?.error || '3Drop returned unsuccessful response');

  const items = json?.results;
  if (!Array.isArray(items) || items.length === 0) throw new Error('No results from MakerWorld');

  const filtered = applyFilters(items, filters);
  if (filtered.length === 0) return null;

  const pick = filtered[Math.floor(Math.random() * filtered.length)];
  return normalize(pick);
}

function applyFilters(items, { minLikes = 0, minDownloads = 0, minYear = 0 }) {
  return items.filter(item => {
    if ((item.likeCount     || 0) < minLikes)    return false;
    if ((item.downloadCount || 0) < minDownloads) return false;
    if (minYear > 0 && item.createdAt) {
      const year = new Date(item.createdAt).getFullYear();
      if (year < minYear) return false;
    }
    return true;
  });
}

function normalize(item) {
  return {
    source: 'makerworld',
    id: String(item.id),
    title: item.name || 'Untitled',
    description: null,
    thumbnail:     item.thumbnailUrl || item.imageUrl || null,
    url:           item.url || `https://makerworld.com/en/models/${item.id}`,
    likes:         item.likeCount     ?? null,
    downloads:     item.downloadCount ?? null,
    comments:      null,
    datePublished: item.createdAt || null,
  };
}

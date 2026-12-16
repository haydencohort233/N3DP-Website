const GRAPHQL_URL = 'https://api.printables.com/graphql/';

export async function fetchRandom(filters = {}) {
  const offset = Math.floor(Math.random() * 500);
  const query = filters.keyword || '';
  const categoryArg = filters.categoryId ? `, categoryId: ${parseInt(filters.categoryId, 10)}` : '';

  const body = {
    query: `{
      searchPrints2(limit: 20, offset: ${offset}, query: "${query}"${categoryArg}) {
        items {
          id name slug summary
          image { filePath }
          likesCount commentCount downloadCount
          datePublished
        }
      }
    }`
  };

  const res = await fetch(GRAPHQL_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) throw new Error(`Printables HTTP error: ${res.status}`);
  const json = await res.json();
  if (json.errors) throw new Error(`Printables GraphQL: ${json.errors[0]?.message}`);

  const items = json?.data?.searchPrints2?.items;
  if (!Array.isArray(items) || items.length === 0) throw new Error('No results from Printables');

  const filtered = applyFilters(items, filters);
  if (filtered.length === 0) return null;

  const pick = filtered[Math.floor(Math.random() * filtered.length)];
  return normalize(pick);
}

function applyFilters(items, { minLikes = 0, minDownloads = 0, minComments = 0, minYear = 0 }) {
  return items.filter(item => {
    if ((item.likesCount    || 0) < minLikes)    return false;
    if ((item.downloadCount || 0) < minDownloads) return false;
    if ((item.commentCount  || 0) < minComments)  return false;
    if (minYear > 0 && item.datePublished) {
      const year = new Date(item.datePublished).getFullYear();
      if (year < minYear) return false;
    }
    return true;
  });
}

function normalize(item) {
  const thumb = item.image?.filePath
    ? `https://media.printables.com/${item.image.filePath}`
    : null;
  return {
    source: 'printables',
    id: String(item.id),
    title: item.name,
    description: item.summary || null,
    thumbnail: thumb,
    url: `https://www.printables.com/model/${item.id}-${item.slug}`,
    likes:         item.likesCount    ?? null,
    downloads:     item.downloadCount ?? null,
    comments:      item.commentCount  ?? null,
    datePublished: item.datePublished || null,
  };
}

import axios from 'axios';
// Preserve the Guardian setting used by the existing Render deployment.
process.env.GUARDIAN_API_KEY ||= process.env.NEWS_API_KEY || '';
export const safeUrl = value => { try { const u = new URL(value); return ['http:', 'https:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } };
const plain = value => String(value || '').replace(/<[^>]*>/g, '').slice(0, 2000);
export function normalize(article) {
  const url = safeUrl(article.url);
  if (!url || !article.title) return null;
  const u = new URL(url);
  u.hash = '';
  for (const key of [...u.searchParams.keys()]) if (key.startsWith('utm_') || ['fbclid', 'gclid'].includes(key)) u.searchParams.delete(key);
  return { ...article, _id: u.href, url, title: plain(article.title), description: plain(article.description), img: safeUrl(article.img), source: plain(article.source), channel: u.hostname.replace(/^www\./, '') };
}
const get = async (url, params) => (await axios.get(url, { params, timeout: 12000 })).data;
// Add another adapter here. Each returns the same article fields.
export const providers = [
  { name: 'Guardian', key: 'GUARDIAN_API_KEY', async fetch(category) {
    const sections = { world: 'world', business: 'business', technology: 'technology', environment: 'environment', politics: 'politics', sport: 'sport', film: 'film', lifeandstyle: 'lifeandstyle', finance: 'business' };
    const data = await get('https://content.guardianapis.com/search', { 'api-key': process.env.GUARDIAN_API_KEY, 'page-size': 30, 'show-fields': 'thumbnail,trailText', section: sections[category] });
    return data.response.results.map(a => ({ title: a.webTitle, url: a.webUrl, img: a.fields?.thumbnail, description: a.fields?.trailText, time: a.webPublicationDate, source: 'The Guardian' }));
  } },
  { name: 'NewsAPI', key: 'NEWSAPI_KEY', async fetch(category) {
    const data = await get('https://newsapi.org/v2/top-headlines', { apiKey: process.env.NEWSAPI_KEY, country: process.env.NEWS_COUNTRY || 'us', pageSize: 30, category: ['business', 'technology', 'sports', 'entertainment', 'science', 'health'].includes(category) ? category : undefined });
    return data.articles.map(a => ({ title: a.title, url: a.url, img: a.urlToImage, description: a.description, time: a.publishedAt, source: a.source.name }));
  } },
  { name: 'GNews', key: 'GNEWS_API_KEY', async fetch(category) {
    const data = await get('https://gnews.io/api/v4/top-headlines', { apikey: process.env.GNEWS_API_KEY, lang: 'en', max: 10, category: ['world', 'nation', 'business', 'technology', 'entertainment', 'sports', 'science', 'health'].includes(category) ? category : 'general' });
    return data.articles.map(a => ({ title: a.title, url: a.url, img: a.image, description: a.description, time: a.publishedAt, source: a.source.name }));
  } },
];
const cache = new Map();
const publisherCache = new Map();
export const isPublisherDomain = domain =>
  typeof domain === 'string' && domain.length <= 150 &&
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain);

export function cachedHeadlines(channels = null) {
  const recent = [...cache.values()]
    .filter(entry => entry.expires > Date.now())
    .flatMap(entry => entry.result.feed);
  for (const domain of channels || publisherCache.keys()) {
    const cached = publisherCache.get(domain);
    if (cached?.expires > Date.now()) recent.push(...cached.feed);
  }
  return [...new Map(recent.filter(article => !channels || channels.has(article.channel))
    .map(article => [article._id, article])).values()]
    .sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
}

export async function publisherNews(domain) {
  await aggregate();
  const cached = publisherCache.get(domain);
  let dedicated = cached?.feed || [];
  if (process.env.NEWSAPI_KEY && domain !== 'theguardian.com' && !(cached?.expires > Date.now())) {
    try {
      const data = await get('https://newsapi.org/v2/everything', {
        apiKey: process.env.NEWSAPI_KEY,
        domains: domain,
        sortBy: 'publishedAt',
        pageSize: 30,
      });
      dedicated = data.articles.map(a => normalize({
        title: a.title, url: a.url, img: a.urlToImage,
        description: a.description, time: a.publishedAt, source: a.source.name,
      })).filter(a => a?.channel === domain);
    } catch {
      // Keep the latest available headlines if the publisher query fails.
    }
    publisherCache.delete(domain);
    if (publisherCache.size >= 100) publisherCache.delete(publisherCache.keys().next().value);
    publisherCache.set(domain, { feed: dedicated, expires: Date.now() + 300000 });
  }
  return cachedHeadlines(new Set([domain])).slice(0, 50);
}

export async function aggregate(category = 'all') {
  if (cache.get(category)?.expires > Date.now()) return cache.get(category).result;
  const active = providers.filter(p => process.env[p.key]);
  const responses = await Promise.allSettled(active.map(p => p.fetch(category)));
  const seen = new Set();
  const titles = new Set();
  const feed = responses.flatMap(r => r.status === 'fulfilled' ? r.value : []).map(normalize).filter(a => {
    if (!a) return false;
    const title = a.title.toLowerCase().trim();
    if (seen.has(a._id) || titles.has(title)) return false;
    seen.add(a._id); titles.add(title); return true;
  }).sort((a, b) => (Date.parse(b.time) || 0) - (Date.parse(a.time) || 0));
  const result = { feed, carousel: feed.slice(0, 5), providers: providers.map(p => ({ name: p.name, status: !process.env[p.key] ? 'unconfigured' : responses[active.indexOf(p)].status === 'fulfilled' ? 'available' : 'unavailable' })) };
  cache.set(category, { result, expires: Date.now() + 300000 });
  return result;
}

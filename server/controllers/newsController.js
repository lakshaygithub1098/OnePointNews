import { aggregate, cachedHeadlines, publisherNews, isPublisherDomain } from '../newsService.js';
import { Follow, visibility } from '../relationships.js';
export async function getPublisher(req, res) {
  const domain = req.params.domain.toLowerCase();
  if (!isPublisherDomain(domain)) return res.status(400).json({ error: 'Invalid publisher domain.' });
  const { blocked } = await visibility(req.user._id);
  const [feed, followers] = await Promise.all([
    publisherNews(domain),
    Follow.countDocuments({ kind: 'channel', target: domain, user: { $nin: blocked } }),
  ]);
  res.json({ profile: { id: domain, name: feed[0]?.source || (domain === 'theguardian.com' ? 'The Guardian' : domain) }, feed, followers });
}
export async function getNews(req, res) {
  const category = String(req.params.category || 'all').toLowerCase();
  const allowed = ['all', 'world', 'business', 'technology', 'environment', 'politics', 'sport', 'sports', 'film', 'lifeandstyle', 'finance', 'health', 'science', 'entertainment'];
  if (!allowed.includes(category)) return res.status(400).json({ error: 'Unknown category.' });
  const data = await aggregate(category);
  let feed = data.feed;
  if (req.query.following === 'true') {
    const follows = await Follow.find({ user: req.user._id, kind: 'channel' });
    const channels = new Set(follows.map(f => f.target));
    feed = category === 'all'
      ? cachedHeadlines(channels).slice(0, 50)
      : feed.filter(a => channels.has(a.channel));
  }
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 200).toLowerCase() : '';
  if (q) feed = feed.filter(a => `${a.title} ${a.description} ${a.source}`.toLowerCase().includes(q));
  res.json({ ...data, feed, carousel: feed.slice(0, 5) });
}

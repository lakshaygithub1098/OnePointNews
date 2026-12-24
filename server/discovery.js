import mongoose from 'mongoose';
import { User, publicUser } from './security.js';
import { Bookmark, Like, Post, findPosts, decorate, fail } from './posts.js';
import { Follow } from './relationships.js';
import { aggregate, cachedHeadlines } from './newsService.js';

const tagPattern = '(?<![\\p{L}\\p{N}_])#([\\p{L}\\p{N}_]{1,64})(?![\\p{L}\\p{N}_])';
const tags = text => new Set([...String(text || '').matchAll(new RegExp(tagPattern, 'gu'))].map(match => match[1].toLowerCase()));
const literal = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const tokenQuery = token => new RegExp('(?<![\\p{L}\\p{N}_])' + literal(token) + '(?![\\p{L}\\p{N}_])', 'iu');

export async function trends(req, res) {
  const cutoff = new Date(Date.now() - 7 * 86400000);
  const topics = await Post.aggregate([
    { $match: { createdAt: { $gte: cutoff }, author: { $nin: req.visibility.hidden }, deleted: { $ne: true }, text: /#/ } },
    { $project: { hits: { $regexFindAll: { input: '$text', regex: tagPattern } } } },
    { $unwind: '$hits' },
    { $group: { _id: { post: '$_id', tag: { $toLower: { $arrayElemAt: ['$hits.captures', 0] } } } } },
    { $group: { _id: '$_id.tag', count: { $sum: 1 } } },
    { $sort: { count: -1, _id: 1 } }, { $limit: 10 },
  ]);
  res.json({ topics });
}

export async function search(req, res) {
  const q = req.query.q;
  if (typeof q !== 'string' || !q.trim() || q.length > 100) fail(400, 'Enter up to 100 characters.');
  const text = q.trim();
  const match = new RegExp(literal(text.replace(/^@/, '')), 'i');
  const postMatch = /^[#@]/.test(text) ? tokenQuery(text) : match;
  const [people, rows, headlines, domains] = await Promise.all([
    User.find({ _id: { $nin: req.visibility.hidden }, $or: [{ name: match }, { handle: match }, { bio: match }] }).limit(40),
    findPosts({ author: { $nin: req.visibility.hidden }, deleted: { $ne: true }, text: postMatch }).limit(60),
    aggregate(), Follow.distinct('target', { kind: 'channel' }),
  ]);
  const articles = new Map([...headlines.feed, ...cachedHeadlines()].map(row => [row._id, row]));
  const channels = new Map(domains.map(domain => [domain, domain]));
  for (const row of articles.values()) channels.set(row.channel, row.source);
  res.json({ people: people.map(publicUser), posts: await decorate(rows, req.user._id, req.visibility.hidden),
    publishers: [...channels].filter(([domain,name]) => match.test(domain+' '+name)).slice(0,40),
    news: [...articles.values()].filter(row => match.test([row.title,row.source,row.description].join(' '))).slice(0,60) });
}

export async function forYou(req, res) {
  const user = req.user._id;
  const [recent, follows, likes, saves, news] = await Promise.all([
    findPosts({ author: { $nin: req.visibility.hidden }, deleted: { $ne: true }, parent: null }).limit(180),
    Follow.find({ user }).lean(), Like.find({ user }).sort({ _id: -1 }).limit(80).lean(),
    Bookmark.find({ user }).sort({ _id: -1 }).limit(80).lean(), aggregate(),
  ]);
  const savedPostIds = saves.filter(row => !row.article && mongoose.isObjectIdOrHexString(row.key)).map(row => row.key);
  const signals = await Post.find({ _id: { $in: [...savedPostIds, ...likes.map(row => row.post)] },
    author: { $nin: req.visibility.hidden }, deleted: { $ne: true } }).select('author text').lean();
  const followed = new Set(follows.map(row => row.target));
  const preferred = new Set([...signals.map(row=>String(row.author)), ...saves.map(row=>row.article?.channel).filter(Boolean)]);
  const interests = new Set(signals.flatMap(row => [...tags(row.text)]));
  const followedPeople = follows.filter(row => row.kind === 'person').map(row => row.target);
  const channels = new Set(follows.filter(row => row.kind === 'channel').map(row => row.target));
  const fromFollows = followedPeople.length ? await findPosts({
    author: { $in: followedPeople, $nin: req.visibility.hidden }, deleted: { $ne: true }, parent: null,
  }).limit(80) : [];
  const uniquePosts = new Map([...recent, ...fromFollows].map(row => [String(row._id), row]));
  const posts = await decorate([...uniquePosts.values()], user, req.visibility.hidden);
  const candidates = [...posts, ...news.feed, ...cachedHeadlines(channels)];
  function score(row) {
    const source = row.channel || String(row.author._id);
    const ageHours = Math.max(0,(Date.now() - (Date.parse(row.activityAt || row.createdAt || row.time) || 0)) / 3600000);
    const affinity = (followed.has(source) || followed.has(String(row.repostedBy?._id)) ? 3 : 0)
      + (preferred.has(source) ? 2 : 0) + ([...tags(row.text)].some(tag => interests.has(tag)) ? 2 : 0);
    const engagement = Math.min(2, Math.log1p((row.likes || 0) + (row.replies || 0) + (row.reposts || 0)));
    return (1 + affinity + engagement) / (1 + ageHours / 24);
  }
  const seen = new Set();
  const ranked = candidates.map(row=>({row,score:score(row)})).sort((a,b)=>b.score-a.score);
  const feed = ranked.map(x=>x.row).filter(row => {
    const key = String(row._id);
    if (seen.has(key)) return false;
    seen.add(key); return true;
  }).slice(0,75);
  res.json({ feed, providers: news.providers });
}

export async function suggest(req, res) {
  const q=req.query.q;
  if(typeof q!=='string' || !/^(?:@[a-zA-Z0-9_]{1,24}|#[\p{L}\p{N}_]{1,64})$/u.test(q))fail(400,'Invalid prefix.');
  if(q[0]==='@') {
    const rows=await User.find({handle:new RegExp('^'+literal(q.slice(1).toLowerCase())),_id:{$nin:req.visibility.hidden}}).select('handle').sort({handle:1}).limit(6);
    return res.json({items:rows.map(row=>'@'+row.handle)});
  }
  const rows=await Post.find({text:new RegExp(literal(q),'i'),deleted:{$ne:true},author:{$nin:req.visibility.hidden}}).sort({_id:-1}).limit(80).select('text').lean();
  const items=new Set(rows.flatMap(row=>[...tags(row.text)].map(tag=>'#'+tag)).filter(tag=>tag.startsWith(q.toLowerCase())));
  res.json({items:[...items].slice(0,6)});
}

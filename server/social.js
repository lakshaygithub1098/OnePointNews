import express from 'express';
import mongoose from 'mongoose';
import { User, publicUser } from './security.js';
import { Post, Bookmark, upsert, fail, activePost, findPosts, decorate, setReaction, readImages } from './posts.js';
import { normalize } from './newsService.js';

export const Follow = mongoose.model('Follow', new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, required: true }, kind: { type: String, enum: ['person', 'channel'], required: true }, target: { type: String, required: true },
}).index({ user: 1, kind: 1, target: 1 }, { unique: true }));
const router = express.Router();
router.get('/discover', async (req, res) => {
  const users = await User.find({ _id: { $ne: req.user._id } }).sort({ createdAt: -1 }).limit(50);
  res.json({ people: users.map(publicUser), follows: await Follow.find({ user: req.user._id }).lean() });
});
router.get('/people/:handle', async (req, res) => {
  const user = await User.findOne({ handle: req.params.handle.toLowerCase() });
  if (!user) return res.status(404).json({ error: 'This account could not be found.' });
  const [posts, followers, following] = await Promise.all([
    findPosts({ author: user._id, deleted: { $ne: true } }).limit(50),
    Follow.countDocuments({ kind: 'person', target: String(user._id) }),
    Follow.countDocuments({ user: user._id }),
  ]);
  res.json({ profile: publicUser(user), posts: await decorate(posts, req.user._id), followers, following });
});
router.post('/follow', async (req, res) => {
  const { kind, target, following } = req.body;
  if (!['person', 'channel'].includes(kind) || typeof target !== 'string' || !target || target.length > 150 || typeof following !== 'boolean') return res.status(400).json({ error: 'Invalid follow.' });
  if (kind === 'person' && (!mongoose.isValidObjectId(target) || target === String(req.user._id) || !await User.exists({ _id: target }))) return res.status(400).json({ error: 'Person unavailable.' });
  const filter = { user: req.user._id, kind, target };
  if (following) {
    try {
      await Follow.updateOne(filter, { $setOnInsert: filter }, { upsert: true });
    } catch (error) {
      if (error.code !== 11000 || !await Follow.exists(filter)) throw error;
    }
  }
  else await Follow.deleteOne(filter);
  res.json({ ok: true, following });
});
router.get('/posts', async (req, res) => {
  let filter = {};
  if (req.query.following === 'true') {
    const follows = await Follow.find({ user: req.user._id, kind: 'person' });
    filter = { author: { $in: [req.user._id, ...follows.map(f => f.target)] } };
  }
  const rows = await findPosts({ ...filter, parent: null, deleted: { $ne: true } }).limit(50);
  res.json({ posts: await decorate(rows, req.user._id) });
});

router.post('/posts', express.json({ limit: '3900kb' }), async (req, res) => {
  const { text = '', parent, quote, images } = req.body || {};
  if (typeof text !== 'string' || text.length > 1000 || (!text.trim() && !images?.length))
    fail(400, 'Add text or an image. Posts can contain up to 1,000 characters.');
  if (parent && quote) fail(400, 'Choose a reply or a quote.');
  if (parent || quote) await activePost(parent || quote);
  const media = await readImages(images);
  const post = await Post.create({ author: req.user._id, text: text.trim(), parent, quote, ...media });
  const result = post.toObject();
  delete result.mediaBytes;
  res.status(201).json({ post: result });
});

router.get('/posts/:id/images/:index', async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id) || !/^[0-3]$/.test(req.params.index)) fail(404, 'Image unavailable.');
  const row = await Post.findOne({ _id: req.params.id, deleted: { $ne: true } }).select('+mediaBytes');
  const image = row?.mediaBytes?.[Number(req.params.index)];
  if (!image) fail(404, 'Image unavailable.');
  res.type('image/webp').send(Buffer.from(image));
});

router.get('/posts/:id', async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) fail(404, 'Post unavailable.');
  const [row] = await findPosts({ _id: req.params.id, repost: null }).limit(1);
  if (!row) fail(404, 'Post unavailable.');
  const filter = { parent: row._id };
  if (req.query.before) {
    if (!mongoose.isObjectIdOrHexString(req.query.before)) fail(400, 'Invalid reply cursor.');
    filter._id = { $lt: req.query.before };
  }
  const replies = await findPosts(filter).limit(31);
  const next = replies.length > 30 ? String(replies[29]._id) : null;
  const [post, ...children] = await decorate([row, ...replies.slice(0, 30)], req.user._id);
  res.json({ post, replies: children, next });
});

router.post('/posts/:id/reaction', async (req, res) => {
  const { kind, enabled } = req.body;
  if (!['like', 'repost'].includes(kind) || typeof enabled !== 'boolean') fail(400, 'Invalid reaction.');
  const post = await activePost(req.params.id);
  await setReaction(post._id, req.user._id, kind, enabled);
  res.json({ ok: true });
});

router.post('/posts/:id/delete', async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) fail(404, 'Post unavailable.');
  const result = await Post.updateOne({ _id: req.params.id, author: req.user._id, repost: null }, {
    $set: { deleted: true, text: '', images: [] }, $unset: { mediaBytes: 1, quote: 1 },
  });
  if (!result.matchedCount) fail(404, 'Post unavailable.');
  res.json({ ok: true });
});

router.get('/bookmarks', async (req, res) => {
  const entries = await Bookmark.find({ user: req.user._id }).sort({ _id: -1 }).lean();
  const ids = entries.filter(entry => !entry.article).map(entry => entry.key);
  const posts = await decorate(await findPosts({ _id: { $in: ids }, deleted: { $ne: true } }), req.user._id);
  const byId = new Map(posts.map(post => [String(post._id), post]));
  res.json({ items: entries.map(entry => entry.article || byId.get(entry.key)).filter(Boolean) });
});

router.post('/bookmarks', async (req, res) => {
  const { key, enabled, article } = req.body;
  if (typeof key !== 'string' || !key || key.length > 4000 || typeof enabled !== 'boolean') fail(400, 'Invalid bookmark.');
  const filter = { key, user: req.user._id };
  if (!enabled) await Bookmark.deleteOne(filter);
  else if (article) {
    const { url, title, description, source, time, img } = article;
    const clean = normalize({ url, title, description, source, time: new Date(time || 0).toJSON(), img });
    if (!clean || clean._id !== key) fail(400, 'Invalid article link.');
    await upsert(Bookmark, filter, { ...filter, article: clean });
  } else {
    await activePost(key);
    await upsert(Bookmark, filter);
  }
  res.json({ ok: true });
});
export default router;

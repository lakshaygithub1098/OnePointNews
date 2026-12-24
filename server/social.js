import express from 'express';
import mongoose from 'mongoose';
import { User, publicUser } from './security.js';
export const Follow = mongoose.model('Follow', new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, required: true }, kind: { type: String, enum: ['person', 'channel'], required: true }, target: { type: String, required: true },
}).index({ user: 1, kind: 1, target: 1 }, { unique: true }));
const Post = mongoose.model('Post', new mongoose.Schema({ author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, text: { type: String, maxlength: 1000, required: true } }, { timestamps: true }));
const router = express.Router();
router.get('/discover', async (req, res) => {
  const users = await User.find({ _id: { $ne: req.user._id } }).sort({ createdAt: -1 }).limit(50);
  res.json({ people: users.map(publicUser), follows: await Follow.find({ user: req.user._id }).lean() });
});
router.post('/follow', async (req, res) => {
  const { kind, target, following } = req.body;
  if (!['person', 'channel'].includes(kind) || typeof target !== 'string' || !target || target.length > 150 || typeof following !== 'boolean') return res.status(400).json({ error: 'Invalid follow.' });
  if (kind === 'person' && (!mongoose.isValidObjectId(target) || target === String(req.user._id) || !await User.exists({ _id: target }))) return res.status(400).json({ error: 'Person unavailable.' });
  const filter = { user: req.user._id, kind, target };
  if (following) await Follow.updateOne(filter, { $setOnInsert: filter }, { upsert: true });
  else await Follow.deleteOne(filter);
  res.json({ ok: true });
});
router.get('/posts', async (req, res) => {
  let filter = {};
  if (req.query.following === 'true') {
    const follows = await Follow.find({ user: req.user._id, kind: 'person' });
    filter = { author: { $in: [req.user._id, ...follows.map(f => f.target)] } };
  }
  res.json({ posts: await Post.find(filter).sort({ createdAt: -1 }).limit(50).populate('author', 'name handle') });
});
router.post('/posts', async (req, res) => {
  if (typeof req.body.text !== 'string' || !req.body.text.trim() || req.body.text.length > 1000) return res.status(400).json({ error: 'Write between 1 and 1000 characters.' });
  res.status(201).json({ post: await Post.create({ author: req.user._id, text: req.body.text.trim() }) });
});
export default router;

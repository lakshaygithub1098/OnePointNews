import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { randomBytes, createHash } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
export const User = mongoose.model('User', new mongoose.Schema({
  name: { type: String, required: true, maxlength: 60 },
  handle: { type: String, unique: true, required: true },
  bio: { type: String, maxlength: 160 }, location: { type: String, maxlength: 80 },
  website: String, avatarVersion: String, bannerVersion: String,
  avatarBytes: { type: Buffer, select: false }, bannerBytes: { type: Buffer, select: false },
  notificationsRead: mongoose.Schema.Types.ObjectId,
  email: { type: String, unique: true, required: true, select: false },
  password: { type: String, required: true, select: false },
}, { timestamps: true }));
const Session = mongoose.model('Session', new mongoose.Schema({
  token: { type: String, unique: true }, user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, expires: { type: Date, expires: 0 },
}));
const hash = value => createHash('sha256').update(value).digest('hex');
const cookieName = 'opn_session';
const cookieOptions = { httpOnly: true, secure: Boolean(process.env.RENDER) || process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/' };
const tokenFrom = req => req.headers.cookie?.split(';').map(v => v.trim()).find(v => v.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
export const publicUser = user => ({ id: String(user._id), name: user.name, handle: user.handle,
  bio: user.bio || '', location: user.location || '', website: user.website || '',
  avatarVersion: user.avatarVersion, bannerVersion: user.bannerVersion, joined: user.createdAt });
export async function requireUser(req, res, next) {
  const token = tokenFrom(req);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return res.status(401).json({ error: 'Please sign in.' });
  const session = await Session.findOne({ token: hash(token), expires: { $gt: new Date() } }).populate('user');
  if (!session?.user) return res.status(401).json({ error: 'Please sign in again.' });
  req.user = session.user;
  next();
}
async function signIn(req, res, user) {
  const old = tokenFrom(req);
  if (old) await Session.deleteOne({ token: hash(old) });
  const token = randomBytes(32).toString('hex');
  const maxAge = 7 * 86400000;
  await Session.create({ token: hash(token), user: user._id, expires: new Date(Date.now() + maxAge) });
  res.cookie(cookieName, token, { ...cookieOptions, maxAge }).json({ user: publicUser(user) });
}
export const authRouter = express.Router();
const limiter = rateLimit({ windowMs: 15 * 60000, limit: 20 });
authRouter.post('/signup', limiter, async (req, res) => {
  const { name, handle, email, password } = req.body;
  if (typeof name !== 'string' || !name.trim() || name.length > 60 || typeof handle !== 'string' || !/^[a-zA-Z0-9_]{3,24}$/.test(handle) || typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 72) return res.status(400).json({ error: 'Enter a name, 3–24 character handle, valid email, and password of at least 12 characters (maximum 72 bytes).' });
  try {
    const user = await User.create({ name: name.trim(), handle: handle.toLowerCase(), email: email.trim().toLowerCase(), password: await bcrypt.hash(password, 12) });
    await signIn(req, res, user);
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Email or handle is already registered.' });
    throw err;
  }
});
authRouter.post('/login', limiter, async (req, res) => {
  const { email, password } = req.body;
  if (typeof email !== 'string' || typeof password !== 'string' || password.length > 100) return res.status(400).json({ error: 'Enter your email and password.' });
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+password');
  if (!user || !(await bcrypt.compare(password, user.password))) return res.status(401).json({ error: 'Email or password is incorrect.' });
  await signIn(req, res, user);
});
authRouter.get('/me', requireUser, (req, res) => res.json({ user: publicUser(req.user) }));
authRouter.post('/logout', async (req, res) => {
  const token = tokenFrom(req);
  if (token) await Session.deleteOne({ token: hash(token) });
  res.clearCookie(cookieName, cookieOptions).json({ ok: true });
});

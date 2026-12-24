
import 'dotenv/config';
import express from 'express';
import mongoose from 'mongoose';
import cors from 'cors';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { authRouter, requireUser } from './security.js';
import socialRouter from './social.js';
import newsRoutes from './routes/news.js';
import grokRouter from './grok.js';
export const app = express();
const origin = process.env.CLIENT_ORIGIN || ((process.env.RENDER || process.env.NODE_ENV === 'production') ? 'https://onepointnews.vercel.app' : 'http://localhost:5173');
if (process.env.RENDER) app.set('trust proxy', 1);
app.use(helmet());
app.use(cors({ origin, credentials: true }));
const smallJson = express.json({ limit: '24kb' });
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
app.use('/api', rateLimit({ windowMs: 60000, limit: 120 }));
app.use((req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && (req.get('origin') !== origin || !req.is('application/json'))) return res.status(403).json({ error: 'Invalid request origin or content type.' });
  next();
});
// Parse larger post uploads only after session validation in the social router.
app.use((req, res, next) => req.method === 'POST' && /^\/api\/social\/(?:posts|profile)\/?$/i.test(req.path)
  ? next() : smallJson(req, res, next));
app.use('/api/auth', authRouter);
app.get('/api/health', (req, res) => res.json({ status: 'ok', version: process.env.RENDER_GIT_COMMIT || 'local' }));
app.use('/api/social', requireUser, socialRouter);
app.use('/api/news', requireUser, newsRoutes);
app.use('/api/grok', requireUser, grokRouter);
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Images must total 2.8 MB or less.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request.' });
  if (err.expose && err.status) return res.status(err.status).json({ error: err.message });
  console.error(err.name);
  res.status(500).json({ error: 'Unable to complete this request.' });
});
if (process.env.NODE_ENV !== 'test') {
  if (!process.env.MONGO_URI) throw new Error('Set MONGO_URI in server/.env');
  await mongoose.connect(process.env.MONGO_URI);
  app.listen(process.env.PORT || 5000, '0.0.0.0', () => console.log('ONE POINT NEWS server ready'));
}

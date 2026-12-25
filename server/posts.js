import mongoose from 'mongoose';
import sharp from 'sharp';

const { Schema } = mongoose;
const id = Schema.Types.ObjectId;
export const Post = mongoose.model('Post', new Schema({
  author: { type: id, ref: 'User', required: true },
  text: { type: String, maxlength: 1000, default: '' },
  parent: id,
  quote: id,
  quotedArticle: new Schema({
    url: String, title: String, source: String, channel: String, img: String,
  }, { _id: false }),
  repost: id,
  deleted: Boolean,
  images: [{ _id: false, alt: String, width: Number, height: Number }],
  mediaBytes: { type: [Buffer], select: false, default: undefined },
}, { timestamps: true }).index({ createdAt: -1 }).index({ parent: 1, _id: -1 }).index({ author: 1, _id: -1 })
  .index({ author: 1, repost: 1 }, { unique: true, partialFilterExpression: { repost: { $type: 'objectId' } } }));

export const Like = mongoose.model('Like', new Schema({ user: id, post: id }).index({ post: 1, user: 1 }, { unique: true }).index({ user: 1, _id: -1 }));
export const Bookmark = mongoose.model('Bookmark', new Schema({
  user: id, key: String, article: { type: Schema.Types.Mixed },
}).index({ user: 1, key: 1 }, { unique: true }));

export function fail(status, message) {
  throw Object.assign(new Error(message), { status, expose: true });
}

export async function upsert(model, filter, values = filter) {
  try {
    await model.updateOne(filter, { $setOnInsert: values }, { upsert: true });
  } catch (err) {
    if (err.code !== 11000 || !await model.exists(filter)) throw err;
  }
}

export async function activePost(value, hidden = []) {
  if (!mongoose.isObjectIdOrHexString(value)) fail(404, 'Post unavailable.');
  const post = await Post.findOne({ _id: value, author: { $nin: hidden }, deleted: { $ne: true }, repost: null }).lean();
  if (!post) fail(404, 'Post unavailable.');
  return post;
}

export const findPosts = (filter) => Post.find(filter).sort({ _id: -1 }).populate('author', 'name handle avatarVersion').lean();

async function counts(model, field, ids, extra = {}) {
  const rows = await model.aggregate([
    { $match: { [field]: { $in: ids }, ...extra } },
    { $group: { _id: '$' + field, count: { $sum: 1 } } },
  ]);
  return new Map(rows.map(row => [String(row._id), row.count]));
}

// Resolve references in batches so a feed never exposes private liker identities or image bytes.
export async function decorate(rows, user, hidden = []) {
  const excluded = new Set(hidden.map(String));
  rows = rows.filter(row => row.author && !excluded.has(String(row.author._id)));
  const references = rows.flatMap(row => [row.repost, row.quote]).filter(Boolean);
  const targets = references.length ? await findPosts({ _id: { $in: references }, deleted: { $ne: true }, author: { $nin: hidden } }) : [];
  const originals = [...rows, ...targets];
  const quotes = targets.map(row => row.quote).filter(Boolean);
  const embedded = quotes.length ? await findPosts({ _id: { $in: quotes }, deleted: { $ne: true }, author: { $nin: hidden } }) : [];
  const byId = new Map([...originals, ...embedded].map(row => [String(row._id), row]));
  const ids = originals.map(row => row._id);
  const live = { deleted: { $ne: true }, author: { $nin: hidden } };
  const [likes, replies, reposts, mine, myReposts] = await Promise.all([
    counts(Like, 'post', ids, { user: { $nin: hidden } }), counts(Post, 'parent', ids, live), counts(Post, 'repost', ids, live),
    Like.distinct('post', { user, post: { $in: ids } }),
    Post.distinct('repost', { author: user, repost: { $in: ids }, ...live }),
  ]);
  const liked = new Set(mine.map(String)), shared = new Set(myReposts.map(String));
  function card(row) {
    const key = String(row._id);
    return { ...row, quotedPost: byId.get(String(row.quote))?.deleted ? null : byId.get(String(row.quote)) || null,
      likes: likes.get(key) || 0, replies: replies.get(key) || 0, reposts: reposts.get(key) || 0,
      liked: liked.has(key), reposted: shared.has(key) };
  }
  return rows.flatMap(row => {
    if (!row.repost) return [card(row)];
    const original = byId.get(String(row.repost));
    return original ? [{ ...card(original), repostedBy: row.author, activityAt: row.createdAt, activityId: row._id }] : [];
  });
}

export async function setReaction(post, user, kind, enabled) {
  const model = kind === 'like' ? Like : Post;
  const filter = kind === 'like' ? { user, post } : { author: user, repost: post };
  if (enabled) await upsert(model, filter);
  else await model.deleteOne(filter);
}

export async function readImages(images = []) {
  if (!Array.isArray(images) || images.length > 4) fail(400, 'Choose up to four images.');
  const metadata = [], bytes = [];
  for (const item of images) {
    if (typeof item?.data !== 'string' || typeof item.alt !== 'string' || item.alt.length > 1000) fail(400, 'Invalid image or description.');
    const match = /^data:image\/(?:jpeg|png|webp);base64,([a-zA-Z0-9+/]+=*)$/.exec(item.data);
    if (!match) fail(400, 'Choose a JPEG, PNG, or WebP image.');
    try {
      const image = sharp(Buffer.from(match[1], 'base64'), { limitInputPixels: 32_000_000, failOn: 'warning' });
      const info = await image.metadata();
      if (!['jpeg', 'png', 'webp'].includes(info.format)) fail(400, 'Unsupported image.');
      const output = await image.rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 78 }).toBuffer({ resolveWithObject: true });
      bytes.push(output.data);
      metadata.push({ alt: item.alt.trim(), width: output.info.width, height: output.info.height });
    } catch { fail(400, 'This image could not be read. Choose a smaller JPEG, PNG, or WebP.'); }
  }
  return { images: metadata, mediaBytes: bytes };
}

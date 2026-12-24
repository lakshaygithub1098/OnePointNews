import mongoose from 'mongoose';
import { User } from './security.js';
import { Like, Post, fail } from './posts.js';
import { Follow } from './relationships.js';
import { tokenQuery } from './discovery.js';

// Read from the activities themselves. Undoing a like, follow, or repost also withdraws its alert.
export async function notifications(req, res) {
  const user = req.user._id;
  const excluded = [...req.visibility.hidden, user];
  const mentions = tokenQuery('@'+req.user.handle);
  const myPosts = await Post.distinct('_id', { author: user, deleted: { $ne: true }, repost: null });
  const scope = {};
  if (req.query.before) {
    if (!mongoose.isObjectIdOrHexString(req.query.before)) fail(400, 'Invalid notification cursor.');
    scope._id = { $lt: req.query.before };
  }
  const onlyMentions = req.query.filter === 'mentions';
  const [posts, follows, likes] = await Promise.all([
    Post.find({ ...scope, author: { $nin: excluded }, deleted: { $ne: true },
      ...(onlyMentions ? { text: mentions } : { $or: [{ text: mentions }, ...['parent','quote','repost'].map(field=>({ [field]: { $in: myPosts } }))] }) })
      .select('author text parent quote repost').sort({ _id: -1 }).limit(51).lean(),
    onlyMentions ? [] : Follow.find({ ...scope, kind:'person', target:String(user), user:{ $nin:excluded } }).sort({_id:-1}).limit(51).lean(),
    onlyMentions ? [] : Like.find({ ...scope, post:{ $in:myPosts }, user:{ $nin:excluded } }).sort({_id:-1}).limit(51).lean(),
  ]);
  const events = [
    ...posts.map(row=>({ _id:row._id, actor:row.author, post:row.repost || row._id,
      kind:mentions.test(row.text || '') ? 'mention' : row.parent ? 'reply' : row.quote ? 'quote' : 'repost' })),
    ...likes.map(row=>({_id:row._id,actor:row.user,kind:'like',post:row.post})),
    ...follows.map(row=>({_id:row._id,actor:row.user,kind:'follow'})),
  ].sort((a,b)=>String(b._id).localeCompare(String(a._id)));
  const page = events.slice(0,50);
  const actors = await User.find({_id:{$in:page.map(row=>row.actor)}}).select('name handle').lean();
  const byId = new Map(actors.map(actor=>[String(actor._id),actor]));
  const items = page.map(row=>({...row, actor:byId.get(String(row.actor)), time:row._id.getTimestamp(),
    unread:String(row._id)>String(req.user.notificationsRead || '')})).filter(row=>row.actor);
  res.json({ items, next:events.length>50 ? page.at(-1)._id : null, unread:items.filter(row=>row.unread).length });
}

export async function markRead(req, res) {
  if (!mongoose.isObjectIdOrHexString(req.body.through)) fail(400,'Invalid notification.');
  await User.updateOne({_id:req.user._id},{$max:{ notificationsRead:new mongoose.Types.ObjectId(req.body.through) }});
  res.json({ok:true});
}

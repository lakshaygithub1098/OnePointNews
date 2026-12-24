import express from 'express';
import mongoose from 'mongoose';
import { User, publicUser } from './security.js';
import { activePost, fail, readImages, upsert } from './posts.js';
import { Follow, Restriction, Report } from './relationships.js';
import { isPublisherDomain, safeUrl } from './newsService.js';
import { search, forYou, trends, suggest } from './discovery.js';
import { notifications, markRead } from './notifications.js';

const router = express.Router();
router.get('/search', search);
router.get('/trends', trends);
router.get('/suggest', suggest);
router.get('/for-you', forYou);
router.get('/notifications', notifications);
router.post('/notifications/read', markRead);

router.post('/profile', express.json({ limit:'3900kb' }), async (req,res) => {
  const update = {}, unset = {};
  for (const [field,max] of Object.entries({name:60,bio:160,location:80,website:250})) {
    if (req.body[field] === undefined) continue;
    const value = req.body[field];
    if (typeof value !== 'string' || value.length > max || (field === 'name' && !value.trim())) fail(400,'Check your '+field+'.');
    update[field] = value.trim();
  }
  if (update.website && !safeUrl(update.website)) fail(400,'Use a full http or https website address.');
  for (const field of ['avatar','banner']) {
    if (req.body[field] === undefined) continue;
    if (req.body[field] === null) {
      unset[field+'Bytes'] = 1; unset[field+'Version'] = 1;
    } else {
      const media = await readImages([{data:req.body[field],alt:''}]);
      update[field+'Bytes'] = media.mediaBytes[0];
      update[field+'Version'] = String(new mongoose.Types.ObjectId());
    }
  }
  const user = await User.findByIdAndUpdate(req.user._id,{$set:update,$unset:unset},{returnDocument:'after',runValidators:true});
  res.json({user:publicUser(user)});
});

router.get('/people/:handle/media/:kind',async(req,res)=>{
  const kind=req.params.kind;
  if (!['avatar','banner'].includes(kind)) fail(404,'Image unavailable.');
  const user=await User.findOne({handle:req.params.handle.toLowerCase(), _id:{$nin:req.visibility.blocked}}).select('+'+kind+'Bytes');
  if (!user?.[kind+'Bytes']) fail(404,'Image unavailable.');
  res.type('image/webp').send(Buffer.from(user[kind+'Bytes']));
});

router.get('/connections/:kind/:identity/:list',async(req,res)=>{
  const { kind,identity,list }=req.params;
  if (!['person','channel'].includes(kind) || !['followers','following'].includes(list)) fail(404,'List unavailable.');
  let target=identity.toLowerCase();
  if (kind==='person') {
    const owner=await User.findOne({handle:target,_id:{$nin:req.visibility.blocked}}).select('_id');
    if (!owner) fail(404,'Account unavailable.');
    target=String(owner._id);
  } else if (!isPublisherDomain(target) || list!=='followers') fail(404,'List unavailable.');
  const filter=list==='followers' ? {kind,target,user:{$nin:req.visibility.blocked}} : {user:target,target:{$nin:req.visibility.blocked.map(String)}};
  if (req.query.before) {
    if (!mongoose.isObjectIdOrHexString(req.query.before)) fail(400,'Invalid list cursor.');
    filter._id={$lt:req.query.before};
  }
  const rows=await Follow.find(filter).sort({_id:-1}).limit(51).lean();
  const page=rows.slice(0,50);
  const ids=page.flatMap(row=>list==='followers'?[row.user]:row.kind==='person'?[row.target]:[]);
  const users=await User.find({_id:{$in:ids}});
  const byId=new Map(users.map(user=>[String(user._id),publicUser(user)]));
  const items=page.map(row=>list==='following' && row.kind==='channel'
    ? {kind:'channel', id:row.target, name:row.target}
    : byId.get(String(list==='followers'?row.user:row.target))).filter(Boolean);
  res.json({items,next:rows.length>50?page.at(-1)._id:null});
});

router.get('/restrictions',async(req,res)=>{
  const rows=await Restriction.find({user:req.user._id}).populate('target','name handle').sort({_id:-1}).lean();
  res.json({items:rows.filter(row=>row.target).map(row=>({kind:row.kind,target:publicUser(row.target)}))});
});
router.post('/restrictions',async(req,res)=>{
  const {target,kind,enabled}=req.body;
  const user=req.user._id;
  if (!['block','mute'].includes(kind) || typeof enabled!=='boolean' || !mongoose.isObjectIdOrHexString(target) ||
      user.equals(target) || !await User.exists({_id:target})) fail(400,'Invalid account preference.');
  const filter={user,target,kind};
  if (enabled) {
    await upsert(Restriction,filter);
    if (kind==='block') await Follow.deleteMany({kind:'person',$or:[{user,target},{user:target,target:String(user)}]});
  } else await Restriction.deleteOne(filter);
  res.json({ok:true});
});
router.post('/reports',async(req,res)=>{
  const {kind,target,reason}=req.body;
  if (!mongoose.isObjectIdOrHexString(target) || !['post','person'].includes(kind) ||
      typeof reason!=='string' || !reason.trim() || reason.length>500) fail(400,'Give a reason of up to 500 characters.');
  let evidence;
  if (kind==='post') {
    const post=await activePost(target,req.visibility.blocked);
    if (post.author.equals(req.user._id)) fail(400,'Choose another member’s post.');
    evidence=post.text;
  } else {
    const account=await User.findOne({_id:target});
    if (!account || account._id.equals(req.user._id)) fail(400,'Choose another member.');
    evidence=account.handle+' '+(account.bio || '');
  }
  const filter={reporter:req.user._id,kind,target};
  await upsert(Report,filter,{...filter,reason:reason.trim(),evidence,status:'pending'});
  res.json({ok:true});
});
export default router;

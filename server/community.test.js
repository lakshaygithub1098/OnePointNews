import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV='test';
test('profiles, discovery, activity and account boundaries across three readers', async () => {
  const db=await MongoMemoryServer.create();
  let server;
  try {
    await mongoose.connect(db.getUri());
    const {app}=await import('./index.js');
    const {providers}=await import('./newsService.js');
    const {Report}=await import('./relationships.js');
    await Promise.all(Object.values(mongoose.models).map(model=>model.init()));
    process.env.GUARDIAN_API_KEY='test';
    providers[0].fetch=async()=>[{url:'https://daily.example/climate',title:'Climate bulletin',source:'Climate Daily',time:new Date().toISOString()}];
    server=app.listen(0);await once(server,'listening');
    const base='http://127.0.0.1:'+server.address().port+'/api';
    async function request(path,cookie,body,code=200){
      const response=await fetch(base+path,{method:body?'POST':'GET',headers:{Cookie:cookie||'',Origin:'http://localhost:5173','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
      assert.equal(response.status,code,path);
      return response;
    }
    async function signup(handle){
      const r=await request('/auth/signup','',{handle,name:handle,email:handle+'@example.com',password:'long-password-123'});
      return {...(await r.json()).user,cookie:r.headers.get('set-cookie').split(';')[0]};
    }
    const a=await signup('alice'), b=await signup('bobby'), c=await signup('carol');
    const read=async(path,user=a)=>(await request('/social/'+path,user.cookie)).json();
    const write=async(path,user,body,code=200)=>(await request('/social/'+path,user.cookie,body,code)).json();
    const photo=await sharp({create:{width:10,height:10,channels:3,background:'#449999'}}).png().toBuffer();
    const data='data:image/png;base64,'+photo.toString('base64');
    await write('profile',b,{name:'Bobby Editor',bio:'Climate reporter',location:'Delhi',website:'https://daily.example',avatar:data,banner:data});
    const profile=(await read('people/bobby')).profile;
    assert.equal(profile.bio,'Climate reporter');assert.ok(profile.joined && profile.avatarVersion && profile.bannerVersion);
    await write('profile',b,{website:'javascript:hello'},400);
    assert.equal((await request('/social/people/bobby/media/avatar',a.cookie)).headers.get('content-type'),'image/webp');
    const follow=(who,target)=>write('follow',who,{kind:'person',target:target.id,following:true});
    await follow(a,b);await follow(b,a);
    await write('follow',a,{kind:'channel',target:'daily.example',following:true});
    assert.deepEqual((await read('connections/person/bobby/followers')).items.map(x=>x.handle),['alice']);
    assert.deepEqual((await read('connections/person/alice/following')).items.map(x=>x.id),['daily.example',b.id]);
    assert.equal((await read('connections/channel/daily.example/followers')).items[0].id,a.id);
    const post=async(who,body)=>(await write('posts',who,body,201)).post._id;
    const mine=await post(a,{text:'Weather notes'}), first=await post(b,{text:'@alice #Climate #climate change',images:[{alt:'Map',data}]}), other=await post(c,{text:'#Climate outlook'});
    const reply=await post(b,{parent:mine,text:'Rain coming'});
    const quote=await post(b,{quote:mine,text:'Worth reading'});
    await write('posts/'+mine+'/reaction',b,{kind:'like',enabled:true});
    await write('posts/'+mine+'/reaction',b,{kind:'repost',enabled:true});
    await post(c,{text:'Email test x@alice.example @alicex'});
    const inbox=(await read('notifications')).items;
    assert.deepEqual(inbox.map(x=>x.kind).sort(),['follow','like','mention','quote','reply','repost']);
    assert.ok(inbox.every(x=>x.unread));
    assert.deepEqual((await read('notifications?filter=mentions')).items.map(x=>x.post),[first]);
    await write('notifications/read',a,{through:inbox[0]._id});
    assert.equal((await read('notifications')).unread,0);
    await write('posts/'+mine+'/reaction',b,{kind:'like',enabled:false});
    assert.ok(!(await read('notifications')).items.some(x=>x.kind==='like'));
    const search=await read('search?q=climate');
    assert.ok(search.people.some(x=>x.id===b.id));assert.ok(search.posts.some(x=>x._id===first));
    assert.equal(search.news[0].title,'Climate bulletin');assert.equal(search.publishers[0][0],'daily.example');
    assert.deepEqual((await read('search?q=%23climate')).posts.map(p=>p._id).sort(),[first,other].sort());
    assert.deepEqual((await read('suggest?q=%40bob')).items,['@bobby']);
    assert.deepEqual((await read('suggest?q=%23clim')).items,['#climate']);
    assert.equal((await read('trends')).topics[0].count,2);
    const ranked=(await read('for-you')).feed.map(x=>x._id);
    assert.ok(ranked.indexOf(first)<ranked.indexOf(other));
    const restrict=(kind,enabled)=>write('restrictions',a,{kind,enabled,target:b.id});
    await restrict('mute',true);
    assert.ok(!(await read('for-you')).feed.some(x=>x._id===first||x.repostedBy?._id===b.id));
    assert.equal((await read('trends')).topics[0].count,1);
    assert.ok(!(await read('search?q=climate')).people.some(x=>x.id===b.id));
    assert.equal((await read('notifications')).items.length,0);
    assert.equal((await read('connections/person/alice/following')).items.length,2);
    assert.equal((await read('restrictions')).items[0].kind,'mute');
    await restrict('mute',false);
    await write('reports',a,{kind:'post',target:first,reason:'Misleading image'});
    await write('reports',a,{kind:'post',target:first,reason:'Misleading image'});
    await write('reports',a,{kind:'person',target:b.id,reason:'Impersonation'});
    assert.equal(await Report.countDocuments({status:'pending'}),2);
    await write('bookmarks',a,{key:first,enabled:true});
    const thirdQuote=await post(c,{quote:first,text:'What about this?'});
    await restrict('block',true);
    for(const path of ['people/bobby','posts/'+first,'posts/'+first+'/images/0','people/bobby/media/avatar','connections/person/bobby/followers']){
      await request('/social/'+path,a.cookie,null,404);
    }
    await request('/social/people/alice',b.cookie,null,404);
    await write('follow',b,{kind:'person',target:a.id,following:true},400);
    await write('posts',b,{parent:mine,text:'Blocked reply'},404);
    await write('posts/'+first+'/reaction',a,{kind:'like',enabled:true},404);
    assert.equal((await read('posts/'+thirdQuote)).post.quotedPost,null);
    assert.equal((await read('bookmarks')).items.length,0);
    assert.ok(!(await read('posts/'+mine)).replies.some(x=>x._id===reply));
    assert.ok(!(await read('posts')).posts.some(x=>x._id===quote));
    await restrict('block',false);
    assert.equal((await read('people/bobby')).followers,0);
    assert.equal((await read('connections/person/alice/following')).items.length,1);
  } finally {server?.close();await mongoose.disconnect();await db.stop();}
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { once } from 'node:events';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.MONGOMS_DOWNLOAD_DIR = fileURLToPath(new URL('./.test-mongodb', import.meta.url));

test('two readers publish, react, discuss, save and delete a photo post', async () => {
  const mongo = await MongoMemoryServer.create();
  let server;
  try {
    await mongoose.connect(mongo.getUri());
    const { app } = await import('./index.js');
    await Promise.all(Object.values(mongoose.models).map(model => model.init()));
    server = app.listen(0);
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port + '/api';
    async function request(path, cookie, body, status = 200) {
      const response = await fetch(base + path, { method: body ? 'POST' : 'GET',
        headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json', Cookie: cookie || '' },
        ...(body ? { body: JSON.stringify(body) } : {}) });
      assert.equal(response.status, status, path);
      return response;
    }
    async function signup(handle) {
      const response = await request('/auth/signup', '', { name: handle, handle, email: handle+'@example.com', password:'test-password-1234' });
      return response.headers.get('set-cookie').split(';')[0];
    }
    const alice = await signup('alice'), bob = await signup('bob');
    const detail = async (id, cookie = bob) => (await request('/social/posts/'+id, cookie)).json();
    const create = async (body, cookie = alice) => (await (await request('/social/posts', cookie, body, 201)).json()).post._id;
    const png = await sharp({ create: { width: 30, height: 24, channels: 3, background: '#117455' } }).png().toBuffer();
    const image = { data: 'data:image/png;base64,'+png.toString('base64'), alt:'Green rectangle' };
    await request('/social/posts', alice, { images:[{...image,data:'data:image/png;base64,YQ=='}] }, 400);
    await request('/social/posts', alice, { images:Array(5).fill(image) }, 400);
    const id = await create({ images:[image,image] });
    const path = '/social/posts/'+id, media = path+'/images/0';
    const view = (await detail(id)).post;
    assert.equal(view.images[0].alt, image.alt); assert.equal(view.images.length, 2);
    assert.equal(view.mediaBytes, undefined);
    const uploaded = await request(media, bob);
    assert.equal(uploaded.headers.get('content-type'), 'image/webp');
    assert.equal((await sharp(Buffer.from(await uploaded.arrayBuffer())).metadata()).width, 30);
    await request(media, null, null, 401);
    async function reaction(kind, enabled) { return request(path+'/reaction', bob, {kind,enabled}); }
    await Promise.all([reaction('like',true), reaction('like',true), reaction('repost',true), reaction('repost',true)]);
    const reacted = (await detail(id)).post;
    assert.equal(reacted.likes,1); assert.equal(reacted.liked,true); assert.equal(reacted.reposted,true); assert.equal(reacted.reposts,1);
    assert.equal((await detail(id,alice)).post.liked,false);
    const bobId = (await (await request('/auth/me',bob)).json()).user.id;
    await request('/social/follow',alice,{kind:'person',target:bobId,following:true});
    const feed = async () => (await (await request('/social/posts?following=true',alice)).json()).posts;
    assert.ok((await feed()).some(row=>row._id===id && row.repostedBy?.handle==='bob'));
    await reaction('repost',false); await reaction('like',false);
    assert.ok(!(await feed()).some(row=>row.repostedBy)); assert.equal((await detail(id)).post.likes,0);
    const reply = await create({text:'First reply',parent:id},bob);
    const child = await create({text:'Nested reply',parent:reply});
    assert.equal((await detail(id)).replies[0]._id,reply);
    assert.equal((await detail(reply)).replies[0]._id,child);
    assert.ok(!(await feed()).some(row=>row._id===child));
    const quote = await create({ text:'My take',quote:id },bob);
    assert.equal((await detail(quote)).post.quotedPost._id,id);
    assert.equal((await detail(quote)).post.quotedPost.images.length, 2);
    const saved = async cookie => (await (await request('/social/bookmarks',cookie)).json()).items;
    const article = { url:'https://example.com/news',title:'News',source:'Example' };
    const articleWithImage = { ...article, img: 'https://example.com/photo.jpg' };
    const articleQuote = await create({ text: 'Take a look', article: articleWithImage }, bob);
    const articleRepost = await create({ article: articleWithImage }, bob);
    assert.equal((await detail(articleQuote)).post.text, 'Take a look');
    assert.equal((await detail(articleQuote)).post.quotedArticle.img, articleWithImage.img);
    assert.equal((await detail(articleRepost)).post.quotedArticle.url, article.url);
    assert.ok((await feed()).some(row => row._id === articleQuote && row.quotedArticle.title === article.title));
    await request('/social/posts', bob, { article: { ...article, img: 'javascript:invalid' } }, 400);
    await request('/social/posts', bob, { quote: id, article }, 400);
    await request('/social/posts/' + articleQuote + '/delete', bob, {});
    assert.equal((await detail(articleQuote)).post.quotedArticle, undefined);
    await request('/social/bookmarks',bob,{key:id,enabled:true});
    await request('/social/bookmarks',bob,{key:id,enabled:true});
    await request('/social/bookmarks',bob,{key:article.url,enabled:true,article});
    const newLogin = await request('/auth/login','',{email:'bob@example.com',password:'test-password-1234'});
    const otherSession = newLogin.headers.get('set-cookie').split(';')[0];
    assert.deepEqual((await saved(otherSession)).map(row=>row._id),[article.url,id]);
    assert.deepEqual(await saved(alice),[]);
    await request('/social/bookmarks',otherSession,{key:article.url,enabled:false});
    assert.equal((await saved(bob)).length,1);
    await request(path+'/delete',bob,{},404);
    assert.equal((await detail(id)).post.deleted,undefined);
    await request(path+'/delete',alice,{});
    assert.equal((await detail(id)).post.deleted,true);
    assert.equal((await detail(id)).post.images.length,0);
    assert.equal((await detail(id)).replies[0]._id,reply);
    await request(media,bob,null,404);
    assert.equal((await detail(quote)).post.quotedPost,null);
    assert.deepEqual(await saved(bob),[]);
    await request('/social/posts',bob,{quote:id,text:'Too late'},404);
    assert.ok(!(await feed()).some(row=>row._id===id));
  } finally {
    server?.close(); await mongoose.disconnect(); await mongo.stop();
  }
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
process.env.NODE_ENV = 'test';
process.env.MONGOMS_DOWNLOAD_DIR = fileURLToPath(new URL('./.test-mongodb', import.meta.url));
test('accounts, session revocation, people follows and following posts', { timeout: 180000 }, async () => {
  const mongo = await MongoMemoryServer.create();
  let server;
  try {
    await mongoose.connect(mongo.getUri());
    const { app } = await import('./index.js');
    const { User } = await import('./security.js');
    const { Follow } = await import('./social.js');
    const { providers } = await import('./newsService.js');
    process.env.GUARDIAN_API_KEY = 'test-key';
    providers[0].fetch = async () => [
      { title: 'Guardian update', url: 'https://www.theguardian.com/world/update', source: 'The Guardian', time: '2026-12-24T12:00:00Z' },
      { title: 'Another publisher', url: 'https://example.com/article', source: 'Example', time: '2026-12-24T13:00:00Z' },
    ];
    await Promise.all([User.init(), Follow.init()]);
    server = app.listen(0); await once(server, 'listening');
    const base = `http://127.0.0.1:${server.address().port}/api`;
    async function call(path, body, cookie) {
      const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], data: await r.json() };
    }
    const credentials = { name: 'Alice', handle: 'alice', email: 'alice@example.com', password: 'long-password-123' };
    const alice = await call('/auth/signup', credentials);
    assert.equal(alice.status, 200); assert.ok(alice.cookie); assert.equal(alice.data.user.password, undefined);
    assert.equal((await call('/auth/signup', credentials)).status, 409);
    assert.equal((await call('/auth/login', { email: credentials.email, password: 'wrong' })).status, 401);
    const bob = await call('/auth/signup', { ...credentials, name: 'Bob', email: 'bob@example.com', handle: 'bob' });
    await call('/social/posts', { text: 'A community update' }, bob.cookie);
    assert.equal((await call('/social/posts?following=true', null, alice.cookie)).data.posts.length, 0);
    const follow = { kind: 'person', target: bob.data.user.id, following: true };
    assert.equal((await call('/social/follow', follow, alice.cookie)).status, 200);
    await call('/social/follow', follow, alice.cookie);
    assert.equal((await call('/social/discover', null, alice.cookie)).data.follows.length, 1);
    assert.equal((await call('/social/posts?following=true', null, alice.cookie)).data.posts.length, 1);
    const person = await call('/social/people/bob', null, alice.cookie);
    assert.equal(person.data.profile.id, bob.data.user.id);
    assert.equal(person.data.followers, 1);
    assert.deepEqual(person.data.posts.map(post => post.text), ['A community update']);
    assert.equal((await call('/social/people/missing', null, alice.cookie)).status, 404);
    const channel = { kind: 'channel', target: 'theguardian.com', following: true };
    assert.equal((await call('/social/follow', channel, alice.cookie)).data.following, true);
    const publisher = await call('/news/publishers/theguardian.com', null, alice.cookie);
    assert.equal(publisher.data.profile.name, 'The Guardian');
    assert.equal(publisher.data.followers, 1);
    assert.deepEqual(publisher.data.feed.map(article => article.title), ['Guardian update']);
    assert.deepEqual((await call('/news/all?following=true', null, alice.cookie)).data.feed.map(article => article.title), ['Guardian update']);
    await call('/social/follow', { ...channel, following: false }, alice.cookie);
    assert.equal((await call('/news/all?following=true', null, alice.cookie)).data.feed.length, 0);
    await call('/social/follow', { ...follow, following: false }, alice.cookie);
    assert.equal((await call('/social/posts?following=true', null, alice.cookie)).data.posts.length, 0);
    await call('/auth/logout', {}, alice.cookie);
    assert.equal((await call('/auth/me', null, alice.cookie)).status, 401);
    const login = await call('/auth/login', { email: credentials.email, password: credentials.password });
    assert.equal(login.status, 200);
    assert.equal((await call('/auth/me', null, login.cookie)).status, 200);
  } finally { if (server) server.close(); await mongoose.disconnect(); await mongo.stop(); }
});

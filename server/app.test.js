import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
process.env.NODE_ENV = 'test';
const { app } = await import('./index.js');
const server = app.listen(0);
await once(server, 'listening');
const base = `http://127.0.0.1:${server.address().port}/api`;
after(() => server.close());
test('private endpoints reject anonymous access', async () => {
  for (const path of ['/news/all', '/social/discover', '/social/posts', '/auth/me']) {
    assert.equal((await fetch(base + path)).status, 401);
  }
});
test('cross-origin mutations are rejected', async () => {
  const response = await fetch(base + '/auth/logout', { method: 'POST', headers: { Origin: 'https://other.example', 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(response.status, 403);
});
test('signup rejects weak credentials before database access', async () => {
  const response = await fetch(base + '/auth/signup', { method: 'POST', headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Test', email: 'test@example.com', handle: 'test', password: 'short' }) });
  assert.equal(response.status, 400);
});
test('news normalization strips markup, unsafe URLs, tracking parameters', async () => {
  const { normalize } = await import('./newsService.js');
  assert.equal(normalize({ title: 'Bad', url: 'javascript:alert(1)' }), null);
  const article = normalize({ title: '<b>Headline</b>', description: '<p>Summary</p>', url: 'https://example.com/story?utm_source=feed', img: 'javascript:alert(1)', source: 'Example' });
  assert.equal(article.title, 'Headline');
  assert.equal(article._id, 'https://example.com/story');
  assert.equal(article.channel, 'example.com');
  assert.equal(article.img, '');
});

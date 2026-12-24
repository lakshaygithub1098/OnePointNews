import { useEffect, useState } from 'react';
import { api } from './api';
import './App.css';

export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    api('/auth/me').then(d => setUser(d.user)).catch(() => {}).finally(() => setReady(true));
    const expire = () => setUser(null);
    window.addEventListener('session-expired', expire);
    return () => window.removeEventListener('session-expired', expire);
  }, []);
  if (!ready) return <div className="welcome">Loading ONE POINT NEWS…</div>;
  return user ? <Workspace user={user} onLogout={() => setUser(null)} /> : <Auth onLogin={setUser} />;
}
function Auth({ onLogin }) {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setError(''); setBusy(true);
    try { onLogin((await api(`/auth/${signup ? 'signup' : 'login'}`, Object.fromEntries(new FormData(e.currentTarget)))).user); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <div className="auth-page"><section className="intro"><div className="brand">◉ ONE POINT NEWS</div><span className="eyebrow">YOUR WORLD. IN PERSPECTIVE.</span><h1>Follow the story.<br />Find your people.<br /><em>Check the facts.</em></h1><p>News from multiple sources, voices you choose, and Grok to help you explore the evidence.</p></section><section className="auth-card"><h2>{signup ? 'Join the conversation' : 'Welcome back'}</h2><p>{signup ? 'Create your ONE POINT NEWS account.' : 'Sign in to your news community.'}</p><form onSubmit={submit}>{signup && <><label>Name<input name="name" required maxLength={60} autoComplete="name" /></label><label>Handle<input name="handle" required pattern="[a-zA-Z0-9_]{3,24}" placeholder="your_handle" autoComplete="username" /></label></>}<label>Email<input name="email" type="email" required autoComplete="email" /></label><label>Password<input name="password" type="password" required minLength={signup ? 12 : undefined} autoComplete={signup ? 'new-password' : 'current-password'} /></label>{signup && <small>Use at least 12 characters.</small>}{error && <p role="alert" className="error">{error}</p>}<button className="primary" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}</button></form><button className="text-button" onClick={() => { setSignup(!signup); setError(''); }}>{signup ? 'Already have an account? Sign in' : 'New here? Create an account'}</button></section></div>;
}
function Workspace({ user, onLogout }) {
  const [tab, setTab] = useState('For you');
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [news, setNews] = useState([]);
  const [posts, setPosts] = useState([]);
  const [people, setPeople] = useState([]);
  const [follows, setFollows] = useState([]);
  const [providers, setProviders] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState('');
  const [draft, setDraft] = useState('');
  const [claim, setClaim] = useState('');
  useEffect(() => { api('/social/discover').then(d => { setPeople(d.people); setFollows(d.follows); }).catch(e => setError(e.message)); }, [revision]);
  useEffect(() => {
    let active = true;
    if (!['For you', 'Following'].includes(tab)) return;
    setLoading(true); setError('');
    Promise.all([api(`/news/${category}?following=${tab === 'Following'}&q=${encodeURIComponent(query)}`), api(`/social/posts?following=${tab === 'Following'}`)])
      .then(([n, p]) => { if (active) { setNews(n.feed); setProviders(n.providers); setPosts(p.posts); } })
      .catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tab, category, query, revision]);
  const isFollowing = (kind, target) => follows.some(f => f.kind === kind && f.target === target);
  async function follow(kind, target) {
    setPending(target); setError('');
    try { await api('/social/follow', { kind, target, following: !isFollowing(kind, target) }); setRevision(v => v + 1); }
    catch (e) { setError(e.message); } finally { setPending(''); }
  }
  async function publish(e) {
    e.preventDefault(); setPending('post');
    try { await api('/social/posts', { text: draft }); setDraft(''); setRevision(v => v + 1); }
    catch (err) { setError(err.message); } finally { setPending(''); }
  }
  const followButton = (kind, target) => <button className="follow" disabled={pending === target} onClick={() => follow(kind, target)}>{isFollowing(kind, target) ? 'Following ✓' : 'Follow +'}</button>;
  return <div className="shell"><aside className="navigation"><a className="brand" href="/">◉ <span>ONE POINT<br />NEWS</span></a><nav>{['For you', 'Following', 'Discover', 'Grok'].map((item, i) => <button key={item} className={tab === item ? 'active' : ''} onClick={() => setTab(item)}><span>{['⌂', '♧', '◎', '✦'][i]}</span>{item}</button>)}</nav><div className="account"><strong>{user.name}</strong><small>@{user.handle}</small><button onClick={async () => { try { await api('/auth/logout', {}); onLogout(); } catch (e) { setError(e.message); } }}>Sign out</button></div></aside><main className="timeline"><header><div><span className="eyebrow">THE WORLD, CONNECTED</span><h1>{tab === 'Grok' ? 'Ask Grok' : tab}</h1></div><span className="badge">ONE POINT NEWS</span></header>{error && <p className="error" role="alert">{error}</p>}{tab === 'Grok' ? <Grok initialClaim={claim} /> : tab === 'Discover' ? <section className="panel"><h2>People to follow</h2><p>Find voices from your community.</p>{people.length === 0 && <p>No other accounts yet. Invite someone to join.</p>}{people.map(p => <div className="person" key={p.id}><div className="avatar">{p.name[0]}</div><div><strong>{p.name}</strong><small>@{p.handle}</small></div>{followButton('person', p.id)}</div>)}<h2>Your channels</h2>{follows.filter(f => f.kind === 'channel').map(f => <div className="person" key={f.target}><strong>{f.target}</strong>{followButton('channel', f.target)}</div>)}<p>Follow publishers directly from their stories in your feed.</p></section> : <><div className="filters"><input aria-label="Search loaded news" placeholder="Search news…" value={query} onChange={e => setQuery(e.target.value)} /><select aria-label="News category" value={category} onChange={e => setCategory(e.target.value)}>{['all', 'world', 'technology', 'business', 'politics', 'environment', 'sports', 'health'].map(c => <option key={c}>{c}</option>)}</select></div><form className="composer" onSubmit={publish}><label htmlFor="post">Share your perspective</label><textarea id="post" placeholder="What’s happening in your world?" value={draft} maxLength={1000} onChange={e => setDraft(e.target.value)} /><div><small>{draft.length}/1000</small><button className="primary" disabled={!draft.trim() || pending === 'post'}>Post</button></div></form>{loading ? <p className="panel" role="status">Loading your feed…</p> : <>{posts.filter(p => !query || p.text.toLowerCase().includes(query.toLowerCase())).map(p => <article className="story" key={p._id}><div className="story-head"><div className="avatar">{p.author?.name?.[0] || '?'}</div><div><strong>{p.author?.name || 'Member'}</strong><small>@{p.author?.handle} · {new Date(p.createdAt).toLocaleDateString()}</small></div>{p.author?._id !== user.id && followButton('person', p.author._id)}</div><p className="post-text">{p.text}</p></article>)}{news.map(n => <article className="story" key={n._id}><div className="story-head"><div className="avatar">{n.source[0]}</div><div><strong>{n.source}</strong><small>{n.channel} · {new Date(n.time).toLocaleDateString()}</small></div>{followButton('channel', n.channel)}</div><a href={n.url} target="_blank" rel="noreferrer"><h2>{n.title}</h2></a><p>{n.description}</p>{n.img && <img className="story-image" src={n.img} alt="" loading="lazy" onError={e => { e.currentTarget.style.display = 'none'; }} />}<footer><a href={n.url} target="_blank" rel="noreferrer">Read full story ↗</a><button onClick={() => { setClaim(`Check this news claim and compare sources.\n${n.title}\n${n.url}`); setTab('Grok'); }}>✦ Check with Grok</button></footer></article>)}{!news.length && <div className="panel"><h2>{tab === 'Following' ? 'Build your following feed' : 'No stories available'}</h2><p>{tab === 'Following' ? 'Follow publishers and people from For you and Discover to see their updates here.' : 'Try another category or search. News appears when a connected provider returns articles.'}</p></div>}</>}</>}</main><aside className="context"><div className="panel"><span className="eyebrow">A CLEARER PICTURE</span><h2>Stay curious.<br />Stay informed.</h2><p>Explore the headlines. Follow different perspectives. Ask for the evidence.</p><button onClick={() => setTab('Grok')}>✦ Ask Grok</button></div><div className="panel"><h3>News connections</h3>{providers.map(p => <p key={p.name} className="provider"><span>{p.name}</span><small>{p.status}</small></p>)}</div><small>ONE POINT NEWS · Your daily perspective</small></aside></div>;
}
function Grok({ initialClaim }) {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState(initialClaim || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(e) {
    e.preventDefault(); setBusy(true); setError('');
    const next = [...messages.map(m => ({ role: m.role, content: m.content })), { role: 'user', content: draft }].slice(-11);
    try { const data = await api('/grok', { messages: next }); setMessages([...next, { role: 'assistant', content: data.answer, sources: data.sources }]); setDraft(''); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <section className="grok panel"><div className="spark">✦</div><h2>Put the headline in context.</h2><p>Ask a question or paste a news claim. Grok searches for evidence and explains what remains uncertain. Review the linked sources before drawing conclusions.</p>{messages.map((m, i) => <div key={i} className={`message ${m.role}`}><strong>{m.role === 'user' ? 'You' : 'Grok'}</strong><p>{m.content}</p>{m.sources?.map((s, j) => <a key={j} href={s.url} target="_blank" rel="noreferrer">{s.title} ↗</a>)}</div>)}{error && <p className="error" role="alert">{error}</p>}<form onSubmit={send}><label htmlFor="claim">Your question</label><textarea id="claim" value={draft} maxLength={3000} onChange={e => setDraft(e.target.value)} placeholder="Is this news supported by reliable sources?" /><button className="primary" disabled={busy || !draft.trim()}>{busy ? 'Checking sources…' : 'Ask Grok ↗'}</button></form></section>;
}

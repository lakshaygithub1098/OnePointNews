import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from './api';
import {House,Search,Users,Sparkles,Bookmark,UserRound,ArrowLeft,ArrowUpRight,Smile,Hash,LogOut,Repeat2,Share,Feather} from 'lucide-react'
import {Brand,Globe} from './Brand'
import Appearance from './Appearance'
import { PostCard, QuotePreview, Thread } from './PostCard'
import { ImagePicker } from './Images'
import { useBookmarks } from './useBookmarks'
import './App.css'

function encodeImages(files) {
  return Promise.all(files.map(({ file, alt }) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ data: reader.result, alt });
    reader.onerror = () => reject(new Error('Could not open this image.'));
    reader.readAsDataURL(file);
  })));
}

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
  return user ? <Workspace key={user.id} user={user} onLogout={() => setUser(null)} /> : <Auth onLogin={setUser} />;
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
  return <div className="auth-page"><section className="intro"><Brand/><Globe/><h1>Follow the story<span>.</span></h1><p>News from the people and publishers you follow.</p></section><section className="auth-card"><Appearance/><h2>{signup ? 'Join the conversation' : 'Welcome back'}</h2><p>{signup ? 'Create your ONE POINT NEWS account.' : 'Sign in to your news community.'}</p><form onSubmit={submit}>{signup && <><label>Name<input name="name" required maxLength={60} autoComplete="name" /></label><label>Handle<input name="handle" required pattern="[a-zA-Z0-9_]{3,24}" placeholder="your_handle" autoComplete="username" /></label></>}<label>Email<input name="email" type="email" required autoComplete="email" /></label><label>Password<input name="password" type="password" required minLength={signup ? 12 : undefined} autoComplete={signup ? 'new-password' : 'current-password'} /></label>{signup && <small>Use at least 12 characters.</small>}{error && <p role="alert" className="error">{error}</p>}<button className="primary" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}</button></form><button className="text-button" onClick={() => { setSignup(!signup); setError(''); }}>{signup ? 'Already have an account? Sign in' : 'New here? Create an account'}</button></section></div>;
}
function Workspace({ user, onLogout }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const route = pathname.match(/^\/(people|publishers)\/([a-z0-9_.-]+)\/?$/i);
  const profilePath = route ? '/'+route[1]+'/'+route[2] : '';
  const profileKind = route?.[1] === 'people' ? 'person' : 'channel';
  const [profileResult, setProfileResult] = useState(null);
  const [followCounts, setFollowCounts] = useState({});
  const followRequests = useRef(new Set());
  const [pendingFollows, setPendingFollows] = useState([]);
  const profileData = profileResult?.path === profilePath ? profileResult.data : null;
  const profileError = profileResult?.path === profilePath ? profileResult.error : '';
  const [selectedTab, setTab] = useState('For you');
  const postId = pathname.match(/^\/posts\/([^/]+)\/?$/)?.[1];
  const tab = postId ? 'Conversation' : profilePath ? 'Profile' : selectedTab;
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
  const [files, setFiles] = useState([]);
  const [quoted, setQuoted] = useState(null);
  const [claim, setClaim] = useState('');
  const [followsReady, setFollowsReady] = useState(false);
  useEffect(() => {
    let active = true;
    api('/social/discover').then(data => {
      if (!active) return;
      setPeople(data.people);
      setFollows(data.follows);
      setFollowsReady(true);
    }).catch(error => { if (active) setError(error.message); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!profilePath) return;
    let active = true;
    const prefix = profileKind === 'person' ? '/social' : '/news';
    api(prefix + profilePath)
      .then(data => { if (active) setProfileResult({ path: profilePath, data }); })
      .catch(error => { if (active) setProfileResult({ path: profilePath, error: error.message }); });
    return () => { active = false; };
  }, [profilePath, profileKind, revision]);
  useEffect(() => {
    let active = true;
    if (profilePath || tab==='Conversation' || tab==='Grok'||tab==='Bookmarks') return;
    setLoading(true); setError('');
    Promise.all([api(`/news/${category}?following=${tab === 'Following'}`), api(`/social/posts?following=${tab === 'Following'}`)])
      .then(([n, p]) => { if (active) { setNews(n.feed); setProviders(n.providers); setPosts(p.posts); } })
      .catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [tab, category, revision, profilePath]);
  const isFollowing = (kind, target) => follows.some(f => f.kind === kind && f.target === target);
  async function follow(kind, target) {
    const key = kind + ':' + target;
    if (followRequests.current.has(key)) return;
    followRequests.current.add(key);
    setPendingFollows(current => [...current, key]);
    setError('');
    const following = !isFollowing(kind, target);
    try {
      await api('/social/follow', { kind, target, following });
      setFollows(current => following
        ? [...current, { kind, target }]
        : current.filter(item => item.kind !== kind || item.target !== target));
      if (profileData?.profile.id === target) {
        setFollowCounts(current => ({
          ...current,
          [key]: Math.max(0, (current[key] ?? profileData.followers) + (following ? 1 : -1)),
        }));
      }
      if (tab === 'Following') setRevision(current => current + 1);
    } catch (error) {
      setError(error.message);
    } finally {
      followRequests.current.delete(key);
      setPendingFollows(current => current.filter(item => item !== key));
    }
  }
  async function publish(e) {
    e.preventDefault(); setPending('post');
    try {
      await api('/social/posts', { text: draft, quote: quoted?._id, images: await encodeImages(files) });
      setDraft(''); setQuoted(null); setFiles([]); setError(''); go('Home'); setRevision(v => v + 1);
    }
    catch (err) { setError(err.message); } finally { setPending(''); }
  }
  const followButton = (kind, target) => <button className="follow" aria-pressed={isFollowing(kind, target)} disabled={!followsReady || pendingFollows.includes(kind + ':' + target)} onClick={() => follow(kind, target)}>{isFollowing(kind, target) ? 'Following' : 'Follow'}</button>;
  const [menu, showMenu] = useState(false)
  const [feedback, notify] = useState('')
  const [emoji, showEmoji] = useState(false)
  const { items: saved, ready: bookmarksReady, toggle } = useBookmarks(user.id, revision, setError);
  const topics = ['World','Technology','Business','Politics','Environment','Sports','Health']
  const nav = [['Home',House],['Explore',Search],['Following',Users],['Grok',Sparkles],['Bookmarks',Bookmark],['Profile',UserRound]]
  const home = tab==='For you'||tab==='Following'
  function go(page,topic='all'){
    if (page === 'Profile') navigate('/people/' + encodeURIComponent(user.handle));
    else if (pathname !== '/') navigate('/');
    setCategory(topic);setQuery('');setTab(page==='Home'||page==='Profile'?'For you':page)
    showMenu(false);notify('');setError('');window.scrollTo(0,0)
  }
  function compose(text=draft){
    setDraft(text);go('Home')
    requestAnimationFrame(()=>document.getElementById('post')?.focus())
  }
  const avatar=name=><span className="avatar" style={{background:['#45ffca','#feffac','#ffb6d9','#d67bff'][name.charCodeAt(0)%4]}}>{name[0].toUpperCase()}</span>
  const publishers=Array.from(new Map(news.map(n=>[n.channel,n.source])))
  const suggestions=[...people.map(p=>['person',p.id,p.name,'@'+p.handle]),...publishers.map(([id,n])=>['channel',id,n,id])]
  function profileUrl(kind, identity) {
    const section = kind === 'person' ? 'people' : 'publishers';
    return '/' + section + '/' + encodeURIComponent(identity);
  }
  function profileLink(kind, identity, label) {
    return <Link className="profile-link" to={profileUrl(kind, identity)} onClick={() => {
      showMenu(false); setError(''); setQuery(''); window.scrollTo(0,0);
    }}>{label}</Link>;
  }
  const person=([kind,id,name,sub])=><div className="row" key={kind+id}>{avatar(name)}<div><strong>{profileLink(kind, kind === "person" ? sub.slice(1) : id, name)}</strong><small>{sub}</small></div>{followButton(kind,id)}</div>
  const search=<label className="search"><Search/><input value={query} placeholder="Search" aria-label="Search" onChange={e=>setQuery(e.target.value)}/></label>
  const topicsList=<section className="box"><h2>Explore topics</h2>{topics.map((t,i)=><button className="topic" key={t} onClick={()=>go('Home',t.toLowerCase())}><span>0{i+1}</span>{t}<ArrowUpRight/></button>)}</section>
  const matches=s=>s.toLowerCase().includes(query.toLowerCase())
  const feed=tab==='Bookmarks'?saved:tab==='Profile'?(profileData?.posts || profileData?.feed || []):
    [...(category==='all'?posts:[]),...news].sort((a,b)=>Date.parse(b.activityAt||b.time||b.createdAt)-Date.parse(a.activityAt||a.time||a.createdAt))
  const visible=feed.filter(p=>tab === 'Profile' || matches(p.text||[p.title,p.source,p.description].join(' ')))
  function refresh() { setRevision(value => value + 1); }
  function toast(message) { notify(message); setTimeout(() => notify(''), 2200); }
  function memberPost(p) {
    return <PostCard key={p.activityId || p._id} post={p} user={user} avatar={avatar} follow={followButton}
      marked={saved.some(item => item._id === p._id)} bookmark={toggle} refresh={refresh}
      quote={item => { setQuoted(item); compose(draft); }} report={setError} toast={toast}
      check={text => { setClaim(text || ''); go('Grok'); }}/>;
  }
  function story(p){
    if (!p.url) return memberPost(p);
    const name=p.source||p.author?.name||'Member', id=p.channel||p.author?._id
    const marked=saved.some(x=>x._id===p._id)
    const text=p.url||p.text, time=new Date(p.time||p.createdAt)
    const mins=Math.floor((Date.now()-time)/60000)
    return <article key={p._id}>{avatar(name)}<div className="body">
      <div className="by"><strong>{id ? profileLink(p.url ? "channel" : "person", p.channel || p.author?.handle, name) : name}</strong><span>{p.channel||'@'+p.author?.handle}</span><time title={time.toLocaleString()}>· {mins<1?'now':mins<60?mins+'m':mins<1440?Math.floor(mins/60)+'h':time.toLocaleDateString(undefined,{month:'short',day:'numeric'})}</time>
      {id&&id!==user.id&&followButton(p.url?'channel':'person',id)}</div>
      {p.url?<a href={p.url} target="_blank" rel="noreferrer"><h3>{p.title}</h3><p>{p.description}</p>{p.img&&<img className="photo" loading="lazy" src={p.img} alt="" onError={e=>e.currentTarget.hidden=true}/>}</a>:<p>{p.text}</p>}
      <footer>
      <button title="Quote in a post" onClick={()=>{setQuoted(null);compose(('“'+(p.title||p.text)+'” '+(p.url||'@'+p.author?.handle)+'\n').slice(0,1000))}}><Repeat2/></button>
      <button title="Check with Grok" onClick={()=>{setClaim(('Check this claim against reliable sources. '+(p.title||'')+' '+text).slice(0,3000));go('Grok')}}><Sparkles/> Ask Grok</button>
      <button title={marked?'Remove bookmark':'Bookmark article'} aria-pressed={marked} disabled={!bookmarksReady} onClick={()=>toggle(p).catch(e=>setError(e.message))}><Bookmark fill={marked?'currentColor':'none'}/></button>
      <button title="Copy link or post text" onClick={async()=>{try{await navigator.clipboard.writeText(text);notify('Copied')}catch{notify('Copy unavailable')}setTimeout(()=>notify(''),2000)}}><Share/></button>
      </footer></div></article>
  }
  const links=nav.map(([label],i)=>{const Icon=nav[i][1];return <button key={label} aria-label={label} className={tab===label||(tab==='For you'&&label==='Home')?'active':''} onClick={()=>{if(label==='Grok')setClaim('');go(label)}}><Icon/><span>{label}</span></button>})
  return <div className="shell">
  {menu&&<button aria-label="Close menu" className="shade" onClick={()=>showMenu(false)}/>}
  <aside className={'left '+(menu?'open':'')}><Brand/><nav>{links}</nav><button className="primary" onClick={()=>compose()}>Post</button>
  <Appearance/>
  <div className="account row">{avatar(user.name)}<div><strong>{profileLink("person", user.handle, user.name)}</strong><small>@{user.handle}</small></div><button title="Sign out" onClick={async()=>{try{await api('/auth/logout',{});onLogout()}catch(e){setError(e.message)}}}><LogOut/></button></div></aside>
  <main><div className="mobile"><button aria-label="Account menu" onClick={()=>showMenu(true)}>{avatar(user.name)}</button><Brand/><button aria-label="Grok" onClick={()=>go('Grok')}><Sparkles/></button></div>
  {home?<div className="tabs">{['For you','Following',...topics].map(t=><button key={t} className={(category==='all'?tab===t:category===t.toLowerCase())?'active':''} onClick={()=>topics.includes(t)?go('Home',t.toLowerCase()):go(t)}>{t}</button>)}</div>:<header><button aria-label="Home" onClick={()=>go('Home')}><ArrowLeft/></button><h2>{(tab === 'Profile' && profileData?.profile.name) || tab}</h2></header>}
  {error&&<p role="alert">{error}</p>}
  {home&&<form className="composer" onSubmit={publish}>{avatar(user.name)}<div className="body"><textarea aria-label="Post" id="post" rows={2} maxLength={1000} placeholder="What’s happening?!" value={draft} onChange={e=>setDraft(e.target.value)}/>
  {quoted && <><QuotePreview post={quoted}/><button type="button" onClick={()=>setQuoted(null)}>Remove quote</button></>}
  <ImagePicker files={files} onChange={setFiles} disabled={pending==='post'}/>
  {emoji&&<div>{['📰','👀','🔥','👏','💡','🌍','❤️','🙌'].map(s=><button type="button" key={s} onClick={()=>{if(draft.length+s.length<=1000)setDraft(draft+s);showEmoji(false)}}>{s}</button>)}</div>}
  <div className="tools"><button type="button" title="Emoji" onClick={()=>showEmoji(!emoji)}><Smile/></button><button type="button" title="Add hashtag" onClick={()=>compose((draft+' #').slice(0,1000))}><Hash/></button><button type="button" title="Check draft with Grok" onClick={()=>{setClaim(draft);go('Grok')}}><Sparkles/></button><small>{draft.length||''}</small><button className="primary" disabled={(!draft.trim()&&!files.length)||pending==='post'}>Post</button></div></div></form>}
  {postId?<Thread key={postId} id={postId} revision={revision} refresh={refresh} renderPost={memberPost}/>:tab==='Grok'?<Grok initialClaim={claim}/>:tab==='Explore'?<div className="panel">{search}<h2>People and channels</h2>{suggestions.filter(x=>matches(x.slice(2).join(' '))).map(person)}{follows.filter(f=>f.kind==='channel'&&!publishers.some(([id])=>id===f.target)&&matches(f.target)).map(f=>person(['channel',f.target,f.target,f.target]))}{topicsList}</div>:<>
  {profileError && <p role="alert">{profileError}</p>}
  {profileData && tab === 'Profile' && <section className="profile">
    <div className="profile-cover" />
    <div className="profile-info">
      <div className="profile-actions">
        {avatar(profileData.profile.name)}
        {profileData.profile.id !== user.id && followButton(profileKind, profileData.profile.id)}
      </div>
      <h2>{profileData.profile.name}</h2>
      <small>{profileKind === 'person' ? '@' + profileData.profile.handle : profileData.profile.id}</small>
      {profileKind === 'channel' && <a className="profile-link" href={'https://' + profileData.profile.id} target="_blank" rel="noreferrer">Publisher website <ArrowUpRight size={14}/></a>}
      <div className="profile-stats">
        {profileKind === 'person' && <span><strong>{profileData.profile.id === user.id ? follows.length : profileData.following}</strong> Following</span>}
        <span><strong>{followCounts[profileKind + ':' + profileData.profile.id] ?? profileData.followers}</strong> Followers</span>
      </div>
    </div>
    <h3>{profileKind === 'person' ? 'Posts' : 'Latest headlines'}</h3>
  </section>}
  {tab==='Bookmarks'&&<small className="panel">Saved to your account</small>}
  {profileError ? null : (loading&&home || (tab==='Bookmarks' && !bookmarksReady) || (profilePath && !profileData))?<p className="panel">Loading your feed…</p>:visible.length?visible.map(story):<p className="panel">{tab==='Following'?'Follow people and publishers to see updates here.':tab==='Bookmarks'?'Bookmark a story to read it later.':tab==='Profile'?(profileKind === 'person' ? 'No posts yet.' : 'No current headlines are available from the connected news providers.'):'No matching stories.'}</p>}</>}
  </main>
  <aside className="right">{home&&search}<section className="box"><h2>Who to follow</h2>{suggestions.slice(0,4).map(person)}<button className="more" onClick={()=>go('Explore')}>Explore people and channels</button></section>{topicsList}
  <small>{providers.filter(p=>p.status==='available').map(p=>p.name).join(' · ')}</small></aside>
  <nav className="bottom">{links.slice(0,5)}</nav><button className="fab" aria-label="New post" onClick={()=>compose()}><Feather/></button>
  {feedback&&<div role="status">{feedback}</div>}</div>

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

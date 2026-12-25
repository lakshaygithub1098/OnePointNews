import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, MessageCircle, Repeat2, Quote, Share, Bookmark, Trash2, Sparkles } from 'lucide-react';
import TokenSuggestions from './TokenSuggestions';
import { AccountActions } from './Community';
import { api } from './api';

export function ArticlePreview({ article }) {
  return <a className="quoted article-preview" href={article.url} target="_blank" rel="noreferrer">
    <div className="quote-copy">
      <small>{article.source || article.channel} · Article</small>
      <strong>{article.title}</strong>
    </div>
    {article.img && <img className="quote-image" src={article.img} alt="" loading="lazy"
      referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }}/>}
  </a>;
}

export function QuotePreview({ post }) {
  if (post?.url) return <ArticlePreview article={post}/>;
  if (!post) return <div className="quoted"><small>Quoted post unavailable</small></div>;
  return <div className="quoted">
    <Link className="quote-original" to={'/posts/' + post._id}>
      <div className="quote-copy">
        <strong>{post.author?.name}</strong> <small>@{post.author?.handle}</small>
        {post.text && <p>{post.text}</p>}
      </div>
      {post.images?.length > 0 && <div className={'quote-images count-' + post.images.length}>
        {post.images.map((image, index) => <img key={index} className="quote-image"
          src={'/api/social/posts/' + post._id + '/images/' + index}
          alt={image.alt || 'Attached image ' + (index + 1)} loading="lazy"/>)}
      </div>}
    </Link>
    {post.quotedArticle && <ArticlePreview article={post.quotedArticle}/>}
  </div>;
}

function PostText({text,path}) {
  const pattern = /(?<![\p{L}\p{N}_])(?:@[a-zA-Z0-9_]{3,24}|#[\p{L}\p{N}_]{1,64})(?![\p{L}\p{N}_])/gu;
  const parts = [];
  let offset = 0;
  for (const match of text.matchAll(pattern)) {
    parts.push(<Link key={'text'+offset} to={path}>{text.slice(offset,match.index)}</Link>);
    const token=match[0];
    parts.push(<Link className="topic-link" key={match.index} to={token[0]==='@'?'/people/'+token.slice(1).toLowerCase():'/search?q='+encodeURIComponent(token)}>{token}</Link>);
    offset=match.index+token.length;
  }
  parts.push(<Link key={'end'+offset} to={path}>{text.slice(offset)}</Link>);
  return <p className="post-copy">{parts}</p>;
}

export function PostCard({ post, user, avatar, follow, marked, bookmark, quote, check, refresh, report, toast, moderate }) {
  const [busy, setBusy] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const path = '/posts/' + post._id;
  const author = post.author;
  async function write(action) {
    setBusy(true);
    try { await action(); refresh(); }
    catch (error) { report(error.message); }
    finally { setBusy(false); }
  }
  function react(kind, enabled) {
    return write(() => api('/social' + path + '/reaction', { kind, enabled }));
  }
  async function share() {
    try { await navigator.clipboard.writeText(new URL(path, location.origin).href); toast('Post link copied'); }
    catch { report('Copy the link from the post timestamp or address bar.'); }
  }
  if (post.deleted) return <article><Link to={path}>Deleted post · View conversation</Link></article>;
  return <article className="member-post">{avatar(author.name,author)}<div className="body">
    {post.repostedBy && <small className="attribution"><Repeat2 size={14}/> Reposted by <Link to={'/people/' + post.repostedBy.handle}>{post.repostedBy.name}</Link></small>}
    <div className="by"><Link className="profile-link" to={'/people/' + author.handle}><strong>{author.name}</strong></Link>
      <span>@{author.handle}</span><Link className="post-date" to={path} aria-label={'Open post by ' + author.name}><time dateTime={post.createdAt}>{new Date(post.createdAt).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</time></Link>
      {author._id !== user.id && follow('person', author._id)}</div>
    {post.parent && <Link className="context-link" to={'/posts/' + post.parent}>In reply to a post ↗</Link>}
    {post.text && <PostText path={path} text={post.text}/>}
    {post.images?.length > 0 && <div className={'post-images count-' + post.images.length}>{post.images.map((img, i) => {
      const url = '/api/social' + path + '/images/' + i;
      return <a href={url} target="_blank" rel="noreferrer" key={i}><img loading="lazy" src={url} alt={img.alt || 'Post image ' + (i + 1)} width={img.width} height={img.height}/></a>;
    })}</div>}
    {post.quote && <QuotePreview post={post.quotedPost}/>}
    {post.quotedArticle && <ArticlePreview article={post.quotedArticle}/>}
    <footer className="post-actions">
      <Link aria-label={'Replies, ' + post.replies} title="Open conversation" to={path + '#reply'}><MessageCircle/>{post.replies}</Link>
      <button aria-label="Repost" title="Repost" aria-pressed={post.reposted} disabled={busy} onClick={() => react('repost', !post.reposted)}><Repeat2/>{post.reposts}</button>
      <button aria-label="Like" title="Like" aria-pressed={post.liked} disabled={busy} onClick={() => react('like', !post.liked)}><Heart fill={post.liked?'currentColor':'none'}/>{post.likes}</button>
      <button aria-label="Quote post" title="Quote post" onClick={() => quote(post)}><Quote/></button>
      <button aria-label="Bookmark post" title="Bookmark post" aria-pressed={marked} disabled={busy} onClick={() => write(() => bookmark(post))}><Bookmark fill={marked?'currentColor':'none'}/></button>
      <span className="share-wrap"><button aria-label="Share post" title="Share post" onClick={()=>setShareOpen(value=>!value)}><Share/></button>{shareOpen&&<div className="share-menu"><button onClick={()=>{setShareOpen(false);toast('Chat sharing is coming soon')}}>◌ <span>Send via Chat</span></button><button onClick={()=>{share();setShareOpen(false)}}>↗ <span>Copy link</span></button><button onClick={()=>{share();setShareOpen(false)}}>↥ <span>Share post via…</span></button></div>}</span>
      <button aria-label="Check with Grok" title="Check with Grok" onClick={() => check(
        post.quotedArticle ? [post.text, post.quotedArticle.title, post.quotedArticle.url].filter(Boolean).join('\n').slice(0, 3000) : post.text
      )}><Sparkles/></button>
      {author._id === user.id && <button aria-label="Delete post" title="Delete post" disabled={busy} onClick={() => {
        if (window.confirm('Delete this post and its images? Replies will remain in the conversation.')) write(() => api('/social' + path + '/delete', {}));
      }}><Trash2/></button>}
    </footer>
    {author._id!==user.id && <AccountActions person={{id:author._id,handle:author.handle}} post={post._id} changed={moderate} toast={toast}/>}
  </div></article>;
}

export function Thread({ id, revision, refresh, renderPost }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    api('/social/posts/' + id).then(result => { if (active) { setData(result); setError(''); } })
      .catch(e => { if (active) {setData(null);setError(e.message);} });
    return () => { active = false; };
  }, [id, revision]);
  async function reply(event) {
    event.preventDefault(); setBusy(true);
    try { await api('/social/posts', { parent: id, text: draft }); setDraft(''); refresh(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function more() {
    setBusy(true);
    const page = data;
    try { const result = await api('/social/posts/' + id + '?before=' + page.next);
      setData(current => current === page ? { ...current, replies: [...current.replies, ...result.replies], next: result.next } : current);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <section>{error && <p role="alert">{error}</p>}
    {data ? <>{data.post.deleted ? <p className="panel">This post was deleted.</p> : renderPost(data.post)}
      {data.post.deleted && data.post.parent && <Link className="panel" to={'/posts/'+data.post.parent}>View parent post</Link>}
      {!data.post.deleted && <form className="reply-box" onSubmit={reply}>
        <label htmlFor="reply">Reply to @{data.post.author.handle}</label>
        <textarea id="reply" rows={2} maxLength={1000} value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Add to the conversation"/>
        <TokenSuggestions text={draft} onChoose={setDraft}/>
        <button className="primary" disabled={busy || !draft.trim()}>Reply</button>
      </form>}
      <h3 className="thread-label">Replies</h3>
      {data.replies.length ? data.replies.map(renderPost) : <p className="panel">No replies yet.</p>}
      {data.next && <button disabled={busy} onClick={more}>More replies</button>}
    </> : !error && <p className="panel">Loading conversation…</p>}</section>;
}

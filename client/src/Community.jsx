import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { api } from './api';
import Appearance from './Appearance';

export function SearchBox({ initial = '' }) {
  const [value,setValue] = useState(initial);
  const navigate = useNavigate();
  return <form className="search" role="search" onSubmit={e=>{e.preventDefault();if(value.trim())navigate('/search?q='+encodeURIComponent(value.trim()));}}>
    <input aria-label="Search One Point News" placeholder="Search news, people, posts…" maxLength={100} value={value} onChange={e=>setValue(e.target.value)}/>
    <button aria-label="Submit search"><Search size={18}/></button></form>;
}

function usePage(path, revision) {
  const [page,setPage]=useState(null), [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    setError('');
    api(path).then(data=>{if(active)setPage({path,data});}).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[path,revision]);
  return {data:page?.path===path?page.data:null,error};
}
export function SearchResults({term,revision,story}) {
  const [selected,setTab]=useState(null);
  const {data,error}=usePage('/social/search?q='+encodeURIComponent(term),revision);
  const tab=selected || ['Posts','People','Publishers','News'].find(label=>data?.[label.toLowerCase()].length) || 'Posts';
  return <><div className="panel"><SearchBox key={term} initial={term}/></div>
    {error && <p role="alert">{error}</p>}
    {data && <><div className="filter-bar">{['Posts','People','Publishers','News'].map(label=>
      <button key={label} aria-pressed={tab===label} onClick={()=>setTab(label)}>{label} · {data[label.toLowerCase()].length}</button>)}</div>
      {data[tab.toLowerCase()].length===0 && <p className="panel">No {tab.toLowerCase()} match “{term}”.</p>}
      {tab==='People' && data.people.map(p=><Link key={p.id} className="directory-row" to={'/people/'+p.handle}><strong>{p.name}</strong><small>@{p.handle}</small>{p.bio}</Link>)}
      {tab==='Publishers' && data.publishers.map(([id,name])=><Link className="directory-row" key={id} to={'/publishers/'+id}><strong>{name}</strong><small>{id}</small></Link>)}
      {tab==='Posts' && data.posts.map(story)}{tab==='News' && data.news.map(story)}
    </>}
    {!error && !data && <p className="panel">Searching…</p>}</>;
}

export function Trends({revision}) {
  const {data,error}=usePage('/social/trends',revision);
  return <section className="box"><h2>Trending this week</h2>{error && <small>{error}</small>}
    {data?.topics.map(({_id,count})=><Link className="trend-row" key={_id} to={'/search?q='+encodeURIComponent('#'+_id)}><strong>#{_id}</strong><small>{count} {count===1?'post':'posts'}</small></Link>)}
    {data && !data.topics.length && <small>No hashtags used in the past seven days.</small>}</section>;
}

export function Connections({kind,identity,list}) {
  const path='/social/connections/'+kind+'/'+identity+'/'+list;
  const {data,error}=usePage(path,0);
  const [extra,setExtra]=useState([]),[cursor,setCursor]=useState(undefined),[busy,setBusy]=useState(false),[problem,setProblem]=useState('');
  const next=cursor===undefined?data?.next:cursor;
  async function more(){
    setBusy(true);
    try{const page=await api(path+'?before='+next);setExtra(rows=>[...rows,...page.items]);setCursor(page.next);setProblem('');}
    catch(e){setProblem(e.message);}finally{setBusy(false);}
  }
  return <section className="connection-list"><h3>{list==='following'?'Following':'Followers'}</h3>
    {(error||problem) && <p role="alert">{error||problem}</p>}
    {data && [...data.items,...extra].map(p=><Link className="directory-row" key={p.id} to={p.kind==='channel'?'/publishers/'+p.id:'/people/'+p.handle}><strong>{p.name}</strong><small>{p.handle?'@'+p.handle:'Publisher'}</small></Link>)}
    {data && !data.items.length && <small>No accounts here yet.</small>}
    {next && <button disabled={busy} onClick={more}>Show more</button>}</section>;
}

export function AccountActions({person,post,changed,toast}) {
  const [report,setReport]=useState(false),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  async function submit(action) {
    if(action==='block' && !window.confirm('Block @'+person.handle+'? This removes follows in both directions.'))return;
    setBusy(true);setError('');
    try{
      if(action==='report'){
        await api('/social/reports',{kind:post?'post':'person',target:post||person.id,reason});
        setReason('');setReport(false);toast('Report submitted for review');
      }else{
        await api('/social/restrictions',{kind:action,target:person.id,enabled:true});
        changed(action);toast(action==='block'?'Account blocked':'Account muted');
      }
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <details className="account-options"><summary aria-label={'Options for @'+person.handle}>Options</summary><div>
    <button disabled={busy} onClick={()=>submit('mute')}>Mute @{person.handle}</button>
    <button disabled={busy} onClick={()=>submit('block')}>Block @{person.handle}</button>
    <button onClick={()=>setReport(!report)}>Report {post?'post':'account'}</button>
    {report && <form onSubmit={e=>{e.preventDefault();submit('report');}}><label>Reason<textarea maxLength={500} required value={reason} onChange={e=>setReason(e.target.value)}/></label>
      <button disabled={busy||!reason.trim()}>Submit report</button></form>}{error && <small role="alert">{error}</small>}</div></details>;
}

export function Preferences({revision,changed}) {
  const {data,error}=usePage('/social/restrictions',revision);
  const [problem,setProblem]=useState('');
  async function undo(row){
    try{await api('/social/restrictions',{kind:row.kind,target:row.target.id,enabled:false});setProblem('');changed();}
    catch(e){setProblem(e.message);}
  }
  return <section className="panel"><div className="preferences-appearance"><h2>Display</h2><p>Choose how One Point News looks on this device.</p><Appearance/></div><h2>Blocked and muted accounts</h2>{(error||problem) && <p role="alert">{error||problem}</p>}
    {data?.items.map(row=><div className="row" key={row.kind+row.target.id}><div><strong>{row.target.name}</strong><small>@{row.target.handle}</small></div>
      <button onClick={()=>undo(row)}>{row.kind==='block'?'Unblock':'Unmute'}</button></div>)}
    {data && !data.items.length && <p>No blocked or muted accounts.</p>}</section>;
}

const verbs={follow:'followed you',like:'liked your post',mention:'mentioned you',reply:'replied to your post',quote:'quoted your post',repost:'reposted your post'};
export function Inbox({revision,refresh}) {
  const [filter,setFilter]=useState('all');
  return <><div className="filter-bar">{['all','mentions'].map(value=><button key={value} aria-pressed={value===filter} onClick={()=>setFilter(value)}>{value==='all'?'All activity':'Mentions'}</button>)}</div>
    <Activity key={filter} filter={filter} revision={revision} refresh={refresh}/></>;
}
function Activity({filter,revision,refresh}){
  const path='/social/notifications?filter='+filter;
  const {data,error}=usePage(path,revision);
  const [extra,setExtra]=useState([]),[next,setNext]=useState(undefined),[busy,setBusy]=useState(false),[problem,setProblem]=useState('');
  const cursor=next===undefined?data?.next:next;
  async function act(more){
    setBusy(true);setProblem('');
    try{
      if(more){const page=await api(path+'&before='+cursor);setExtra(rows=>[...rows,...page.items]);setNext(page.next);}
      else{await api('/social/notifications/read',{through:data.items[0]._id});setExtra([]);setNext(undefined);refresh();}
    }catch(e){setProblem(e.message);}finally{setBusy(false);}
  }
  const items=[...new Map([...(data?.items||[]),...extra].map(row=>[row._id,row])).values()];
  return <section>{(error||problem) && <p role="alert">{error||problem}</p>}
    {!!data?.unread && <button disabled={busy} onClick={()=>act(false)}>Mark activity as read</button>}
    {items.map(row=><Link key={row._id} className={'directory-row '+(row.unread?'unread':'')} to={row.post?'/posts/'+row.post:'/people/'+row.actor.handle}>
      <span><strong>{row.actor.name}</strong> {verbs[row.kind]}</span><small>{row.unread?'Unread · ':''}{new Date(row.time).toLocaleString()}</small></Link>)}
    {data && !items.length && <p className="panel">No {filter==='mentions'?'mentions':'activity'} yet.</p>}
    {cursor && <button disabled={busy} onClick={()=>act(true)}>Older activity</button>}</section>;
}

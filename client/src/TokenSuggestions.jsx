import { useEffect, useState } from 'react';
import { api } from './api';

export default function TokenSuggestions({text,onChoose}) {
  const token=text.match(/(?:^|\s)(@[a-zA-Z0-9_]{1,24}|#[\p{L}\p{N}_]{1,64})$/u)?.[1];
  const [result,setResult]=useState(null);
  useEffect(()=>{
    if(!token)return;
    let active=true;
    const timer=setTimeout(()=>{
      api('/social/suggest?q='+encodeURIComponent(token)).then(data=>{if(active)setResult({token,items:data.items});}).catch(()=>{});
    },220);
    return ()=>{active=false;clearTimeout(timer);};
  },[token]);
  if(!token || result?.token!==token || !result.items.length)return null;
  return <div className="filter-bar" aria-label="Suggestions">{result.items.map(value=><button type="button" key={value}
    onClick={()=>onChoose((text.slice(0,-token.length)+value+' ').slice(0,1000))}>{value}</button>)}</div>;
}

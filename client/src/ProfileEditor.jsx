import {useState} from 'react';
import {api} from './api';

export default function ProfileEditor({profile,onSave,onCancel}) {
  const [draft,setDraft]=useState(()=>Object.fromEntries(['name','bio','location','website'].map(k=>[k,profile[k]||''])));
  const [media,setMedia]=useState({}),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function save(event) {
    event.preventDefault();setBusy(true);setError('');
    try {
      if(Object.values(media).reduce((n,file)=>n+(file?.size||0),0)>2800000)throw Error('Choose images totaling 2.8 MB or less.');
      const payload={...draft};
      for(const [kind,file] of Object.entries(media)) {
        payload[kind]=file && await new Promise((resolve,reject)=>{
          const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Unable to read image.'));
          reader.readAsDataURL(file);
        });
      }
      const result=await api('/social/profile',payload);onSave(result.user);
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  return <form className="edit-profile" onSubmit={save}><h3>Edit profile</h3>
    {Object.entries({name:['Display name',60],bio:['Bio',160],location:['Location',80],website:['Website',250]}).map(([key,[label,max]])=>
      <label key={key}>{label}<input value={draft[key]} type={key==='website'?'url':'text'} required={key==='name'} maxLength={max} onChange={e=>setDraft({...draft,[key]:e.target.value})}/></label>)}
    {['avatar','banner'].map(kind=><div key={kind}><label>{kind==='avatar'?'Profile photo':'Cover image'}<input type="file" accept="image/jpeg,image/webp,image/png" onChange={e=>{if(e.target.files[0])setMedia({...media,[kind]:e.target.files[0]});}}/></label>
      {(profile[kind+'Version']||media[kind]) && <button type="button" onClick={()=>setMedia({...media,[kind]:null})}>{media[kind]===null?'Marked for removal':'Remove '+kind}</button>}</div>)}
    {error && <p role="alert">{error}</p>}<div><button className="primary" disabled={busy}>Save profile</button> <button type="button" disabled={busy} onClick={onCancel}>Cancel</button></div></form>;
}

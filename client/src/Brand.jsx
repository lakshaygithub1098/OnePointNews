export function Brand(){
 return <div className="brand"><img src="/point.svg" alt=""/><span>One Point <b>News</b></span></div>
}
export function Globe(){
 return <svg className="globe" viewBox="-255 -187 510 374" aria-hidden="true">
 <defs><linearGradient id="mesh" x2=".9" y2="1"><stop stopColor="#45ffca"/><stop offset=".5" stopColor="#45ffca" stopOpacity=".36"/><stop offset="1" stopColor="#d67bff"/></linearGradient>
 <radialGradient id="orb" cx=".35" cy=".3" r=".74"><stop stopColor="#0b2928"/><stop offset=".8" stopColor="#071016"/><stop offset="1" stopColor="#381848"/></radialGradient></defs>
 <g transform="rotate(19)" stroke="url(#mesh)" strokeWidth=".9" fill="none">
 <circle r="145" fill="url(#orb)"/>
 {Array.from({length:12},(_,i)=><ellipse key={i} rx={145*Math.sin((i+1)*Math.PI/26)} ry="145"/>)}
 {Array.from({length:23},(_,i)=>{const t=(i-11)*Math.PI/24;return <ellipse key={i} cy={142*Math.sin(t)} rx={145*Math.cos(t)} ry={28*Math.cos(t)}/>})}</g>
 {[-23,-34].map((angle,i)=><ellipse key={angle} transform={'rotate('+angle+')'} rx={239-i*25} ry={57+i*19} stroke={i?'#d67bff':'#45ffca'} strokeWidth={i?1:2} fill="none"/>)}
 {[[220,-93,'#45ffca'],[-160,102,'#ffb6d9'],[57,-108,'#feffac'],[-112,-75,'#45ffca'],[143,50,'#d67bff']].map(([x,y,c])=><g key={x} fill={c}><circle cx={x} cy={y} r="15" opacity=".14"/><circle cx={x} cy={y} r="6"/></g>)}
 </svg>
}

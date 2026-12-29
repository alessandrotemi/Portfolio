/* Archivio di Chioma: dati nel browser, file di copia (zip), passaggio dei tagli a mano tra due versioni dello stesso modello.
   Chiavi in IndexedDB: catalogo (piante e scansioni), mod:<modello>, splat:<modello>, fonte:<scansione> (foto e fotogrammi),
   video:<video> (il filmato originale), tua (tagli della magnolia di partenza), riprese e filmati (scansione non ancora finita) */
(function(root){
let aperto=null;
const db=()=>aperto??=new Promise((s,n)=>{const r=indexedDB.open('potatura',1);r.onupgradeneeded=()=>r.result.createObjectStore('k');r.onsuccess=()=>{r.result.onclose=r.result.onversionchange=()=>{r.result.close?.();aperto=null};s(r.result)};r.onerror=()=>{aperto=null;n(r.error)}});
/* su iPhone la connessione puo' cadere quando l'app resta in secondo piano: si riapre e si riprova una volta */
async function con(modo,f){for(let k=0;;k++)try{const d=await db();return await new Promise((s,n)=>{const t=d.transaction('k',modo),q=f(t.objectStore('k'));t.oncomplete=()=>s(q?.result);t.onerror=t.onabort=()=>n(t.error||q?.error)})}catch(e){aperto=null;if(k||e?.name==='QuotaExceededError')throw e}}
const idb={get:k=>con('readonly',o=>o.get(k)),set:(k,v)=>con('readwrite',o=>{o.put(v,k)}),del:k=>con('readwrite',o=>{o.delete(k)}),chiavi:()=>con('readonly',o=>o.getAllKeys())};

/* ---------- zip senza compressione, anche per video grandi: i Blob restano dove sono ---------- */
const T=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?n>>>1^0xEDB88320:n>>>1;return n>>>0}),PASSO=1<<22;
const crcBit=(c,b)=>{for(let i=0;i<b.length;i++)c=c>>>8^T[(c^b[i])&255];return c};
async function crc(b){if(!(b instanceof Blob))return(crcBit(-1,b)^-1)>>>0;let c=-1;for(let i=0;i<b.size;i+=PASSO)c=crcBit(c,new Uint8Array(await b.slice(i,i+PASSO).arrayBuffer()));return(c^-1)>>>0}
async function zip(files,passo){const te=new TextEncoder,parti=[],dir=[];let off=0,k=0;
 for(const [n,t] of files){const N=te.encode(n),B=typeof t==='string'?te.encode(t):t,L=B instanceof Blob?B.size:B.byteLength,c=await crc(B),h=(c0,x)=>{const d=new DataView(new ArrayBuffer(c0?46:30));let o=0;const s=v=>{d.setUint16(o,v,true);o+=2},l=v=>{d.setUint32(o,v,true);o+=4};l(c0?0x02014b50:0x04034b50);if(c0)s(20);s(20);s(0x800);s(0);s(0);s(0x5C21);l(c);l(L);l(L);s(N.length);s(0);if(c0){s(0);s(0);s(0);l(0);l(x)}return new Uint8Array(d.buffer)};
  if(off+L>4e9)throw{m:'il file supera i 4 GB. Salva le scansioni una per volta.'};parti.push(h(0),N,B);dir.push(h(1,off),N);off+=30+N.length+L;passo?.(++k/files.length)}
 const L0=dir.reduce((s,x)=>s+x.length,0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,L0,true);e.setUint32(16,off,true);return new Blob([...parti,...dir,e.buffer],{type:'application/zip'})}
/* legge anche gli zip rifatti dal computer, che di solito sono compressi */
async function apriZip(f){const coda=await f.slice(Math.max(0,f.size-65557)).arrayBuffer(),c=new DataView(coda);let i=coda.byteLength-22;while(i>=0&&c.getUint32(i,true)!==0x06054b50)i--;if(i<0)return null;
 const n=c.getUint16(i+10,true),L=c.getUint32(i+12,true),O=c.getUint32(i+16,true),d=new DataView(await f.slice(O,O+L).arrayBuffer()),td=new TextDecoder,m=new Map;let o=0;
 for(let k=0;k<n&&o+46<=d.byteLength;k++){if(d.getUint32(o,true)!==0x02014b50)break;const met=d.getUint16(o+10,true),lc=d.getUint32(o+20,true),nl=d.getUint16(o+28,true),xl=d.getUint16(o+30,true),cl=d.getUint16(o+32,true),off=d.getUint32(o+42,true),nome=td.decode(new Uint8Array(d.buffer,o+46,nl)).replace(/\\/g,'/');o+=46+nl+xl+cl;if(nome.endsWith('/'))continue;
  m.set(nome,async()=>{const t=new DataView(await f.slice(off,off+30).arrayBuffer()),a=off+30+t.getUint16(26,true)+t.getUint16(28,true),b=f.slice(a,a+lc);if(met===0)return b;if(met===8)return await new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();throw{m:'il file è compresso in un modo che non so leggere.'}})}
 /* se lo zip e' stato rifatto con una cartella attorno, la si toglie */
 const capo=[...m.keys()].find(k=>/(^|\/)chioma\.json$/.test(k)&&!k.includes('__MACOSX'));if(!capo)return null;const pre=capo.slice(0,-11);return{ha:k=>m.has(pre+k),blob:async k=>m.has(pre+k)?await m.get(pre+k)():null,json:async k=>m.has(pre+k)?JSON.parse(await(await m.get(pre+k)()).text()):null}}

/* oggetti con dentro array numerici: testo piu' un blocco binario */
const TIPI={Float32Array,Float64Array,Uint8Array,Uint8ClampedArray,Int16Array,Uint16Array,Int32Array,Uint32Array};
function spacca(o){const bin=[];let off=0;const testa=JSON.stringify(o,(k,v)=>{if(!ArrayBuffer.isView(v))return v;const r={$:v.constructor.name,o:off,n:v.length};bin.push(v);const p=(8-v.byteLength%8)%8;if(p)bin.push(new Uint8Array(p));off+=v.byteLength+p;return r});return{testa,bin:new Blob(bin)}}
function unisci(testa,buf){return JSON.parse(testa,(k,v)=>v&&typeof v==='object'&&TIPI[v.$]&&Number.isInteger(v.o)&&Number.isInteger(v.n)?new TIPI[v.$](buf.slice(v.o,v.o+v.n*TIPI[v.$].BYTES_PER_ELEMENT)):v)}
/* le copie salvate con la 3.0 scrivevano questi array come oggetti */
const ripara=(x,A)=>x==null||x instanceof A?x:Array.isArray(x)?A.from(x):typeof x==='object'?A.from(Object.values(x)):null;
function riparaSplat(g){if(!g)return g;for(const k of['peso','pieni'])if(g[k])g[k]=ripara(g[k],Float32Array);if(g.amb)g.amb={...g.amb,S:ripara(g.amb.S,Float32Array),cls:ripara(g.amb.cls,Uint8Array)};return g}
const pesoDi=o=>{let n=0;const w=x=>{if(!x||typeof x!=='object')return;if(ArrayBuffer.isView(x))n+=x.byteLength;else if(x instanceof Blob)n+=x.size;else for(const v of Object.values(x))w(v)};w(o);return n};

/* ---------- due versioni dello stesso modello ---------- */
const nube=r=>{const o=[];for(const b of r)for(const p of b.pl||b.p)o.push([p[0],p[1],p[2],b.r0||.01]);return o};
/* di quanti radianti girare A attorno al tronco perche' stia su B */
function rotazione(A,B){const a=nube(A).filter((_,i)=>i%2===0),b=nube(B);if(!a.length||!b.length)return{th:0,d:1};const costo=t=>{const c=Math.cos(t),s=Math.sin(t);let e=0;for(const p of a){const x=p[0]*c+p[2]*s,z=-p[0]*s+p[2]*c;let m=1;for(const q of b){const d=(x-q[0])**2+(p[1]-q[1])**2+(z-q[2])**2;if(d<m)m=d}e+=Math.min(.12,Math.sqrt(m))}return e/a.length};
 let t0=0,m=costo(0);for(let k=1;k<48;k++){const t=k*Math.PI/24,c=costo(t);if(c<m*.97){m=c;t0=t}}for(const w of[.06,.03,.015,.008])for(const s of[-w,w]){const c=costo(t0+s);if(c<m){m=c;t0+=s}}return{th:Math.atan2(Math.sin(t0),Math.cos(t0)),d:m}}
/* i tagli aggiunti a mano sul modello di prima passano sul ramo nuovo che sta nello stesso punto */
function riporta(A,piani,B,M){const era=A.rami,nuovi=B.rami,R=rotazione(era,nuovi),c=Math.cos(R.th),s=Math.sin(R.th),gira=p=>[p[0]*c+p[2]*s,p[1],-p[0]*s+p[2]*c],o={};let n=0,persi=0;
 const quota=(x,t)=>M.quota(x.rametti,M.caduti(x.rami,[t]))*100,dir=(b,t)=>M.norm(M.sub(M.punto(b,Math.min(1,t+.06)),M.punto(b,Math.max(0,t-.06))));
 for(const k in piani||{})for(const t of piani[k].tagli||[]){if(!t.mio||t.off)continue;const b=era.find(x=>x.id===t.ramo);if(!b||R.d>.05){persi++;continue}const q=gira(M.punto(b,t.t)),d0=gira(dir(b,t.t)),r=M.raggio(b,t.t),q0=quota(A,t),l=[];
  for(const x of nuovi){if((x.tipo==='tronco')!==(b.tipo==='tronco'))continue;const [tt,d]=M.vicino(x,q);if(d>.06)continue;const rr=M.raggio(x,tt),dd=dir(x,tt);if(rr>r*2.2||rr<r*.4||M.dot(dd,d0)<.35)continue;l.push([d+Math.abs(Math.log(rr/r))*.02,x.id,Math.max(.03,Math.min(.97,tt))])}
  /* sul ramo giusto il taglio toglie piu' o meno la stessa chioma: se ne toglie molta di piu' non e' lui, e un taglio sbagliato e' peggio di uno perso */
  const m=l.sort((x,y)=>x[0]-y[0]).find(x=>{const q1=quota(B,{ramo:x[1],t:x[2]});return q1<=q0*1.8+3&&q1>=q0*.35-2});if(!m){persi++;continue}(o[k]??=[]).push({...t,ramo:m[1],t:m[2]});n++}
 return{o,n,persi,th:R.th}}
root.Archivio={idb,zip,apriZip,spacca,unisci,riparaSplat,pesoDi,rotazione,riporta};
if(typeof module!=='undefined')module.exports=root.Archivio;
})(typeof window!=='undefined'?window:globalThis);

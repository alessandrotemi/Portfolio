/* Geometria dell'albero: dalle tracce 2D su più foto allo scheletro 3D.
   Unità: altezza della pianta = 1, base del tronco nell'origine, Y in alto.
   La foto a 0 gradi guarda la pianta da +Z; girando verso destra si passa per +X (90 gradi). */
(function(root){
const R=Math.PI/180,add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k],len=a=>Math.hypot(a[0],a[1],a[2]),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],norm=a=>mul(a,1/(len(a)||1));

/* foto: {w,h,ang,base:[x,y],cima:[x,y],k,m} con base e cima in millesimi.
   k corregge la scala della singola foto, m la distanza stimata dell'obiettivo (comune a tutte) */
const alt=f=>Math.max(1,(f.base[1]-f.cima[1])/1000*f.h);
/* distanza dalla pianta, in altezze: da quanto riempie il quadro con un obiettivo da telefono (circa 26 mm) */
const distanza=f=>Math.max(.75,Math.min(12,(f.m||1)/((f.base[1]-f.cima[1])/1000*(f.h>=f.w?1.32:1))));
const vista=(f,H)=>({ang:f.ang,D:distanza(f),h:Math.min(1,1.5/(H||4)),k:f.k||1});
const grezzo=(f,p)=>[(p[0]-f.base[0])/1000*f.w/alt(f),(f.base[1]-p[1])/1000*f.h/alt(f)];
const prof=(P,q)=>1/Math.max(.35,1-(P[0]*Math.sin(q.ang*R)+P[2]*Math.cos(q.ang*R))/q.D);
const proietta=(P,q)=>{const s=prof(P,q);return[(P[0]*Math.cos(q.ang*R)-P[2]*Math.sin(q.ang*R))*s,q.h+(P[1]-q.h)*s]};
const versoFoto=(f,P,H)=>{const q=vista(f,H),[u,v]=proietta(P,q);return[f.base[0]+u/q.k*alt(f)/f.w*1000,f.base[1]-v/q.k*alt(f)/f.h*1000]};

/* minimi quadrati su X,Z e media su Y, ripetuti togliendo ogni volta l'effetto della prospettiva.
   est è la stima di partenza e pesa poco */
function triangola(oss,vs,est,lam=.12,giri=7){
 let o=oss.slice(),P=est||null;
 for(;;){let solido=false,n=0;
  for(let g=0;g<giri;g++){let a=0,b=0,c=0,p=0,q=0,y=0;n=0;
   for(const s of o){const V=vs[s.f],t=V.ang*R,C=Math.cos(t),S=-Math.sin(t),w=s.k||1,z=P?prof(P,V):1,u=s.u*V.k/z,v=V.h+(s.v*V.k-V.h)/z;a+=w*C*C;b+=w*C*S;c+=w*S*S;p+=w*C*u;q+=w*S*u;y+=w*v;n+=w}
   solido=o.length>1&&a*c-b*b>.12;
   if(est){a+=lam;c+=lam;p+=lam*est[0];q+=lam*est[2];y+=lam*est[1];n+=lam}else{a+=1e-4;c+=1e-4}
   if(!n)return{P:est||[0,0,0],n:0,solido:false,err:0};
   const d=a*c-b*b,N=[(p*c-q*b)/d,y/n,(a*q-b*p)/d],mv=P?len(sub(N,P)):1;P=N;if(mv<.0008)break}
  let peggio=-1,mx=.08,err=0;o.forEach((s,i)=>{const V=vs[s.f],[u,v]=proietta(P,V),e=Math.hypot(u-s.u*V.k,v-s.v*V.k);err+=e*e;if(e>mx&&!(s.k>1)){mx=e;peggio=i}});
  if(o.length>2&&peggio>=0){o.splice(peggio,1);continue}
  return{P,n:o.length,solido,err:Math.sqrt(err/Math.max(1,o.length))}}}

const osservazioni=(rami,foto)=>{const l=[];for(const r of rami)for(let j=0;j<3;j++){const o=[];foto.forEach((f,i)=>{const p=r.v?.[i]?.[j];if(p){const [u,v]=grezzo(f,p);o.push({f:i,u,v,k:r.man?.[i]?.[j]?6:1})}});l.push({r,j,o})}return l};

/* scarto medio di riproiezione, con perdita robusta: un punto sbagliato non trascina gli altri */
function scarto(l,vs){let s=0,n=0;for(const q of l){const P=q.P=triangola(q.o,vs,q.P||null,1e-4,4).P;for(const o of q.o){const V=vs[o.f],e=proietta(P,V),d=(e[0]-o.u*V.k)**2+(e[1]-o.v*V.k)**2;s+=d/(1+d/.004);n++}}return n?s/n:0}

/* aggiusta insieme angoli, scala di ogni foto e distanza dell'obiettivo. La prima foto fissa il davanti.
   La prospettiva permette anche di capire se il giro era nel verso opposto */
function allinea(rami,foto,H){const l=osservazioni(rami,foto).filter(q=>q.o.length>2),fisso=foto.map(f=>({ang:f.ang,k:1,m:1}));
 if(foto.length<3||l.length<6)return{foto:fisso,girato:false};
 const prova=nom=>{l.forEach(q=>q.P=null);let x=nom.map(a=>({ang:a,k:1})),m=1;
  const costo=(y,z)=>scarto(l,y.map((v,i)=>vista({...foto[i],...v,m:z},H)))+y.reduce((s,v,i)=>s+((v.ang-nom[i])/20)**2*3e-5+((v.k-1)/.1)**2*2e-5,0)+Math.log(z)**2*1e-5;
  let c=1e9;for(const z of[.7,1,1.4,2,3]){const y=costo(x,z);if(y<c){c=y;m=z}}
  for(const p of[1,.5,.25,.12])for(let g=0;g<3;g++){let ok=false;const tenta=(y,z)=>{const q=costo(y,z);if(q<c-1e-9){x=y;m=z;c=q;ok=true;return true}};
   for(const d of[1+.25*p,1/(1+.25*p)])if(m*d>.6&&m*d<5)tenta(x,m*d);
   for(let i=0;i<x.length;i++){if(i)for(const d of[-9*p,9*p])if(Math.abs(x[i].ang+d-nom[i])<=28&&tenta(x.map((v,j)=>j===i?{...v,ang:v.ang+d}:v),m))break;
    for(const d of[-.06*p,.06*p])if(Math.abs(x[i].k+d-1)<.3&&tenta(x.map((v,j)=>j===i?{...v,k:v.k+d}:v),m))break}
   if(!ok)break}return{x,m,c}};
 const nom=foto.map(f=>f.ang),A=prova(nom),B=prova(nom.map(a=>2*nom[0]-a)),girato=B.c<A.c*.8,w=girato?B:A;
 return{foto:w.x.map(v=>({ang:(v.ang%360+360)%360,k:v.k,m:w.m})),girato,costi:[A.c,B.c]}}

/* curva di un ramo: quadratica che passa per i tre nodi */
/* i rami misurati dallo splat hanno una polilinea fitta 'pl' con il raggio in quarta posizione */
const suPl=(b,t)=>{const n=b.pl.length-1,x=Math.max(0,Math.min(1,t))*n,i=Math.min(n-1,x|0),f=x-i,A=b.pl[i],B=b.pl[i+1];return[0,1,2,3].map(j=>A[j]+(B[j]-A[j])*f)};
const punto=(b,t)=>{if(b.pl)return suPl(b,t).slice(0,3);const [A,M,E]=b.p,C=sub(mul(M,2),mul(add(A,E),.5));return add(add(mul(A,(1-t)**2),mul(C,2*t*(1-t))),mul(E,t*t))};
const verso=(b,t)=>{const h=.02;return norm(sub(punto(b,Math.min(1,t+h)),punto(b,Math.max(0,t-h))))};
const raggio=(b,t)=>b.pl?suPl(b,t)[3]*(b.kr||1):b.r0+(b.r1-b.r0)*t;
const vicino=(b,P)=>{let m=1e9,k=0;for(let i=0;i<=40;i++){const d=len(sub(punto(b,i/40),P));if(d<m){m=d;k=i/40}}return[k,m]};

/* dalle tracce allo scheletro ordinato e attaccato. H = altezza vera in metri */
function costruisci(rami,foto,H,circ){
 const vs=foto.map(f=>vista(f,H)),per={},out=[];for(const r of rami)per[r.id]=r;
 for(const r of rami){let q=r,n=0;while(q&&q.su&&per[q.su]&&n++<30)q=per[q.su];if(n>=30||(r.su&&!per[r.su])||r.su===r.id)r.su=null}
 const ord=[],vis=new Set,metti=r=>{if(vis.has(r.id))return;if(r.su)metti(per[r.su]);vis.add(r.id);ord.push(r)};rami.forEach(metti);
 const l=osservazioni(ord,foto),fatto={};let mis=0,tot=0,E=0,ne=0;
 for(const r of ord){const p=[],info=[];for(let j=0;j<3;j++){const q=l.find(x=>x.r===r&&x.j===j),e=r.p?.[j],t=triangola(q.o,vs,e||null);if(t.n===0&&!e&&!q.o.length)t.P=j?add(p[j-1],[0,.1,0]):[0,0,0];p.push(t.P.slice());info.push(t.solido);tot++;if(t.solido){mis++;E+=t.err;ne++}}
  const b={id:r.id,su:r.su,tipo:r.tipo,p,mis:info,d:r.d};
  if(b.su){const g=fatto[b.su],[t]=vicino(g,p[0]);b.t=Math.max(.02,Math.min(1,t>.93?1:t));b.p[0]=punto(g,b.t)}else{b.t=0;b.p[0][1]=0;const m=Math.hypot(b.p[0][0],b.p[0][2]);if(m>.12){b.p[0][0]*=.12/m;b.p[0][2]*=.12/m}}
  for(const j of[1,2])b.p[j][1]=Math.max(.01,b.p[j][1]);
  if(len(sub(b.p[2],b.p[0]))<.02)b.p[2]=add(b.p[0],[.01,.04,.01]);
  /* un nodo centrale fuori asse fa curve impossibili */
  const c=mul(add(b.p[0],b.p[2]),.5),L=len(sub(b.p[2],b.p[0])),v=sub(b.p[1],c),dv=len(v);if(dv>L*.4)b.p[1]=add(c,mul(v,L*.4/dv));
  fatto[b.id]=b;out.push(b)}
 let k=1;const tr=out.filter(b=>!b.su&&b.tipo==='tronco').sort((a,b)=>b.d-a.d)[0];if(circ&&tr&&tr.d)k=Math.max(.3,Math.min(3,circ/Math.PI/tr.d));
 for(const b of out){let r=(b.d||2)*k/200/H;if(b.su){const g=fatto[b.su];r=Math.min(r,raggio(g,b.t)*.92)}b.r0=Math.max(.002,Math.min(.09,r));b.cm=b.r0*200*H;
  const figli=out.filter(x=>x.su===b.id);b.r1=Math.max(.0014,b.r0*(figli.some(x=>x.t>.9)?.62:.3))}
 return{rami:out,misurati:tot?mis/tot:0,scarto:ne?E/ne:0}}

/* rametti: posizioni ripetibili, servono a pesare la chioma e a disegnarla */
const seme=s=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);return()=>((h=Math.imul(h^h>>>15,2246822507)+0x6D2B79F5|0),((h^h>>>13)>>>0)/4294967296)};
function rametti(rami){const out=[];for(const b of rami){if(b.tipo==='secco'||b.tipo==='tronco')continue;const L=len(sub(b.p[2],b.p[0])),q=seme(b.id),dir=b.tipo==='succhione'||b.tipo==='pollone',n=Math.max(2,Math.round(L*(dir?16:26))),da=rami.some(x=>x.su===b.id)?.45:.25;
 for(let i=0;i<n;i++){const t=n>1?da+(1-da)*i/(n-1):1,P=punto(b,t),V=verso(b,t),g=i*2.4+q()*.8,n1=norm(Math.abs(V[1])<.9?[V[2],0,-V[0]]:[1,0,0]),n2=[V[1]*n1[2]-V[2]*n1[1],V[2]*n1[0]-V[0]*n1[2],V[0]*n1[1]-V[1]*n1[0]];
  const lat=add(mul(n1,Math.cos(g)),mul(n2,Math.sin(g))),fin=i===n-1,D=norm(add(add(mul(V,fin?1:.75),mul(lat,fin?.1:.9)),[0,.35,0])),l=(dir?.025:.055)*(.75+q()*.5);
  out.push({b:b.id,t,P,E:add(P,mul(D,l)),D,l,peso:Math.max(.2,Math.min(1,(b.d||3)/5))})}}return out}

/* cosa cade: per ogni ramo la frazione da cui è tolto, 0 = tutto, null = resta */
function caduti(rami,tagli){const f={},m={};for(const c of tagli)if(m[c.ramo]===undefined||c.t<m[c.ramo])m[c.ramo]=c.t;
 for(const b of rami){let g=m[b.id]??null;if(g!==null&&g<.06)g=0;if(b.su){const s=f[b.su];if(s===0||(s!=null&&b.t>=s-.001))g=0}f[b.id]=g}return f}
const quota=(rm,cad)=>{let t=0,v=0;for(const r of rm){t+=r.peso;const g=cad[r.b];if(g!=null&&r.t>=g)v+=r.peso}return t?v/t:0};

/* rami non parenti che passano troppo vicini */
function sfregamenti(rami){const o=[];for(let i=0;i<rami.length;i++)for(let j=i+1;j<rami.length;j++){const a=rami[i],b=rami[j];if(a.su===b.id||b.su===a.id)continue;/* due rami che nascono vicini si toccano per forza all'attacco: conta solo se si incontrano piu' in la' */const vb=a.su&&vicino(b,punto(a,0))[1]<raggio(b,.2)+.06?.4:0,va=b.su&&vicino(a,punto(b,0))[1]<raggio(a,.2)+.06?.4:0;let m=1e9,ta=0,tb=0;for(let x=0;x<=14;x++)for(let y=0;y<=14;y++){const s=x/14,t=y/14;if(s<vb||t<va)continue;if(a.su&&a.su===b.su&&(s<.3||t<.3))continue;if(!a.su&&!b.su&&(s<.4||t<.4))continue;const d=len(sub(punto(a,s),punto(b,t)));if(d<m){m=d;ta=s;tb=t}}if(m<raggio(a,ta)+raggio(b,tb)+.012)o.push([a.id,b.id,+ta.toFixed(2),+tb.toFixed(2)])}return o}

/* OBJ in metri, Z in alto come Rhino: un oggetto per ramo più un disco per taglio */
function obj(rami,tagli,H,cad){const L=['# Potatura da foto - unita: metri, Z in alto'];let n=1;
 const tubo=(nome,b,a,z,k=1)=>{L.push('o '+nome);const S=10,N=10;for(let i=0;i<=S;i++){const t=a+(z-a)*i/S,P=punto(b,t),V=verso(b,t),u=norm(Math.abs(V[1])<.9?[V[2],0,-V[0]]:[1,0,0]),w=[V[1]*u[2]-V[2]*u[1],V[2]*u[0]-V[0]*u[2],V[0]*u[1]-V[1]*u[0]],r=raggio(b,t)*k;for(let j=0;j<N;j++){const g=j/N*2*Math.PI,q=add(P,add(mul(u,Math.cos(g)*r),mul(w,Math.sin(g)*r)));L.push(`v ${(q[0]*H).toFixed(4)} ${(-q[2]*H).toFixed(4)} ${(q[1]*H).toFixed(4)}`)}}
  for(let i=0;i<S;i++)for(let j=0;j<N;j++){const p=n+i*N+j,q=n+i*N+(j+1)%N;L.push(`f ${p} ${q} ${q+N} ${p+N}`)}
  L.push('f '+Array.from({length:N},(_,j)=>n+N-1-j).join(' '),'f '+Array.from({length:N},(_,j)=>n+S*N+j).join(' '));n+=(S+1)*N};
 const id=s=>String(s).replace(/[^A-Za-z0-9_-]/g,'_');
 for(const b of rami){const g=cad[b.id];if(g===0)tubo('da_togliere_'+id(b.id),b,0,1);else if(g==null)tubo('ramo_'+id(b.id),b,0,1);else{tubo('ramo_'+id(b.id),b,0,g);tubo('da_togliere_'+id(b.id),b,g,1)}}
 tagli.forEach((c,i)=>{const b=rami.find(x=>x.id===c.ramo);if(b)tubo('taglio_'+(i+1),b,Math.max(0,c.t-.008),Math.min(1,c.t+.008),1.9)});return L.join('\n')+'\n'}

/* camera vera (posa ricavata dall'allineamento): pianta -> millesimi della foto */
const inFoto=(f,P,H)=>{if(!f.posa)return versoFoto(f,P,H);const q=f.posa,g=f.tr,X=[P[0]/g.k+g.base[0],P[1]/g.k,P[2]/g.k+g.base[2]],c=[0,1,2].map(i=>q.R[i*3]*X[0]+q.R[i*3+1]*X[1]+q.R[i*3+2]*X[2]+q.t[i]),z=Math.max(.02,c[2]),x=c[0]/z,y=c[1]/z,r=x*x+y*y,d=1+r*(q.k1+q.k2*r),F=q.f*Math.max(f.w,f.h);return[500+F*d*x/f.w*1000,500+F*d*y/f.h*1000]};
/* profondita' dalla fotocamera, in altezze di pianta */
const lontano=(f,P)=>{if(!f.posa)return P?-(P[0]*Math.sin(f.ang*R)+P[2]*Math.cos(f.ang*R)):0;const q=f.posa,g=f.tr;return((q.R[6]*(P[0]/g.k+g.base[0])+q.R[7]*P[1]/g.k+q.R[8]*(P[2]/g.k+g.base[2]))+q.t[2])*g.k};
/* quanta parte del punto e' coperta da rami che stanno davanti */
const coperto=(f,P,rami,H)=>{const z=lontano(f,P),c=inFoto(f,P,H);for(const b of rami)for(let i=0;i<=24;i++){const p=punto(b,i/24),d=lontano(f,p);if(d<=0||d>z-raggio(b,i/24)*.75-.002)continue;const q=inFoto(f,p,H),r=raggio(b,i/24)/d*(f.posa?f.posa.f*Math.max(f.w,f.h):f.h)+f.w*.012;if(Math.hypot((q[0]-c[0])*f.w/1000,(q[1]-c[1])*f.h/1000)<r)return true}return false};
/* il collare: primo punto del ramo che esce dal legno del ramo che lo porta */
const collare=(b,rami,H)=>{const g=b.su&&rami.find(x=>x.id===b.su);if(!g)return .03;for(let i=1;i<=60;i++){const t=i/100,[k,d]=vicino(g,punto(b,t));if(d>raggio(g,k)+.012/(H||4))return t}return .05};
/* splat in formato PLY standard, Y in alto, metri */
function ply(S,si,H){const n=si.length,C=['x','y','z','nx','ny','nz','f_dc_0','f_dc_1','f_dc_2','opacity','scale_0','scale_1','scale_2','rot_0','rot_1','rot_2','rot_3'],h='ply\nformat binary_little_endian 1.0\nelement vertex '+n+'\n'+C.map(c=>'property float '+c).join('\n')+'\nend_header\n',t=new TextEncoder().encode(h),o=new Uint8Array(t.length+n*68),d=new DataView(o.buffer);o.set(t);let p=t.length;const w=v=>{d.setFloat32(p,v,true);p+=4};
 for(const i of si){const q=i*11,a=[S[q+4],S[q+5],S[q+6]],l=Math.hypot(...a),s=S[q+3],u=l>1e-7?a.map(v=>v/l):[1,0,0],o1=Math.max(.002,Math.min(.998,S[q+10]));w(S[q]*H);w(S[q+1]*H);w(S[q+2]*H);w(0);w(0);w(0);for(let j=0;j<3;j++)w((S[q+7+j]-.5)/.28209479);w(Math.log(o1/(1-o1)));w(Math.log(Math.hypot(s,l)*H));w(Math.log(s*H));w(Math.log(s*H));let r=[1+u[0],0,-u[2],u[1]];if(r[0]<1e-5)r=[0,0,1,0];const m=Math.hypot(...r);r.forEach(v=>w(v/m))}return o}
root.Modello={collare,coperto,lontano,inFoto,ply,versoFoto,proietta,triangola,allinea,costruisci,punto,verso,raggio,vicino,rametti,caduti,quota,sfregamenti,obj,add,sub,mul,len,norm,dot};
if(typeof module!=='undefined')module.exports=root.Modello;
})(typeof window!=='undefined'?window:globalThis);

/* Dallo splat all'albero: isola la pianta e ne ricava rami, attacchi e spessori */
(function(root){
const d3=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
class Griglia{constructor(h){this.h=h;this.m=new Map}k(i,j,k){return(i+512)*1048576+(j+512)*1024+(k+512)}add(p,i){const h=this.h,k=this.k(Math.floor(p[0]/h),Math.floor(p[1]/h),Math.floor(p[2]/h));const l=this.m.get(k);l?l.push(i):this.m.set(k,[i])}
 vicini(p,f){const h=this.h,a=Math.floor(p[0]/h),b=Math.floor(p[1]/h),c=Math.floor(p[2]/h);for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(let k=-1;k<2;k++){const l=this.m.get(this.k(a+i,b+j,c+k));if(l)for(const q of l)f(q)}}}
class Coda{constructor(){this.a=[]}push(k,v){const a=this.a;let i=a.length;a.push([k,v]);while(i){const p=i-1>>1;if(a[p][0]<=k)break;a[i]=a[p];i=p}a[i]=[k,v]}pop(){const a=this.a,t=a[0],x=a.pop();if(a.length){let i=0;for(;;){let c=2*i+1;if(c>=a.length)break;if(c+1<a.length&&a[c+1][0]<a[c][0])c++;if(a[c][0]>=x[0])break;a[i]=a[c];i=c}a[i]=x}return t}get n(){return this.a.length}}
/* S: 11 numeri per gaussiana (x y z s ax ay az r g b o). opz: {r,suolo,cx,cz,cima} */
function estrai(S,opz={}){const n=S.length/11,R=opz.r??.72,y0=opz.suolo??.018,cx=opz.cx||0,cz=opz.cz||0,cima=opz.cima??3,bg=opz.bg,h=.0075;
 const tenuti=[];for(let i=0;i<n;i++){const o=i*11,x=S[o]-cx,y=S[o+1],z=S[o+2]-cz;if(S[o+10]<.22||y<y0||y>cima||x*x+z*z>R*R)continue;const s=S[o+3],a=Math.hypot(S[o+4],S[o+5],S[o+6]);if(s>.035||(s>.02&&a<s*2&&y>.25))continue;if(bg){const c=Math.abs(S[o+7]-bg[0])+Math.abs(S[o+8]-bg[1])+Math.abs(S[o+9]-bg[2]);if(c<.16&&s>.004)continue}tenuti.push(i)}
 /* nodi: celle di lato h con baricentro pesato */
 const cel=new Map,nodo=[];const metti=(p,w,s,i)=>{const k=`${Math.floor(p[0]/h)},${Math.floor(p[1]/h)},${Math.floor(p[2]/h)}`;let q=cel.get(k);if(!q){q={p:[0,0,0],w:0,s:0};cel.set(k,q);nodo.push(q)}for(let j=0;j<3;j++)q.p[j]+=p[j]*w;q.w+=w;q.s+=s*w};
 for(const i of tenuti){const o=i*11,a=[S[o+4],S[o+5],S[o+6]],l=Math.hypot(...a),m=Math.min(8,Math.ceil(l*1.25/h)),w=S[o+10];for(let k=-m;k<=m;k++){const t=m?k/m*1.25:0,p=[S[o]+a[0]*t,S[o+1]+a[1]*t,S[o+2]+a[2]*t];if(p[1]>=y0*.6)metti(p,w*Math.exp(-t*t*.5)/(2*m+1),S[o+3],i)}}
 let N=nodo.filter(q=>q.w>.12);for(const q of N){for(let j=0;j<3;j++)q.p[j]/=q.w;q.s/=q.w}
 if(N.length<30)return null;
 const col=h*2.7,G=new Griglia(col);N.forEach((q,i)=>G.add(q.p,i));const ad=N.map(()=>[]);N.forEach((q,i)=>G.vicini(q.p,j=>{if(j>i){const d=d3(q.p,N[j].p);if(d<col){ad[i].push([j,d]);ad[j].push([i,d])}}}));
 /* componenti connesse, poi ponti sui vuoti fino a 'salto' */
 const comp=new Int32Array(N.length).fill(-1);let nc=0;const inf=[];for(let i=0;i<N.length;i++){if(comp[i]>=0)continue;const c=nc++,st=[i];comp[i]=c;const I={n:0,lo:1e9,hi:-1e9,pl:null};while(st.length){const a=st.pop();I.n++;const p=N[a].p;if(p[1]<I.lo){I.lo=p[1];I.pl=a}I.hi=Math.max(I.hi,p[1]);for(const [b]of ad[a])if(comp[b]<0){comp[b]=c;st.push(b)}}inf.push(I)}
 let main=0,mv=-1;inf.forEach((I,c)=>{const p=N[I.pl].p,v=(I.hi-I.lo)*Math.sqrt(I.n)*(I.lo<.12?1:.25)/(1+3*Math.hypot(p[0]-cx,p[2]-cz));if(v>mv){mv=v;main=c}});
 const base=N[inf[main].pl].p.slice(),unito=new Uint8Array(nc);unito[main]=1;/* chi nasce da terra accanto alla base si aggancia al suolo, non al fusto vicino */const daTerra=inf.map((I,c)=>{const p=N[I.pl].p;return c!==main&&I.lo<y0+.022&&I.hi-I.lo>.07&&Math.hypot(p[0]-base[0],p[2]-base[2])<.13});const salto=opz.salto??.055;
 {const B=new Griglia(salto);N.forEach((q,i)=>B.add(q.p,i));const Q=new Coda,spingi=c=>{for(let i=0;i<N.length;i++)if(comp[i]===c)B.vicini(N[i].p,j=>{if(!unito[comp[j]]){const d=d3(N[i].p,N[j].p);if(d<salto)Q.push(d,[i,j])}})};spingi(main);daTerra.forEach((v,c)=>{if(v){unito[c]=1;spingi(c)}});while(Q.n){const [d,[i,j]]=Q.pop(),c=comp[j];if(unito[c]||inf[c].n<3||daTerra[c])continue;const costo=d+d*d*22;ad[i].push([j,costo]);ad[j].push([i,costo]);unito[c]=1;spingi(c)}}
 /* radice virtuale a terra: raccoglie i fusti e i polloni che partono vicino alla base */
 const rad=N.length;N.push({p:[base[0],0,base[2]],w:1,s:.004});ad.push([]);const bassi=[];N.forEach((q,i)=>{if(i<rad&&q.p[1]<y0+.03&&Math.hypot(q.p[0]-base[0],q.p[2]-base[2])<.13)bassi.push(i)});
 const alto=c=>inf[c].hi-inf[c].lo;for(const i of bassi){if(comp[i]===main||daTerra[comp[i]]){const d=d3(N[i].p,N[rad].p);ad[rad].push([i,d*1.6]);ad[i].push([rad,d*1.6]);if(!unito[comp[i]]){unito[comp[i]]=1}}}
 if(!ad[rad].length){ad[rad].push([inf[main].pl,.01]);ad[inf[main].pl].push([rad,.01])}
 const D=new Float64Array(N.length).fill(1e9),pre=new Int32Array(N.length).fill(-1);D[rad]=0;{const Q=new Coda;Q.push(0,rad);while(Q.n){const [k,a]=Q.pop();if(k>D[a])continue;for(const [b,w]of ad[a]){const q=k+w*(1+.6*Math.max(0,N[a].p[1]-N[b].p[1])/w*.5);if(q<D[b]){D[b]=q;pre[b]=a;Q.push(q,b)}}}}
 /* cammini piu' lunghi, uno alla volta, finche' coprono la pianta */
 const usato=new Int32Array(N.length).fill(-1),coperto=new Uint8Array(N.length),GG=new Griglia(.045);N.forEach((q,i)=>GG.add(q.p,i));const ord=[...N.keys()].filter(i=>D[i]<1e8&&i!==rad).sort((a,b)=>D[b]-D[a]),rami=[];
 const minL=opz.minimo??.028;
 for(const cap of ord){if(coperto[cap])continue;const v=[];let a=cap;while(a>=0&&usato[a]<0){v.push(a);a=pre[a]}const at=a;const L=D[cap]-(at>=0?D[at]:0);
  const cop=(i,r)=>GG.vicini(N[i].p,j=>{if(!coperto[j]&&d3(N[i].p,N[j].p)<r)coperto[j]=1});
  if(L<minL||v.length<4){cop(cap,.011);continue}const id=rami.length;v.reverse();for(const i of v){usato[i]=id;cop(i,.0125+N[i].s*1.2)}
  rami.push({id,at,su:at>=0&&at!==rad?usato[at]:-1,v:at>=0?[at,...v]:v,L})}
 /* curve lisce a passo costante */
 const liscia=(P,g)=>{for(let k=0;k<g;k++){const Q=P.map(p=>p.slice());for(let i=1;i<P.length-1;i++)for(let j=0;j<3;j++)Q[i][j]=P[i-1][j]*.25+P[i][j]*.5+P[i+1][j]*.25;P=Q}return P};
 const ricamp=(P,m)=>{const s=[0];for(let i=1;i<P.length;i++)s.push(s[i-1]+d3(P[i],P[i-1]));const L=s[s.length-1]||1e-9,o=[];let k=0;for(let i=0;i<=m;i++){const t=L*i/m;while(k<P.length-2&&s[k+1]<t)k++;const f=(t-s[k])/((s[k+1]-s[k])||1);o.push([0,1,2].map(j=>P[k][j]+(P[k+1][j]-P[k][j])*Math.max(0,Math.min(1,f))))}return[o,L]};
 const M=24;for(const r of rami){[r.pl,r.L]=ricamp(liscia(ricamp(r.v.map(i=>N[i].p),Math.max(8,Math.min(90,r.v.length)))[0],5),M)}
 /* attacco esatto sul padre */
 const sulla=(pl,p)=>{let m=1e9,t=0,q=null;for(let i=0;i<M;i++){const a=pl[i],b=pl[i+1],v=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],l=v[0]**2+v[1]**2+v[2]**2+1e-12;let f=((p[0]-a[0])*v[0]+(p[1]-a[1])*v[1]+(p[2]-a[2])*v[2])/l;f=f<0?0:f>1?1:f;const c=[a[0]+v[0]*f,a[1]+v[1]*f,a[2]+v[2]*f],d=d3(c,p);if(d<m){m=d;t=(i+f)/M;q=c}}return[t,q,m]};
 for(const r of rami){if(r.su>=0){const [t,q]=sulla(rami[r.su].pl,r.pl[0]);r.t=t;r.pl[0]=q}else r.t=0}
 /* spessore: quanto copre il ramo visto di lato. Integrale dell'opacita' lungo la sezione, diviso due */
 const SG=new Griglia(.05),pp=[];rami.forEach((r,ri)=>r.pl.forEach((p,i)=>{SG.add(p,pp.length);pp.push([ri,i,p])}));const chi=new Map,di=rami.map(()=>[]);
 for(const g of tenuti){const o=g*11,p=[S[o],S[o+1],S[o+2]];let m=.05,b=-1;SG.vicini(p,k=>{const d=d3(pp[k][2],p)-rami[pp[k][0]].L*.004;if(d<m){m=d;b=k}});if(b<0)continue;const ri=pp[b][0],[t,,d]=sulla(rami[ri].pl,p);chi.set(g,[ri,t,d]);if(d<.03)di[ri].push(g)}
 const eps=.3/((opz.f||288)**2),sez=(ri,k)=>{const P=rami[ri].pl,c=P[k],A=P[Math.max(0,k-1)],B=P[Math.min(M,k+1)],l=d3(A,B)||1e-9,T=[0,1,2].map(j=>(B[j]-A[j])/l),u0=Math.abs(T[1])<.9?[T[2],0,-T[0]]:[0,T[2],-T[1]],lu=Math.hypot(...u0),U=u0.map(v=>v/lu),W=[T[1]*U[2]-T[2]*U[1],T[2]*U[0]-T[0]*U[2],T[0]*U[1]-T[1]*U[0]],G2=[];
  for(const g of di[ri]){const o=g*11,v=[S[o]-c[0],S[o+1]-c[1],S[o+2]-c[2]],t=v[0]*T[0]+v[1]*T[1]+v[2]*T[2],a=[S[o+4],S[o+5],S[o+6]],at=a[0]*T[0]+a[1]*T[1]+a[2]*T[2],vt=S[o+3]**2+eps+at*at;const e=Math.exp(-t*t/2/vt);if(e<.06)continue;G2.push([v,a,S[o+3]**2+eps,S[o+10]*e])}
  if(G2.length<2)return null;let tot=0;const n=4;for(let h=0;h<n;h++){const f=h/n*Math.PI,E=[0,1,2].map(j=>U[j]*Math.cos(f)+W[j]*Math.sin(f));let q=0;for(let x=-.036;x<=.036;x+=.0012){let tr=1;for(const [v,a,s2,w]of G2){const z=v[0]*E[0]+v[1]*E[1]+v[2]*E[2]-x,ae=a[0]*E[0]+a[1]*E[1]+a[2]*E[2],V=s2+ae*ae*.3;tr*=1-w*Math.exp(-z*z/2/V)}q+=(1-tr)*.0012}tot+=q/2}return tot/n};
 rami.forEach((r,i)=>{const ks=[3,6,9,12,15,18,21],q=ks.map(k=>[k/M,sez(i,k)]).filter(v=>v[1]!=null);let a=.003,b=.0015;if(q.length>1){/* retta robusta: mediana delle pendenze */const pe=[];for(let x=0;x<q.length;x++)for(let y=x+1;y<q.length;y++)pe.push((q[y][1]-q[x][1])/(q[y][0]-q[x][0]));pe.sort((x,y)=>x-y);const m=Math.min(0,pe[pe.length>>1]),c=q.map(v=>v[1]-m*v[0]).sort((x,y)=>x-y)[q.length>>1];a=c;b=c+m}else if(q.length)a=q[0][1],b=a*.5;a=Math.max(.0015,a);b=Math.max(.001,Math.min(b,a));if(r.su>=0){const P=rami[r.su];a=Math.min(a,(P.r0+(P.r1-P.r0)*r.t)*.95)}r.r0=a;r.r1=Math.min(b,a)});
 return{rami,base,chi,tenuti,M}}
/* scala: altezza pianta = 1, nomi leggibili, i rametti sotto la soglia restano senza nome */
function ordina(E,maxNomi=30){const {rami,base}=E;let y=0;for(const r of rami)for(const p of r.pl)y=Math.max(y,p[1]);const k=1/y,T=p=>[(p[0]-base[0])*k,p[1]*k,(p[2]-base[2])*k];
 const peso=rami.map(r=>r.L);for(let i=rami.length-1;i>=0;i--)if(rami[i].su>=0)peso[rami[i].su]+=peso[i];
 const cand=rami.map((r,i)=>i).filter(i=>rami[i].L*k>(rami[i].su<0?.09:.115)).sort((a,b)=>peso[b]-peso[a]).slice(0,maxNomi),nome=new Map;const ok=new Set(cand);for(const i of cand){let p=rami[i].su;while(p>=0&&!ok.has(p)){ok.add(p);p=rami[p].su}}
 const L=['F','R'];let nf=0,nr=0,np=0;[...ok].sort((a,b)=>peso[b]-peso[a]).forEach(i=>{const r=rami[i];nome.set(i,r.su<0?(peso[i]*k>.75?'F'+ ++nf:'P'+ ++np):'R'+ ++nr)});
 const out=[],ram=[];rami.forEach((r,i)=>{const pl=r.pl.map((p,j)=>[...T(p),(r.r0+(r.r1-r.r0)*j/E.M)*k]);
  if(nome.has(i)){const v=[pl[E.M][0]-pl[0][0],pl[E.M][1]-pl[0][1],pl[E.M][2]-pl[0][2]],inc=Math.atan2(v[1],Math.hypot(v[0],v[2]))*57.3,liberi=rami.filter(q=>q.su===i).length,sott=pl[0][3]<.0065;const tipo=r.su<0?(nome.get(i)[0]==='F'?'tronco':'pollone'):inc>70&&sott&&pl[0][1]<.62&&peso[i]-r.L<r.L*1.2?'succhione':r.L*k>.32||pl[0][3]>.0075?'principale':'secondario';out.push({i,id:nome.get(i),su:r.su<0?null:nome.get(r.su),tipo,t:r.t,pl,p:[pl[0],pl[E.M/2],pl[E.M]].map(q=>q.slice(0,3)),r0:pl[0][3],r1:pl[E.M][3],mis:[1,1,1]})}
  else{let p=i,t=0;while(!nome.has(p)){t=rami[p].t;p=rami[p].su;if(p<0)break}if(p>=0)ram.push({b:nome.get(p),t,P:pl[0].slice(0,3),E:pl[E.M].slice(0,3),l:r.L*k,peso:Math.max(.3,r.L*k/.06),i})}});
 out.sort((a,b)=>(a.su?1:0)-(b.su?1:0));return{rami:out,rametti:ram,k,base}}
root.Scheletro={estrai,ordina,Griglia,d3};if(typeof module!=='undefined')module.exports=root.Scheletro;
})(typeof self!=='undefined'?self:globalThis);

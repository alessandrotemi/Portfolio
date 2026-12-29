/* Proposta dei tagli senza rete: regole di arboricoltura applicate ai rami misurati.
   Limiti: quanta chioma si toglie dipende da eta' e specie, quanto e' larga la ferita da come la specie la chiude. */
(function(root){
const M=root.Modello||(typeof require!=='undefined'?require('./modello.js'):null);
const LIV=['facile','migliore','massimo','radicale'];
/* percentuale massima di chioma per stagione, EAS 01:2021: 20% giovane-adulta, 10% matura */
const tetto=(sp,eta)=>{const b=eta==='matura'?10:eta==='giovane'?30:20;return sp&&sp.forza===0?Math.min(b,10):b};
const maxFerita=sp=>sp&&sp.ferite==='B'?10:5;
const ore=t=>{const h=t.reduce((s,c)=>s+(c.cm<2.5?.05:c.cm<5?.15:c.cm<10?.4:1)*(c.y>2.2?1.7:1),.35);return h};
const durata=h=>h<.75?'30–45 min':h<1.5?'circa 1 ora':h<3?'2–3 ore':h<6?'mezza giornata':h<9?'una giornata':'più giorni';
/* toglie i tagli che un altro taglio, piu' in basso sullo stesso legno, rende inutili */
const pulisci=(rami,t)=>{const c=M.caduti(rami,t.map(x=>({ramo:x.ramo,t:x.t}))),per=new Map(rami.map(b=>[b.id,b]));return t.filter((x,i)=>{const b=per.get(x.ramo);if(!b)return false;const s=b.su?c[b.su]:null;return!(s===0||(s!=null&&b.t>=s-.001))&&!t.some((y,j)=>j!==i&&y.ramo===x.ramo&&(y.t<x.t||y.t===x.t&&j<i))})};
function analisi(rami,rametti,H){const out={},sf=M.sfregamenti(rami);for(const b of rami){const c=M.caduti(rami,[{ramo:b.id,t:0}]),p=b.p[0],e=b.p[2],v=M.sub(e,p),L=M.len(v)||1,r0=Math.hypot(p[0],p[2]),r1=Math.hypot(e[0],e[2]),g=b.su&&rami.find(x=>x.id===b.su);
  out[b.id]={b,q:M.quota(rametti,c)*100,y:p[1]*H,cima:e[1]*H,L:L*H,incl:Math.asin(Math.max(-1,Math.min(1,v[1]/L)))*57.3,dentro:r1<r0-.02&&b.su&&r0>.05,rap:g?b.cm/Math.max(.5,g.cm):0,figli:rami.filter(x=>x.su===b.id).length}}
 for(const [a,b] of sf){const x=out[a],y=out[b],m=x.q<=y.q?x:y;if(m.b.su||m.b.tipo!=='tronco')(m.sfrega??=[]).push(m===x?b:a)}return out}
const TIT={secco:'Ramo secco',succhione:'Succhione',pollone:'Pollone alla base',sfrega:'Ramo che si tocca con un altro',dentro:'Ramo rivolto verso l’interno',doppio:'Doppia cima',lungo:'Ramo lungo e sbilanciato',basso:'Ramo basso',denso:'Ramo in zona fitta',rinnovo:'Fusto da rinnovare',riduci:'Branca da togliere alla biforcazione',abbassa:'Cima da abbassare',stringi:'Ramo da accorciare',gemma:'Punta da spuntare',tappa:'Branca da togliere prima della cima'};
const PER={secco:'È morto: si toglie sempre, in ogni stagione.',succhione:'Cresce dritto, ruba luce e non diventerà un ramo utile.',pollone:'Nasce dal piede e toglie forza alla pianta.',sfrega:'La corteccia si ferisce dove i rami si toccano.',dentro:'Chiude il centro della chioma e fa ombra agli altri.',doppio:'Due cime che competono formano un punto debole.',lungo:'Pesa in punta. Si toglie al collare o si accorcia fino a un laterale.',basso:'Toglierlo alza la chioma e libera il passaggio.',denso:'Toglierlo porta luce e aria all’interno.',rinnovo:'Lascia il posto ai getti giovani dalla base.',riduci:'Troppo alto o troppo largo: si toglie alla biforcazione, la guida passa al ramo che resta.',abbassa:'Taglia appena sopra il laterale che resta: sarà lui la nuova cima.',stringi:'Taglia appena sopra il laterale che resta, rivolto verso l’esterno.',tappa:'Prepara il taglio della cima: togliendola un anno prima, l’ultimo taglio pesa meno sulla pianta.',gemma:'Legno sottile: taglia appena sopra una gemma che guarda verso l’esterno.'};
/* ---------- radicale ----------
   Riduzione vera: la pianta torna piu' bassa e piu' stretta. Ogni taglio cade appena sopra un laterale spesso almeno un terzo
   del ramo accorciato (European Tree Pruning Standard, ANSI A300), con ferite entro 10 cm, mai piu' di un quarto di chioma per volta.
   Gli arbusti che ricacciano dal ceppo si rinnovano invece dal basso (RHS, renovation pruning). */
const RID={1:.2,2:.28,3:.36},TOT={1:36,2:46,3:55};
function radicaleDi(sp,rami,rametti,H,eta,base,forte=[]){const f=sp?sp.forza:1,cm=(b,t)=>M.raggio(b,t)*200*H,per=new Map(rami.map(b=>[b.id,b])),ceppi=rami.filter(b=>!b.su&&b.tipo!=='secco'&&b.tipo!=='pollone'),lung=b=>b.pl?b.pl.reduce((s,p,i)=>i?s+M.len(M.sub(p.slice(0,3),b.pl[i-1].slice(0,3))):0,0):M.len(M.sub(b.p[2],b.p[0]));
 const vuoto=k=>({tagli:[],modo:k,anni:1,prima:1,dopo:1});if(!f)return vuoto('no');if(!rami.length)return vuoto('niente');
 const basso=sp?['arbusto','suffrutice','rampicante'].includes(sp.cat):H<3&&ceppi.length>=3,fuSteli=rami.filter(b=>!b.su&&b.tipo!=='secco');
 const q=t=>M.quota(rametti,M.caduti(rami,t.map(c=>({ramo:c.ramo,t:c.t}))))*100,cima=t=>{const c=M.caduti(rami,t),v=rametti.filter(r=>!(c[r.b]!=null&&r.t>=c[r.b])).map(r=>r.E[1]);return v.length?Math.max(...v):.02},prima=cima([]);
 /* 1. rinnovo dal ceppo: un terzo degli steli per anno, i piu' vecchi per primi; tutti insieme solo se la specie lo regge */
 if(basso&&f>=2&&fuSteli.length>=3){const una=f===3&&(!sp||sp.fonti.includes('r')),hc=Math.min(.25,(sp&&sp.cat==='rampicante'?.4:.18)/H),l=fuSteli.slice().sort((a,b)=>b.r0-a.r0),n=una?1:3,passo=Math.ceil(l.length/n);
  const tagli=l.map((b,i)=>{let t=.03;for(let k=1;k<=60;k++)if(M.punto(b,k/60)[1]>=hc){t=k/60;break}return{ramo:b.id,t:Math.min(.9,Math.max(.03,t)),motivo:'rinnovo',anno:una?1:1+Math.floor(i/passo),cm:cm(b,t),y:M.punto(b,t)[1]*H}});
  return{tagli,modo:una?'ceppo':'terzi',anni:una?1:3,prima,dopo:una?hc:cima(tagli),hc:hc*H}}
 /* 2. riduzione su laterali */
 const red=(basso?{1:.22,2:.38,3:.5}[f]:RID[f])*(eta==='matura'?.75:eta==='giovane'?.85:1),tot=basso?{1:36,2:55,3:65}[f]:TOT[f]*(eta==='matura'?.75:1),lim=(f>=3||sp?.ferite==='B'?12:10)*(H>10?1.25:1),ys=rametti.map(r=>r.E[1]).sort((a,b)=>a-b),yb=ys[Math.floor(ys.length*.08)]||0,Ht=prima-red*Math.min(prima,(prima-yb)*(basso?1.5:1.3));
 const pesoT=rametti.reduce((s,r)=>s+r.peso,0)||1,cx=rametti.reduce((s,r)=>s+r.E[0]*r.peso,0)/pesoT,cz=rametti.reduce((s,r)=>s+r.E[2]*r.peso,0)/pesoT,rag=p=>Math.hypot(p[0]-cx,p[2]-cz),rs=rametti.map(r=>rag(r.E)).sort((a,b)=>a-b),Rt=Math.max(.12,(rs[Math.floor(rs.length*.92)]||.3)*(1-red*.55)),fuori=p=>Math.max(p[1]/Ht,rag(p)/Rt);
 const figli=new Map(rami.map(b=>[b.id,rami.filter(x=>x.su===b.id&&x.tipo!=='secco')])),corti=new Map(rami.map(b=>[b.id,rametti.filter(r=>r.b===b.id&&!r.asta)])),L=new Map(rami.map(b=>[b.id,lung(b)||.01]));
 /* un taglio che da solo toglie piu' di un quarto di chioma si puo' fare solo a tappe. Si prova con e senza, e si tiene il piano che abbassa di piu' */
 const passo=f===1?15:eta==='matura'?16:22,prova=soglia=>{
 let T=base.filter(c=>['secco','pollone','succhione','sfrega'].includes(c.motivo)).map(c=>({...c,anno:1})),bloccate=new Set;const minimo=Math.min(.45,prima*.45);
 const pul=t=>pulisci(rami,t);
 /* tutti i punti in cui si puo' accorciare risalendo dalla punta verso il tronco */
 const punti=(b,t)=>{const o=[];for(let g=0;b&&g<30;g++){const Lb=L.get(b.id),largo=x=>Math.min(.12,(M.raggio(b,x)+.012/H)/Lb);
   for(const k of figli.get(b.id))if(k.t<t-.02){const tc=Math.min(.97,k.t+largo(k.t));if(tc<t)o.push({ramo:b.id,t:tc,lat:k.id,rap:cm(k,0)/Math.max(.3,cm(b,tc)),fl:k})}
   /* su rami sottili basta un rametto o una gemma */
   for(const r of corti.get(b.id))if(r.t<t-.03){const tc=Math.min(.97,r.t+largo(r.t));if(tc<t&&cm(b,tc)<=2.6)o.push({ramo:b.id,t:tc,lat:null,rap:.4})}
   /* legno sottile: si puo' tagliare sopra una gemma, appena dentro la nuova sagoma */
   for(let k=1;k<=24;k++){const tc=t*(1-k/25);if(cm(b,tc)>2.2)break;if(fuori(M.punto(b,tc))<=1){o.push({ramo:b.id,t:tc,lat:'gemma',rap:.34});break}}
   if(b.su){const g2=per.get(b.su),altri=figli.get(b.su).some(x=>x!==b)||b.t<.9;if(altri)o.push({ramo:b.id,t:M.collare(b,rami,H),lat:'collare',rap:1});t=b.t;b=g2}else break}return o};
 for(let giro=0;giro<60&&T.length<24;giro++){const c=M.caduti(rami,T),vive=rametti.filter(r=>!bloccate.has(r)&&!(c[r.b]!=null&&r.t>=c[r.b])).map(r=>[r,r.E[1]/Ht>1.02?r.E[1]/Ht+9:rag(r.E)/Rt]).filter(x=>x[1]>1.05).sort((a,b)=>b[1]-a[1]);if(!vive.length)break;
  const [r]=vive[0],q0=q(T);let best=null;for(const p of punti(per.get(r.b),r.t)){const b=per.get(p.ramo),P=M.punto(b,p.t),d=cm(b,p.t);if(d>lim||P[1]<minimo*(basso?.35:1)&&P[1]<.8*Ht||p.rap<.25)continue;if(c[p.ramo]!=null&&c[p.ramo]<=p.t)continue;
    if(q([{ramo:p.ramo,t:p.t}])>soglia)continue;const N=pul(T.concat({ramo:p.ramo,t:p.t})),q1=q(N),dq=q1-q0;if(q1>tot||dq>22||dq<=0)continue;/* meglio: resta dentro la nuova sagoma, toglie poco, ferita piccola, laterale robusto */const e=fuori(P),v=Math.max(0,e-1)*60+Math.max(0,.75-e)*25+dq*.6+d*.35-Math.min(.8,p.rap)*4+(p.lat==='collare'?3:0);if(!best||v<best.v)best={v,N,p,P,d}}
  if(!best){bloccate.add(r);continue}T=best.N;const x=T.find(y=>y.ramo===best.p.ramo&&y.t===best.p.t);Object.assign(x,{motivo:best.p.lat==='gemma'?'gemma':best.p.lat==='collare'?'riduci':rag(best.P)/Rt>best.P[1]/Ht?'stringi':'abbassa',lat:best.p.lat,cm:best.d,y:best.P[1]*H})}
 /* la radicale non puo' togliere meno della massima: se la riduzione si ferma presto, si parte dai tagli della massima */
 T=pul(T);for(const c of forte){if(q(T)>=q(forte)+3)break;const N=pul(T.concat({...c,anno:1}));if(N.length<=26&&q(N)<=tot)T=N}
 for(const c of T){const b=per.get(c.ramo);c.cm=cm(b,c.t);c.y=M.punto(b,c.t)[1]*H}
 /* tappe: gli anni prima si tolgono alla forcella i rami portati dalla cima, cosi' il taglio finale resta sotto il quarto */
 for(const c of T.slice()){const d=q([c]);if(d<=24)continue;const l=figli.get(c.ramo).filter(x=>x.t>c.t+.001&&!T.some(y=>y.ramo===x.id)).map(x=>{const t=M.collare(x,rami,H);return{ramo:x.id,t,motivo:'tappa',per:c.ramo,cm:cm(x,t),y:M.punto(x,t)[1]*H,d:q([{ramo:x.id,t}])}}).filter(x=>x.cm<=lim&&x.d<=22&&x.d>.4).sort((a,b)=>b.d-a.d),acc=[];while(l.length&&d-q(acc)>20&&acc.length<9)acc.push(l.shift());if(d-q(acc)<=24){c.finale=true;T.push(...acc)}else T=T.filter(x=>x!==c)}
 /* 3. anni: prima il risanamento, poi le tappe, poi le cime piu' alte; nessun anno supera il quarto di chioma */
 const ord={secco:0,pollone:1,succhione:2,sfrega:3,tappa:4},pos=c=>c.finale?99:ord[c.motivo]??9;T.sort((a,b)=>pos(a)-pos(b)||b.y-a.y);
 let anni=Math.max(T.some(c=>c.finale)||f===1&&T.length>3?2:1,Math.min(3,Math.ceil(q(T)/passo-.05)));for(;;){const quotaAnno=q(T)/anni,per2=[0,0,0,0];let fatti=[],anno=1,fuoriTetto=null;for(const c of T){const d=q(fatti.concat(c))-q(fatti);if(!c.finale&&anno<anni&&fatti.length&&per2.slice(1,anno+1).reduce((a,b)=>a+b,0)+d*.5>quotaAnno*anno)anno++;let y=ord[c.motivo]<4?1:anno;
   if(c.finale){const dopo=1+Math.max(0,...fatti.filter(x=>x.per===c.ramo).map(x=>x.anno));y=[3,2].filter(k=>k<=anni&&k>=dopo&&per2[k]+d<=24.5).sort((a,b)=>per2[a]-per2[b])[0];if(!y){fuoriTetto=c;break}}
   else{/* l'ultimo anno resta libero per la cima */const fino=T.some(x=>x.finale&&x.ramo===c.per)?anni-1:anni;if(y>fino)y=fino;if(per2[y]+d>24.5){const z=[1,2,3].filter(k=>k<=fino&&per2[k]+d<=24.5).sort((a,b)=>per2[a]-per2[b])[0];if(z)y=z;else{fuoriTetto=c;break}}}
   c.anno=y;per2[y]+=d;fatti.push(c)}
  if(!fuoriTetto)break;if(anni<3)anni++;else{const via=fuoriTetto;T=T.filter(c=>c!==via&&!(via.finale&&c.per===via.ramo))}}
 T.sort((a,b)=>a.anno-b.anno);{let z=0,v=0;for(const c of T){if(c.anno!==v){v=c.anno;z++}c.anno=z}}
 return{tagli:T,modo:'riduci',anni:T.length?Math.max(...T.map(c=>c.anno)):1,prima,dopo:cima(T),red,unica:(()=>{const c=M.caduti(rami,T),v=rametti.filter(r=>!(c[r.b]!=null&&r.t>=c[r.b])).sort((a,b)=>b.E[1]-a.E[1])[0];return!!v&&!per.get(v.b).su&&v.E[1]>Ht*1.05})()}};
 const A=prova(1e9),B=A.tagli.some(c=>c.finale)||A.dopo>Ht*1.04?prova(22):A,voto=x=>(prima-x.dopo)/prima*100+Math.min(q(x.tagli),40)*.15;return voto(B)>voto(A)+.5?B:A}
/* teste di vecchie capitozzature: punti di legno grosso da cui parte un ciuffo di getti */
function teste(rami,rametti){const o=[];for(const b of rami){if(!b.pl||b.tipo==='secco'||M.raggio(b,.7)<.008)continue;let L=0;for(let i=1;i<b.pl.length;i++)L+=M.len(M.sub(b.pl[i].slice(0,3),b.pl[i-1].slice(0,3)));if(L<.12)continue;for(let k=0;k<20;k++){const c=M.punto(b,k/19),v=p=>M.len(M.sub(p,c))<.055,n=rametti.reduce((s,r)=>s+(!r.asta&&v(r.P)),0)+rami.reduce((s,r)=>s+(!!r.su&&r!==b&&v(r.p[0])),0);if(n>=6)o.push({p:c,n,ramo:b.id})}}o.sort((a,b)=>b.n-a.n);const t=[];for(const x of o)if(!t.some(y=>M.len(M.sub(x.p,y.p))<.14))t.push(x);return t}
function proponi(sp,rami,rametti,H,opz={}){
 const A=analisi(rami,rametti,H),l=Object.values(A),eta=opz.eta||'adulta',lim=tetto(sp,eta),fer=maxFerita(sp),col=b=>M.collare(b,rami,H);
 const mot=x=>{const t=x.b.tipo;if(t==='secco')return'secco';if(t==='pollone'||(!x.b.su&&x.b.tipo!=='tronco'&&x.q<12))return'pollone';if(t==='succhione')return'succhione';if(!x.b.su)return null;if(x.sfrega)return'sfrega';if(x.dentro)return'dentro';if(x.rap>.8&&x.incl>60&&x.q<22)return'doppio';return null};
 const voce=(x,m,anno=1)=>({ramo:x.b.id,t:col(x.b),titolo:TIT[m],perche:PER[m],anno,motivo:m,cm:x.b.cm,y:x.y});
 /* aggiunge tagli finche' la chioma tolta resta sotto il tetto */
 const riempi=(base,cand,max,fmax,n)=>{const t=base.slice();for(const [x,m] of cand){if(t.length>=n)break;if(t.some(c=>c.ramo===x.b.id))continue;const g=M.caduti(rami,t.map(c=>({ramo:c.ramo,t:0})));if(g[x.b.id]===0)continue;if(m!=='secco'&&x.b.cm>fmax)continue;const p=pulisci(rami,t.concat(voce(x,m))),q=M.quota(rametti,M.caduti(rami,p))*100;if(q>max)continue;t.length=0;t.push(...p)}return t};
 const ord={secco:0,pollone:1,succhione:2,sfrega:3,dentro:4,doppio:5};
 const dif=l.map(x=>[x,mot(x)]).filter(q=>q[1]).sort((a,b)=>ord[a[1]]-ord[b[1]]||a[0].q-b[0].q);
 const facile=riempi([],dif.filter(([x,m])=>x.y<2.2&&x.b.cm<=4&&(ord[m]<=2)),6,4,8);
 const migliore=riempi(facile,dif,Math.min(lim,15),fer,9);
 const extra=l.filter(x=>x.b.su&&x.b.tipo!=='tronco'&&x.q>0&&x.q<14).map(x=>{const m=x.y<Math.min(1.8,H*.35)?'basso':x.L>H*.42&&x.incl<35?'lungo':'denso',vic=l.filter(o=>o!==x&&o.b.su===x.b.su&&Math.abs(o.b.t-x.b.t)<.18).length;return[x,m,(m==='lungo'?3:m==='basso'?2.4:1)+vic*.8-x.b.cm/10]}).sort((a,b)=>b[2]-a[2]);
 const massimo=riempi(migliore,extra,Math.min(lim,25),fer,12);
 const f=sp?sp.forza:1,R=radicaleDi(sp,rami,rametti,H,eta,migliore,massimo),radicale=R.tagli.map(c=>({...c,titolo:c.titolo||TIT[c.motivo]||'Taglio',perche:c.perche||PER[c.motivo]||''}));
 if(R.modo==='riduci'&&radicale.length){const Q=t=>M.quota(rametti,M.caduti(rami,t)),qr=Q(radicale);while(massimo.length>migliore.length&&Q(massimo)>qr)massimo.pop()}/* la massima non toglie mai piu' della radicale */
 const nome=sp?sp.nome:'Questa pianta',mesi=sp?sp.mesi.slice():[2,2,1,0,0,1,1,1,0,0,1,2],duri=sp?sp.duri.slice():[1,1,0,0,0,0,0,0,0,0,0,1],att=t=>{const m=Math.max(0,...t.map(c=>c.cm)),al=t.some(c=>c.y>2.2);return[m<=2.5||!t.length?'cesoia':'cesoia, seghetto',al?'svettatoio':'',m>8?'sega ad arco':''].filter(Boolean).join(', ')};
 const testa=s=>sp?s:'Specie non indicata: scegli la specie per avere mesi e limiti giusti. '+s,av=sp?sp.avv.filter(a=>['tossica','spine','lattice','disinfetta'].includes(a)).map(a=>root.Specie?.AVV[a]?.[1]||'').join(' '):'';
 const P=(k,t,sintesi,ms,quando,rischi)=>({sintesi,tempo:t.length?durata(ore(t)):'niente da fare',attrezzi:att(t),mesi:ms,quando,rischi:(rischi+' '+av).trim(),pro:t.some(c=>c.cm>10||c.y>3.5),tagli:t.map(({cm,y,...c})=>c),auto:true});
 const m1=v=>v.toFixed(1).replace('.',',')+' m',testoRad=()=>{if(f===0)return`${nome} non sopporta il taglio forte: ${sp.evita[0].toLowerCase()+sp.evita.slice(1)} Se è troppo grande, meglio sostituirla.`;if(R.modo==='ceppo')return'Si rinnova dal ceppo: puoi abbassarla tutta in una volta, a 15–20 cm da terra.';if(R.modo==='terzi')return'Rinnovo in tre anni: ogni anno un terzo dei fusti, dai più vecchi, a circa 20 cm da terra. I getti nuovi prendono il loro posto.';
  const a=R.prima*H,b=R.dopo*H,cala=1-R.dopo/R.prima,q=Math.round(M.quota(rametti,M.caduti(rami,radicale))*100),t=R.anni>1?` in ${R.anni===2?'due':'tre'} stagioni`:'';if(!radicale.length)return testa(R.unica?'La pianta ha una cima sola: abbassarla vorrebbe dire capitozzarla. Se è troppo grande, meglio sostituirla con una specie più piccola.':'Non trovo laterali abbastanza robusti su cui accorciare: una riduzione forte qui sarebbe una capitozzatura. Meglio la potatura massima.');
  return testa(cala<.05?`Toglie circa il ${q}% di chioma${t}, ma l’altezza cambia poco: ${R.unica?'la pianta ha una cima sola, e tagliarla sarebbe una capitozzatura':'più in basso non ci sono laterali robusti su cui fermarsi'}.`:`Da ${m1(a)} a circa ${m1(b)}${t}. Ogni ramo si accorcia appena sopra un laterale robusto, mai a metà.`)};
 const TE=!sp||['albero','conifera','frutto'].includes(sp.cat)?teste(rami,rametti):[],dirada=TE.length?` ${TE.length===1?'C’è una testa fitta di getti':`Ci sono ${TE.length} teste fitte di getti`}, segno di vecchie capitozzature (la più fitta a ${m1(TE[0].p[1]*H)}): ${TE.length>1?'su ognuna ':''}tieni 2–3 getti ben orientati e togli gli altri alla base. Questo diradamento si aggiunge ai tagli segnati: fermati comunque entro ${Math.min(lim,25)}% di chioma.`:'';
 return{facile:P('facile',facile,testa(facile.length?'Solo ciò che si raggiunge da terra: secco, polloni e succhioni sottili.':'Da terra non c’è niente di urgente da togliere.'),mesi.map(v=>Math.max(1,v)),'Il secco si toglie sempre; il verde aspetta i mesi pieni.','Quasi nessuno.'),
  migliore:P('migliore',migliore,testa((sp?sp.come:'Secco, incroci e succhioni, senza cambiare la forma.')+dirada),mesi,sp?`Sono i mesi in cui ${nome.toLowerCase()} reagisce meglio.`:'Riposo invernale, regola generale.',sp?'Da evitare: '+sp.evita[0].toLowerCase()+sp.evita.slice(1):'Controlla la specie prima di tagliare.'),
  massimo:P('massimo',massimo,testa(`Il massimo in una stagione: resta sotto il ${Math.min(lim,25)}% della chioma, con ferite entro ${fer} cm.`),mesi,'Stessi mesi della potatura leggera: qui conta ancora di più.','Aspettati nuovi succhioni l’anno dopo. Lascia riposare la pianta almeno due anni.'),
  radicale:{...P('radicale',radicale,testoRad(),f===0?Array(12).fill(0):duri,f===0?'':'Il taglio forte ha una finestra più stretta.',f===0?'Il taglio forte può ucciderla.':R.modo==='riduci'?'Per uno o due anni meno fiori e molti getti nuovi vicino ai tagli: l’estate dopo tienine uno o due per punto. Ferma tutto se la pianta non ricaccia.':'Per uno o due anni meno fiori e molti getti nuovi da diradare. Concima e pacciama in primavera.'),modo:R.modo}}}
/* ---------- controllo dei piani scritti da Claude ----------
   I tagli proposti da un modello linguistico passano dalle stesse regole di quelli calcolati: niente doppioni, limiti di chioma e di ferita,
   e la radicale deve ridurre davvero la pianta, fermandosi su laterali robusti. Se non regge, si usa quella calcolata. */
function controlla(piani,sp,rami,rametti,H,opz={}){const base=proponi(sp,rami,rametti,H,opz),per=new Map(rami.map(b=>[b.id,b])),fer=maxFerita(sp),eta=opz.eta||'adulta',col=b=>M.collare(b,rami,H),cm=c=>M.raggio(per.get(c.ramo),c.t)*200*H,quota=t=>M.quota(rametti,M.caduti(rami,t))*100,cima=t=>{const c=M.caduti(rami,t),v=rametti.filter(r=>!(c[r.b]!=null&&r.t>=c[r.b])).map(r=>r.E[1]);return v.length?Math.max(...v):.02},note=[],o={};
 const valido=c=>per.has(c.ramo)&&per.get(c.ramo).tipo!=='tronco'||per.has(c.ramo)&&c.t>.15,entro=(t,max,fmax)=>{const v=[];for(const c of t){const b=per.get(c.ramo),secco=b.tipo==='secco';if(!secco&&cm(c)>fmax)continue;const p=pulisci(rami,v.concat(c));if(!secco&&quota(p)>max)continue;v.length=0;v.push(...p)}return v};
 const lim=Math.min(tetto(sp,eta),25);for(const [k,max,fmax] of[['facile',10,4.5],['migliore',Math.min(lim,17),fer*1.2],['massimo',lim,fer*1.2]]){const p=piani[k],t0=p.tagli.filter(valido).map(c=>({...c,t:Math.max(c.t,col(per.get(c.ramo)))})),t=entro(t0,max,fmax);if(t.length<p.tagli.length)note.push(k);o[k]={...p,tagli:t}}
 /* radicale: ogni taglio al collare, oppure appena sopra un laterale che resta e spesso almeno un terzo, oppure su legno sottile */
 const R=base.radicale,p=piani.radicale;let t=pulisci(rami,p.tagli.filter(c=>per.has(c.ramo)).map(c=>({...c})));const f=sp?sp.forza:1;const usa=()=>{o.radicale=R;if(R.tagli.length&&quota(R.tagli)<quota(o.massimo.tagli)){o.massimo=base.massimo;if(!note.includes('massimo'))note.push('massimo')}if(p.tagli.length||R.tagli.length)note.push('radicale')};
 if(!f){o.radicale={...R,sintesi:p.tagli.length?R.sintesi:p.sintesi||R.sintesi};if(p.tagli.length)note.push('radicale');return{piani:o,note}}
 if(R.modo==='ceppo'||R.modo==='terzi'||!t.length){usa();return{piani:o,note}}
 t=t.map(c=>{const b=per.get(c.ramo),co=col(b);if(c.t<=co+.06&&b.su)return{...c,t:co};const cad=M.caduti(rami,t.filter(x=>x!==c)),lat=rami.filter(x=>x.su===b.id&&x.tipo!=='secco'&&cad[x.id]!==0&&x.t<=c.t+.08&&x.r0>=M.raggio(b,x.t)*.25).sort((a,z)=>z.t-a.t)[0];if(lat&&c.t-lat.t<.35)return{...c,t:Math.min(.97,lat.t+.025)};if(cm(c)<=2.2)return c;return null}).filter(Boolean);t=pulisci(rami,t);
 const ferMax=(f>=3||sp?.ferite==='B'?12:10)*(H>10?1.25:1),anni=[1,2,3].map(a=>{const q=quota(t.filter(c=>c.anno<=a));return q}),okAnni=anni.every((q,i)=>q-(i?anni[i-1]:0)<=25.5),h0=cima([]),mia=h0-cima(t),sua=h0-cima(R.tagli);
 if(!t.length||t.length<p.tagli.length*.6||t.some(c=>per.get(c.ramo).tipo!=='secco'&&cm(c)>ferMax)||!okAnni||quota(t)>TOT[f]*1.2||mia<sua*.6||quota(t)<Math.max(quota(o.massimo.tagli),quota(R.tagli)*.6))usa();else o.radicale={...p,tagli:t,modo:'riduci'};
 return{piani:o,note}}
root.Piani={teste,radicaleDi,controlla,proponi,proponi,analisi,tetto,maxFerita,ore,LIV};if(typeof module!=='undefined')module.exports=root.Piani;
})(typeof window!=='undefined'?window:globalThis);

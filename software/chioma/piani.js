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
function analisi(rami,rametti,H){const out={},sf=M.sfregamenti(rami);for(const b of rami){const c=M.caduti(rami,[{ramo:b.id,t:0}]),p=b.p[0],e=b.p[2],v=M.sub(e,p),L=M.len(v)||1,r0=Math.hypot(p[0],p[2]),r1=Math.hypot(e[0],e[2]),g=b.su&&rami.find(x=>x.id===b.su);
  out[b.id]={b,q:M.quota(rametti,c)*100,y:p[1]*H,cima:e[1]*H,L:L*H,incl:Math.asin(Math.max(-1,Math.min(1,v[1]/L)))*57.3,dentro:r1<r0-.02&&b.su&&r0>.05,rap:g?b.cm/Math.max(.5,g.cm):0,figli:rami.filter(x=>x.su===b.id).length}}
 for(const [a,b] of sf){const x=out[a],y=out[b],m=x.q<=y.q?x:y;if(m.b.su||m.b.tipo!=='tronco')(m.sfrega??=[]).push(m===x?b:a)}return out}
const TIT={secco:'Ramo secco',succhione:'Succhione',pollone:'Pollone alla base',sfrega:'Ramo che si tocca con un altro',dentro:'Ramo rivolto verso l’interno',doppio:'Doppia cima',lungo:'Ramo lungo e sbilanciato',basso:'Ramo basso',denso:'Ramo in zona fitta',rinnovo:'Fusto da rinnovare',riduci:'Branca da ridurre'};
const PER={secco:'È morto: si toglie sempre, in ogni stagione.',succhione:'Cresce dritto, ruba luce e non diventerà un ramo utile.',pollone:'Nasce dal piede e toglie forza alla pianta.',sfrega:'La corteccia si ferisce dove i rami si toccano.',dentro:'Chiude il centro della chioma e fa ombra agli altri.',doppio:'Due cime che competono formano un punto debole.',lungo:'Pesa in punta. Si toglie al collare o si accorcia fino a un laterale.',basso:'Toglierlo alza la chioma e libera il passaggio.',denso:'Toglierlo porta luce e aria all’interno.',rinnovo:'Lascia il posto ai getti giovani dalla base.',riduci:'Abbassa e alleggerisce la pianta un poco per volta.'};
function proponi(sp,rami,rametti,H,opz={}){
 const A=analisi(rami,rametti,H),l=Object.values(A),eta=opz.eta||'adulta',lim=tetto(sp,eta),fer=maxFerita(sp),col=b=>M.collare(b,rami,H);
 const mot=x=>{const t=x.b.tipo;if(t==='secco')return'secco';if(t==='pollone'||(!x.b.su&&x.b.tipo!=='tronco'&&x.q<12))return'pollone';if(t==='succhione')return'succhione';if(!x.b.su)return null;if(x.sfrega)return'sfrega';if(x.dentro)return'dentro';if(x.rap>.8&&x.incl>60&&x.q<22)return'doppio';return null};
 const voce=(x,m,anno=1)=>({ramo:x.b.id,t:col(x.b),titolo:TIT[m],perche:PER[m],anno,motivo:m,cm:x.b.cm,y:x.y});
 /* aggiunge tagli finche' la chioma tolta resta sotto il tetto */
 const riempi=(base,cand,max,fmax,n)=>{const t=base.slice();for(const [x,m] of cand){if(t.length>=n)break;if(t.some(c=>c.ramo===x.b.id))continue;const g=M.caduti(rami,t.map(c=>({ramo:c.ramo,t:0})));if(g[x.b.id]===0)continue;if(m!=='secco'&&x.b.cm>fmax)continue;const p=t.concat(voce(x,m)),q=M.quota(rametti,M.caduti(rami,p))*100;if(q>max)continue;t.push(voce(x,m))}return t};
 const ord={secco:0,pollone:1,succhione:2,sfrega:3,dentro:4,doppio:5};
 const dif=l.map(x=>[x,mot(x)]).filter(q=>q[1]).sort((a,b)=>ord[a[1]]-ord[b[1]]||a[0].q-b[0].q);
 const facile=riempi([],dif.filter(([x,m])=>x.y<2.2&&x.b.cm<=4&&(ord[m]<=2)),5,4,8);
 const migliore=riempi(facile,dif,Math.min(lim,15),fer,9);
 const extra=l.filter(x=>x.b.su&&x.b.tipo!=='tronco'&&x.q>0&&x.q<14).map(x=>{const m=x.y<Math.min(1.8,H*.35)?'basso':x.L>H*.42&&x.incl<35?'lungo':'denso',vic=l.filter(o=>o!==x&&o.b.su===x.b.su&&Math.abs(o.b.t-x.b.t)<.18).length;return[x,m,(m==='lungo'?3:m==='basso'?2.4:1)+vic*.8-x.b.cm/10]}).sort((a,b)=>b[2]-a[2]);
 const massimo=riempi(migliore,extra,Math.min(lim,25),fer,12);
 let radicale=[];const f=sp?sp.forza:1,unaVolta=sp&&f===3&&sp.fonti.includes('r')&&sp.cat==='arbusto',ceppi=l.filter(x=>!x.b.su&&x.b.tipo!=='secco');
 if(f>0){if(sp&&(sp.cat==='arbusto'||sp.cat==='suffrutice')&&ceppi.length>=3){const c=ceppi.slice().sort((a,b)=>b.b.cm-a.b.cm),k=Math.ceil(c.length/3);radicale=c.slice(0,unaVolta?c.length:k*3).map((x,i)=>voce(x,'rinnovo',unaVolta?1:1+Math.floor(i/k)))}
  else{radicale=migliore.map(c=>({...c}));const gr=l.filter(x=>x.b.su&&x.q>=5&&x.q<=26&&!radicale.some(c=>c.ramo===x.b.id)).sort((a,b)=>b.cima-a.cima||b.q-a.q);let anno=1,somma=M.quota(rametti,M.caduti(rami,radicale))*100;const tot=f===1?38:50,passo=Math.min(25,lim+5);
   for(const x of gr){const g=M.caduti(rami,radicale.map(c=>({ramo:c.ramo,t:0})));if(g[x.b.id]===0)continue;const q=M.quota(rametti,M.caduti(rami,radicale.concat(voce(x,'riduci'))))*100;if(q>tot)continue;while(q>passo*anno&&anno<3)anno++;if(q>passo*anno)continue;radicale.push(voce(x,'riduci',anno));somma=q;if(radicale.length>=12)break}}}
 const nome=sp?sp.nome:'Questa pianta',mesi=sp?sp.mesi.slice():[2,2,1,0,0,1,1,1,0,0,1,2],duri=sp?sp.duri.slice():[1,1,0,0,0,0,0,0,0,0,0,1],att=t=>{const m=Math.max(0,...t.map(c=>c.cm)),al=t.some(c=>c.y>2.2);return[m<=2.5||!t.length?'cesoia':'cesoia, seghetto',al?'svettatoio':'',m>8?'sega ad arco':''].filter(Boolean).join(', ')};
 const testa=s=>sp?s:'Specie non indicata: scegli la specie per avere mesi e limiti giusti. '+s,av=sp?sp.avv.filter(a=>['tossica','spine','lattice','disinfetta'].includes(a)).map(a=>root.Specie?.AVV[a]?.[1]||'').join(' '):'';
 const P=(k,t,sintesi,ms,quando,rischi)=>({sintesi,tempo:t.length?durata(ore(t)):'niente da fare',attrezzi:att(t),mesi:ms,quando,rischi:(rischi+' '+av).trim(),pro:t.some(c=>c.cm>10||c.y>3.5),tagli:t.map(({cm,y,...c})=>c),auto:true});
 return{facile:P('facile',facile,testa(facile.length?'Solo ciò che si raggiunge da terra: secco, polloni e succhioni sottili.':'Da terra non c’è niente di urgente da togliere.'),mesi.map(v=>Math.max(1,v)),'Il secco si toglie sempre; il verde aspetta i mesi pieni.','Quasi nessuno.'),
  migliore:P('migliore',migliore,testa(sp?sp.come:'Secco, incroci e succhioni, senza cambiare la forma.'),mesi,sp?`Sono i mesi in cui ${nome.toLowerCase()} reagisce meglio.`:'Riposo invernale, regola generale.',sp?'Da evitare: '+sp.evita[0].toLowerCase()+sp.evita.slice(1):'Controlla la specie prima di tagliare.'),
  massimo:P('massimo',massimo,testa(`Il massimo in una stagione: resta sotto il ${Math.min(lim,25)}% della chioma, con ferite entro ${fer} cm.`),mesi,'Stessi mesi della potatura leggera: qui conta ancora di più.','Aspettati nuovi succhioni l’anno dopo. Lascia riposare la pianta almeno due anni.'),
  radicale:P('radicale',radicale,f===0?`${nome} non sopporta il taglio forte: ${sp.evita[0].toLowerCase()+sp.evita.slice(1)} Se è troppo grande, meglio sostituirla.`:unaVolta?'Si rinnova dal ceppo: puoi abbassarla tutta in una volta, a 10–20 cm da terra.':testa('Riduzione forte divisa in tre stagioni, per dare tempo alla pianta di reagire.'),f===0?Array(12).fill(0):duri,f===0?'':'Il taglio forte ha una finestra più stretta.',f===0?'Il taglio forte può ucciderla.':'Per uno o due anni meno fiori e molti getti nuovi da diradare. Concima e pacciama in primavera.')}}
root.Piani={proponi,analisi,tetto,maxFerita,ore,LIV};if(typeof module!=='undefined')module.exports=root.Piani;
})(typeof window!=='undefined'?window:globalThis);

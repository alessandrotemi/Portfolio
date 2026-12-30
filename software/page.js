/* Software section: live scenes. Plain script, no build step. */
{
const $=i=>document.getElementById(i),calm=matchMedia('(prefers-reduced-motion:reduce)').matches,press=(box,b)=>[...box.children].forEach(x=>x.setAttribute('aria-pressed',x===b));
/* ---------- theme, shared with the portfolio ---------- */
{const R=document.documentElement,b=$('theme'),t=()=>b.textContent=R.classList.contains('v-white')?'Dark':'Light';t();b.onclick=()=>{R.classList.toggle('v-white');try{localStorage.setItem('at-theme',R.classList.contains('v-white')?'light':'dark')}catch{}t()}}
let loadTree=()=>{};
/* ---------- the tree, loaded when it is chosen ---------- */
{const M=Modello,PL=[['none','As it is'],['facile','Easy'],['migliore','Best'],['massimo','Most'],['radicale','Renovate']];let V=null,n=0,ramo=[],tt=null,cur='massimo';
const MO=['January','February','March','April','May','June','July','August','September','October','November','December'];
function show(k){cur=k;press($('t3s'),$('t3s').querySelector(`[data-k=${k}]`));const T=TREE,p=T.piani[k],cuts=p?p.tagli.map((c,i)=>({...c,n:i,t:Math.max(c.t,M.collare(T.rami.find(b=>b.id===c.ramo),T.rami,T.H))})):[],cad=M.caduti(T.rami,cuts),st=new Uint8Array(n);for(let i=0;i<n;i++){const g=cad[ramo[i]];st[i]=g!=null&&(g===0||tt[i]>=g)?2:1}V.tinta(st);V.mostra({splat:true,rami:T.rami,rametti:T.rametti,cad,tagli:cuts,dopo:false,mese:0,stagioni:T.stagioni,ok:true,sel:-1});
 const q=M.quota(T.rametti,cad)*100,years=p?Math.max(...p.tagli.map(c=>c.anno||1)):1;$('t3p').innerHTML=p?`<b>${cuts.length} cuts, ${q<1?'under 1':Math.round(q)}% of the crown.</b> ${years>1?`Spread over ${years} years. `:''}Best months: ${p.mesi.map((v,i)=>v===2&&!(i>=3&&i<=6)?MO[i]:0).filter(Boolean).join(' and ')}, outside the nesting season.`:'<b>30,467 gaussians, 53 measured branches.</b> A real magnolia, rebuilt from a phone video. Drag to turn it.'}
function start(){const b=Uint8Array.from(atob(TREE_S),c=>c.charCodeAt(0)),d=new DataView(b.buffer);n=b.length/20;const S=new Float32Array(n*11);tt=new Float32Array(n);for(let i=0;i<n;i++){const o=i*20,q=i*11;for(let j=0;j<3;j++){S[q+j]=d.getInt16(o+j*2,true)/20000;S[q+4+j]=d.getInt16(o+8+j*2,true)/200000;S[q+7+j]=b[o+14+j]/255}S[q+3]=Math.exp(b[o+6]/36-8.2);S[q+10]=b[o+17]/255;ramo[i]=TREE_N[b[o+18]];tt[i]=b[o+19]/255}
 for(const x of TREE.rami){x.kr=1;x.cm??=x.r0*200*TREE.H}V=creaVista($('t3'),$('t3l'),()=>{});if(!V)return $('t3w').textContent='3D is not available in this browser.';$('t3w').remove();V.carica(S);$('t3s').innerHTML=PL.map(([k,t])=>`<button type="button" data-k="${k}">${t}</button>`).join('');$('t3s').onclick=e=>{const k=e.target.dataset.k;if(k)show(k)};show('massimo');V.intera(true)}
loadTree=()=>{loadTree=()=>{};const s=document.createElement('script');s.src='tree.js?v=31';s.onload=()=>{try{start()}catch(e){console.error(e);if($('t3w'))$('t3w').textContent='The tree did not load.'}};s.onerror=()=>$('t3w').textContent='The tree did not load.';document.body.append(s)}}
/* ---------- the part, and the switch between the two ---------- */
{let live=null,seen=true,cur='sw';const awake=()=>live?.on(seen&&cur==='sw');
import('./wolff-live.js?v=2').then(m=>m.wolffLive($('w3'),$('w3r'),calm)).then(v=>{live=v;$('w3w').remove();awake()}).catch(e=>{console.warn(e);$('w3').replaceChildren();$('w3w').textContent='3D is not available in this browser.'});
new IntersectionObserver(es=>{seen=es.at(-1).isIntersecting;awake()}).observe($('w3').closest('.tree'));
$('pick').onclick=e=>{const b=e.target.closest('button');if(!b||b.dataset.s===cur)return;cur=b.dataset.s;press($('pick'),b);$('sw').hidden=cur!=='sw';$('sc').hidden=cur!=='sc';if(cur==='sc')loadTree();awake()}}
}

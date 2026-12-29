/* Disegno 3D con three.js: rami, tagli, stagioni, movimento della camera */
window.creaVista=function(box,lab,su){
const M=Modello,T=THREE;let gl;try{gl=new T.WebGLRenderer({antialias:true,alpha:true})}catch(e){return null}
const css=n=>getComputedStyle(box).getPropertyValue(n).trim(),fermo=matchMedia('(prefers-reduced-motion:reduce)').matches;
gl.setPixelRatio(Math.min(2,devicePixelRatio||1));box.prepend(gl.domElement);const cv=gl.domElement;cv.style.cssText='display:block;width:100%;height:100%;touch-action:pan-y';
const sc=new T.Scene,cam=new T.PerspectiveCamera(32,1,.02,30);sc.add(new T.HemisphereLight(0xffffff,0x3a4038,.8));const sole=new T.DirectionalLight(0xffffff,.75);sole.position.set(1.2,2,1.4);sc.add(sole);
const resta=new T.Group,cade=new T.Group,lame=new T.Group,terra=new T.Group,segni=new T.Group;sc.add(resta,cade,lame,terra,segni);let ms=null,msu=null;
{const o=new T.Mesh(new T.CircleGeometry(.42,48),new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.045,depthWrite:false}));o.rotation.x=-Math.PI/2;terra.add(o);const a=new T.Mesh(new T.RingGeometry(.415,.425,64),new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.22,side:2}));a.rotation.x=-Math.PI/2;a.position.y=.001;terra.add(a)}
let C={th:.35,ph:.12,d:2.5,x:0,y:.5,z:0},meta=null,D=null,sporco=true,giro=!fermo,t0=performance.now(),anim=0;
const chiedi=()=>{if(!sporco){sporco=true;requestAnimationFrame(quadro)}};
function tubi(l,S,N){let nv=0,ni=0;const P=new Float32Array(l.length*(S+1)*N*3),No=new Float32Array(P.length),I=new Uint32Array(l.length*S*N*6);
 for(const q of l){const b0=nv/3;for(let i=0;i<=S;i++){const t=i/S,p=q.f(t),v=q.v(t),u=M.norm(Math.abs(v[1])<.9?[v[2],0,-v[0]]:[1,0,0]),w=[v[1]*u[2]-v[2]*u[1],v[2]*u[0]-v[0]*u[2],v[0]*u[1]-v[1]*u[0]],r=q.r(t);
   for(let j=0;j<N;j++){const g=j/N*6.28318,c=Math.cos(g),s=Math.sin(g);for(let k=0;k<3;k++){const n=u[k]*c+w[k]*s;P[nv]=p[k]+n*r;No[nv++]=n}}}
  for(let i=0;i<S;i++)for(let j=0;j<N;j++){const a=b0+i*N+j,b=b0+i*N+(j+1)%N;I[ni++]=a;I[ni++]=a+N;I[ni++]=b;I[ni++]=b;I[ni++]=a+N;I[ni++]=b+N}}
 const g=new T.BufferGeometry;g.setAttribute('position',new T.BufferAttribute(P,3));g.setAttribute('normal',new T.BufferAttribute(No,3));g.setIndex(new T.BufferAttribute(I,1));return g}
const pulisci=g=>{while(g.children.length){const c=g.children[0];g.remove(c);c.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})}};
const foglia=()=>{const g=new T.BufferGeometry;g.setAttribute('position',new T.BufferAttribute(new Float32Array([0,0,0,.0125,.018,.002,0,.042,0,-.0125,.018,.002]),3));g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();return g};
const fiore=()=>{const p=[],id=[];for(let k=0;k<6;k++){const a=k/6*6.283,b=a+.55,c=a-.55,n=p.length/3,r=k%2?.015:.012;p.push(0,0,0,Math.cos(b)*r,.016,Math.sin(b)*r,Math.cos(a)*r*1.35,.042,Math.sin(a)*r*1.35,Math.cos(c)*r,.016,Math.sin(c)*r);id.push(n,n+1,n+2,n,n+2,n+3)}const g=new T.BufferGeometry;g.setAttribute('position',new T.BufferAttribute(new Float32Array(p),3));g.setIndex(id);g.computeVertexNormals();return g};
function stagione(m,s){if(s.sempreverde)return{f:1,c:s.foglia,q:s.fiori.includes(m+1)};if(m>=3&&m<=9)return{f:m===3?.5:1,c:m===9?'#a8913f':s.foglia,q:s.fiori.includes(m+1)};if(m===10)return{f:.3,c:'#c08a35'};return{f:0,g:1,q:s.fiori.includes(m+1)}}
/* ---------- splat: un quadrato per gaussiana, ordinate dal fondo ---------- */
let sp=null,ultimo=[0,0,0];const LT=256;
function carica(S){if(sp){sc.remove(sp.m);sp.m.geometry.dispose();sp.m.material.dispose();sp.t.forEach(t=>t.dispose());sp=null}if(!S)return;const n=S.length/11,h=Math.ceil(n/LT),A=new Float32Array(LT*h*4),B=new Float32Array(LT*h*4),Cc=new Float32Array(LT*h*4);
 for(let i=0;i<n;i++){const q=i*11,k=i*4;A[k]=S[q];A[k+1]=S[q+1];A[k+2]=S[q+2];A[k+3]=S[q+3];B[k]=S[q+4];B[k+1]=S[q+5];B[k+2]=S[q+6];B[k+3]=S[q+10];Cc[k]=S[q+7];Cc[k+1]=S[q+8];Cc[k+2]=S[q+9];Cc[k+3]=1}
 const t=[A,B,Cc].map(d=>{const x=new T.DataTexture(d,LT,h,T.RGBAFormat,T.FloatType);x.internalFormat='RGBA32F';x.needsUpdate=true;return x});
 const g=new T.InstancedBufferGeometry;g.setAttribute('position',new T.BufferAttribute(new Float32Array([-1,-1,0,1,-1,0,1,1,0,-1,1,0]),3));g.setIndex([0,1,2,0,2,3]);const id=new T.InstancedBufferAttribute(new Float32Array(n),1);id.setUsage(T.DynamicDrawUsage);g.setAttribute('idx',id);g.instanceCount=0;
 const m=new T.Mesh(g,new T.ShaderMaterial({glslVersion:T.GLSL3,transparent:true,depthWrite:false,uniforms:{tA:{value:t[0]},tB:{value:t[1]},tC:{value:t[2]},uV:{value:new T.Vector2},uF:{value:1},uG:{value:0},uL:{value:.92}},
  vertexShader:`precision highp float;precision highp sampler2D;in float idx;uniform sampler2D tA,tB,tC;uniform vec2 uV;uniform float uF,uG,uL;out vec2 q;out vec4 k;
void main(){int i=int(idx+.5);ivec2 u=ivec2(i%${LT},i/${LT});vec4 A=texelFetch(tA,u,0),B=texelFetch(tB,u,0),C=texelFetch(tC,u,0);gl_Position=vec4(2.,2.,2.,1.);if(C.a<.5)return;vec3 p=A.xyz;float al=B.a*.985;if(C.a>1.5&&C.a<2.5){p.y-=uG;al*=uL;}
vec3 c=(modelViewMatrix*vec4(p,1.)).xyz;float z=-c.z;if(z<.04)return;vec3 a=mat3(modelViewMatrix)*B.xyz;vec2 j=uF/z*(a.xy+c.xy/z*a.z);float s=A.w*uF/z,v=s*s+.3,l=length(j);vec2 d=l>1e-3?j/l:vec2(1.,0.);vec2 o=uF*c.xy/z+position.x*2.8*sqrt(v+l*l)*d+position.y*2.8*sqrt(v)*vec2(-d.y,d.x);vec4 h=projectionMatrix*vec4(c,1.);gl_Position=vec4(o/(uV*.5),h.z/h.w,1.);q=position.xy*2.8;
vec3 col=pow(C.rgb,vec3(.74))*1.04;/* sul nero i rami scuri vanno schiariti */float y=dot(col,vec3(.3,.55,.15));if(C.a>1.5&&C.a<2.5)col=mix(vec3(.93,.13,.17),vec3(1.,.62,.6),clamp(y*1.1,0.,1.));else if(C.a>2.5)col=mix(vec3(.05,.45,.2),vec3(.6,1.,.7),clamp(y*1.4,0.,1.));k=vec4(col,al);}`,
  fragmentShader:`precision highp float;in vec2 q;in vec4 k;out vec4 o;void main(){float a=k.a*exp(-.5*dot(q,q));if(a<.004)discard;o=vec4(k.rgb,a);}`}));
 m.frustumCulled=false;m.renderOrder=5;sc.add(m);sp={m,t,C:Cc,S,n,id,k:new Uint16Array(n),da:true};chiedi()}
/* stato: 0 nascosta, 1 normale, 2 da togliere, 3 scelta */
function tinta(st){if(!sp)return;for(let i=0;i<sp.n;i++)sp.C[i*4+3]=st[i];sp.t[2].needsUpdate=true;sp.st=st;sp.da=true;chiedi()}
const conta=new Uint32Array(65537);
function ordinaSp(){const e=cam.matrixWorldInverse.elements,x=e[2],y=e[6],z=e[10];if(!sp.da&&Math.abs(x-ultimo[0])+Math.abs(y-ultimo[1])+Math.abs(z-ultimo[2])<.004)return;ultimo=[x,y,z];sp.da=false;const S=sp.S,n=sp.n,st=sp.st,k=sp.k;let lo=1e9,hi=-1e9;for(let i=0;i<n;i++){if(st&&!st[i])continue;const q=i*11,d=S[q]*x+S[q+1]*y+S[q+2]*z;if(d<lo)lo=d;if(d>hi)hi=d}const f=65534/((hi-lo)||1);conta.fill(0);let c=0;for(let i=0;i<n;i++){if(st&&!st[i])continue;const q=i*11,v=((S[q]*x+S[q+1]*y+S[q+2]*z-lo)*f)|0;k[i]=v;conta[v+1]++;c++}for(let i=0;i<65536;i++)conta[i+1]+=conta[i];const o=sp.id.array;for(let i=0;i<n;i++)if(!st||st[i])o[conta[k[i]]++]=i;sp.id.needsUpdate=true;sp.m.geometry.instanceCount=c}
/* d: {rami,rametti,cad,tagli:[{ramo,t,n}],dopo,mese,stagioni,ok,sel,ramo} */
function mostra(d,anima){D=d;[resta,cade,lame].forEach(pulisci);const legno=css('--legno')||'#5d4350';
 const mat=(c,x)=>new T.MeshLambertMaterial({color:c,...x}),via=()=>mat(css('--via')||'#e5383b',{transparent:true,opacity:.82});
 for(const b of d.rami){const g=d.cad[b.id],pz=g==null?[[0,1,0]]:g===0?[[0,1,1]]:[[0,g,0],[g,1,1]];for(const [a,z,v] of pz){const m=new T.Mesh(tubi([{f:t=>M.punto(b,a+(z-a)*t),v:t=>M.verso(b,a+(z-a)*t),r:t=>M.raggio(b,a+(z-a)*t)}],14,10),v?via():mat(d.ramo===b.id?(css('--scelto')||'#2f6b45'):b.tipo==='secco'?'#a59aa0':b.tipo==='succhione'||b.tipo==='pollone'?'#7d8a52':legno));m.userData.id=b.id;(v?cade:resta).add(m)}}
 const S=stagione(d.mese,d.stagioni),gr=[[],[]];for(const r of d.rametti){const g=d.cad[r.b];gr[g!=null&&r.t>=g?1:0].push(r)}
 gr.forEach((l,v)=>{if(!l.length)return;const G=v?cade:resta;G.add(new T.Mesh(tubi(l.map(r=>({f:t=>M.add(M.mul(r.P,1-t),M.mul(r.E,t)),v:()=>r.D,r:t=>.0024*(1-t*.55)})),1,5),v?via():mat(legno)));
  const o=new T.Object3D,Y=new T.Vector3(0,1,0),w=new T.Vector3,put=(geo,c,n,op,f)=>{const im=new T.InstancedMesh(geo,new T.MeshLambertMaterial({color:v?(css('--via')||'#e5383b'):c,side:2,transparent:op<1||!!v,opacity:v?.5:op}),n);let i=0;f(im,()=>{o.updateMatrix();im.setMatrixAt(i++,o.matrix)});im.count=i;G.add(im)};
  if(S.f){const q=Math.max(1,Math.round(7*S.f));put(foglia(),S.c,l.length*q,.8,(im,k)=>l.forEach((r,a)=>{for(let i=0;i<q;i++){const t=(i+1)/q,g=i*2.4+a;o.position.set(...M.add(M.mul(r.P,1-t),M.mul(r.E,t)));w.set(Math.cos(g)*.9+r.D[0]*.6,.25+r.D[1]*.5,Math.sin(g)*.9+r.D[2]*.6).normalize();o.quaternion.setFromUnitVectors(Y,w);o.scale.setScalar(.85+(a*7+i*3)%5*.09);k()}}))}
  if(S.q){put(fiore(),d.stagioni.colore,l.length,1,(im,k)=>l.forEach((r,a)=>{o.position.set(...r.E);w.set(r.D[0]*.4,1,r.D[2]*.4).normalize();o.quaternion.setFromUnitVectors(Y,w);o.scale.setScalar(.9+a%4*.14);k()}))}
  else if(S.g)put(new T.SphereGeometry(.0052,6,5),'#9a8f7a',l.length,1,(im,k)=>l.forEach(r=>{o.position.set(...r.E);w.set(...r.D);o.quaternion.setFromUnitVectors(Y,w);o.scale.set(1,2.1,1);k()}))});
 d.tagli.forEach(c=>{const b=d.rami.find(x=>x.id===c.ramo);if(!b)return;const p=M.punto(b,c.t),v=M.verso(b,c.t),r=Math.max(M.raggio(b,c.t)*2.1,.013)*(d.sel===c.n?1.5:1),g=new T.Group;
  g.add(new T.Mesh(new T.CylinderGeometry(r*1.18,r*1.18,.004,28),new T.MeshBasicMaterial({color:0x000000})),new T.Mesh(d.ok?new T.CylinderGeometry(r,r,.0075,28):new T.TorusGeometry(r*.93,r*.2,8,28).rotateX(Math.PI/2),new T.MeshBasicMaterial({color:d.sel===c.n?0xff5a4f:0xf4f6f1})));
  g.position.set(...p);g.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(...v));lame.add(g)});
 lame.visible=!d.dopo;const us=!!(sp&&d.splat);if(sp)sp.m.visible=us;resta.visible=!us;if(sp){sp.m.material.uniforms.uG.value=0;sp.m.material.uniforms.uL.value=d.dopo&&(!anima||fermo)?0:.92}cancelAnimationFrame(anim);cade.position.set(0,0,0);cade.visible=!d.dopo&&!us;
 if(d.dopo&&anima&&!fermo){cade.visible=!us;const s=performance.now(),op=[];cade.traverse(o=>o.material&&op.push([o.material,o.material.opacity]));const f=n=>{const k=Math.min(1,(n-s)/750);cade.position.y=-.3*k*k;op.forEach(([m,a])=>m.opacity=a*(1-k));cade.visible=k<1&&!us;if(us){sp.m.material.uniforms.uG.value=.3*k*k;sp.m.material.uniforms.uL.value=.92*(1-k)}if(k<1)anim=requestAnimationFrame(f);chiedi()};anim=requestAnimationFrame(f)}
 lab.innerHTML=(d.dopo?'':d.tagli.map(c=>`<button class="pin${d.sel===c.n?' on':''}${d.ok?'':' att'}" data-n="${c.n}" aria-label="Taglio ${c.n+1}">${c.n+1}</button>`).join(''))+'<span class="dav">Davanti</span>';etiMis();chiedi()}
/* misura: due tocchi sui rami, linea e distanza. ms = punti scelti, null se spenta */
function etiMis(){lab.querySelectorAll('.mis').forEach(e=>e.remove());if(ms?.length===2){const e=document.createElement('span');e.className='mis';e._p=M.mul(M.add(ms[0],ms[1]),.5);e.textContent=msu(M.len(M.sub(ms[0],ms[1])));lab.append(e)}}
function segna(){pulisci(segni);if(!ms)return;for(const p of ms){const b=new T.Mesh(new T.SphereGeometry(.011,14,10),new T.MeshBasicMaterial({color:0xf4f6f1,depthTest:false}));b.position.set(...p);b.renderOrder=9;segni.add(b)}if(ms.length===2){const g=new T.Mesh(tubi([{f:t=>M.add(M.mul(ms[0],1-t),M.mul(ms[1],t)),v:()=>M.norm(M.sub(ms[1],ms[0])),r:()=>.0028}],1,6),new T.MeshBasicMaterial({color:0xf4f6f1,depthTest:false}));g.renderOrder=9;segni.add(g)}etiMis();chiedi()}
const misura=f=>{msu=f;ms=f?[]:null;segna()};
/* fotografia della vista per scheda e relazione */
function foto(w,h,q=.86,tipo='image/webp'){const W=box.clientWidth,H=box.clientHeight;if(!W||!H)return null;const vL=lame.visible,vS=segni.visible;segni.visible=false;sporco=true;quadro(performance.now());const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,w,h);const k=Math.max(w/cv.width,h/cv.height);x.drawImage(cv,(w-cv.width*k)/2,(h-cv.height*k)/2,cv.width*k,cv.height*k);lame.visible=vL;segni.visible=vS;return c.toDataURL(tipo,q)}
function inquadra(){let r=.3,y=.6,x=0,z=0;if(D){const X=[1e9,-1e9,1e9,-1e9];for(const q of D.rametti){X[0]=Math.min(X[0],q.E[0]);X[1]=Math.max(X[1],q.E[0]);X[2]=Math.min(X[2],q.E[2]);X[3]=Math.max(X[3],q.E[2]);y=Math.max(y,q.E[1])}x=(X[0]+X[1])/2*.85;z=(X[2]+X[3])/2*.85;for(const q of D.rametti)r=Math.max(r,Math.hypot(q.E[0]-x,q.E[2]-z)*.96)}const a=cam.aspect||1,k=Math.tan(16*Math.PI/180);return{x,y:y*.56,z,d:Math.max((y*.68)/k,r*1.08/k/a)+r*.5}}
const vai=(o,sub)=>{giro=false;const w=(o.th??C.th)-C.th;if(o.th!=null)o={...o,th:C.th+Math.atan2(Math.sin(w),Math.cos(w))};if(sub||fermo){Object.assign(C,o);meta=null}else meta={da:{...C},a:{...C,...o},s:performance.now()};chiedi()};
const proj=new T.Vector3;
function etichette(W,H){const l=[];for(const e of lab.children){let p;if(e.className==='dav')p=[0,0,.33];else if(e._p)p=e._p;else{const c=D.tagli.find(x=>x.n===+e.dataset.n),b=D.rami.find(x=>x.id===c.ramo);p=M.punto(b,c.t)}
  proj.set(...p).project(cam);const x=(proj.x+1)/2*W,y=(1-proj.y)/2*H;l.push({e,x0:x,y0:y,x:e.className!=='dav'&&!e._p?x+(x>W/2?26:-26):x,y:e.className==='dav'?y+4:e._p?y-20:y-9,v:proj.z<1})}
 for(let k=0;k<14;k++)for(let i=0;i<l.length;i++)for(let j=i+1;j<l.length;j++){const a=l[i],b=l[j],dx=b.x-a.x||.1,dy=b.y-a.y||.1,m=Math.hypot(dx,dy);if(m<31){const s=(31-m)/2/m;a.x-=dx*s;a.y-=dy*s;b.x+=dx*s;b.y+=dy*s}}
 for(const q of l){q.e.style.transform=`translate(${Math.max(17,Math.min(W-17,q.x)).toFixed(1)}px,${Math.max(17,Math.min(H-17,q.y)).toFixed(1)}px) translate(-50%,-50%)`;q.e.style.visibility=q.v?'':'hidden'}}
function quadro(n){sporco=false;const W=box.clientWidth,H=box.clientHeight;if(!W||!H)return;
 if(meta){let k=Math.min(1,(n-meta.s)/650);const e=1-(1-k)**3;for(const i in C)C[i]=meta.da[i]+(meta.a[i]-meta.da[i])*e;if(k>=1)meta=null;else setTimeout(chiedi)}
 if(giro){C.th=.35+(n-t0)/1000*.32;if(n-t0>19600)giro=false;else setTimeout(chiedi)}
 const c=Math.cos(C.ph);cam.position.set(C.x+Math.sin(C.th)*c*C.d,C.y+Math.sin(C.ph)*C.d,C.z+Math.cos(C.th)*c*C.d);cam.lookAt(C.x,C.y,C.z);if(sp&&sp.m.visible){cam.updateMatrixWorld();const v=gl.getDrawingBufferSize(new T.Vector2);sp.m.material.uniforms.uV.value.copy(v);sp.m.material.uniforms.uF.value=cam.projectionMatrix.elements[5]*v.y/2;ordinaSp()}gl.render(sc,cam);etichette(W,H)}
const ro=new ResizeObserver(()=>{const W=box.clientWidth,H=box.clientHeight;if(!W||!H)return;const pr=cam.aspect;gl.setSize(W,H,false);cam.aspect=W/H;cam.updateProjectionMatrix();if(Math.abs(pr-cam.aspect)>.02&&D&&!D.sel)Object.assign(C,inquadra());chiedi()});ro.observe(box);
/* un dito gira, due dita ingrandiscono e inclinano */
const pt=new Map;let mosso=0,ini=null;
cv.onpointerdown=e=>{giro=false;meta=null;pt.set(e.pointerId,[e.clientX,e.clientY]);if(pt.size===1)mosso=0;try{cv.setPointerCapture(e.pointerId)}catch{}ini=null};
cv.onpointermove=e=>{const p=pt.get(e.pointerId);if(!p)return;const dx=e.clientX-p[0],dy=e.clientY-p[1];p[0]=e.clientX;p[1]=e.clientY;mosso+=Math.abs(dx)+Math.abs(dy);
 if(pt.size===1){C.th-=dx*.009;if(e.pointerType==='mouse'||e.pointerType==='pen')C.ph=Math.max(-.1,Math.min(1.5,C.ph+dy*.008))}
 else if(pt.size===2){const [a,b]=[...pt.values()],m=Math.hypot(a[0]-b[0],a[1]-b[1]);if(ini)C.d=Math.max(.5,Math.min(8,C.d*ini/m));ini=m;C.ph=Math.max(-.1,Math.min(1.5,C.ph+dy*.004))}chiedi()};
cv.onpointerup=e=>{if(pt.size===1&&mosso<7)tocca(e);pt.delete(e.pointerId);ini=null};cv.onpointercancel=e=>{pt.delete(e.pointerId);ini=null};
cv.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.shiftKey)return;e.preventDefault();C.d=Math.max(.5,Math.min(8,C.d*(1+e.deltaY*.002)));chiedi()},{passive:false});
function tocca(e){const r=cv.getBoundingClientRect(),ray=new T.Raycaster;let best=null;for(const [dx,dy] of[[0,0],[7,0],[-7,0],[0,7],[0,-7],[12,12],[-12,12],[12,-12],[-12,-12]]){ray.setFromCamera({x:(e.clientX+dx-r.left)/r.width*2-1,y:1-(e.clientY+dy-r.top)/r.height*2},cam);const h=ray.intersectObjects([...resta.children,...(D.dopo?[]:cade.children)]).find(i=>i.object.userData.id);if(h){best=h;break}}
 if(ms){if(best){if(ms.length>1)ms=[];ms.push(best.point.toArray());segna()}return}
 if(best){const b=D.rami.find(x=>x.id===best.object.userData.id);su(b.id,M.vicino(b,best.point.toArray())[0])}else su(null)}
requestAnimationFrame(quadro);
return{mostra,vai,carica,tinta,misura,foto,ferma:()=>{giro=false;meta=null},zoom:k=>vai({d:Math.max(.5,Math.min(8,C.d*k))}),intera:sub=>vai({...inquadra(),ph:.12},sub),alto:()=>vai(C.ph>1?{...inquadra(),ph:.12}:{...inquadra(),ph:1.45}),C:()=>C,
 focus:(p,h)=>vai({x:p[0]*.8,y:p[1],z:p[2]*.8,d:h||1.35,ph:.16,th:Math.hypot(p[0],p[2])>.05?Math.atan2(p[0],p[2]):C.th})}};

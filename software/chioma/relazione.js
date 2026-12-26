/* Relazione in PDF, A4, da consegnare o archiviare. jsPDF si carica solo quando serve. */
(function(root){
const carica=()=>root.jspdf?Promise.resolve():new Promise((s,n)=>{const e=document.createElement('script');e.src='vendor/jspdf.umd.min.js';e.onload=s;e.onerror=()=>n(Error('jspdf'));document.head.append(e)});
/* i caratteri di serie del PDF non hanno virgolette curve ne' trattini lunghi */
const pul=t=>String(t??'').replace(/[‘’]/g,"'").replace(/[“”]/g,'"').replace(/[–—]/g,'-').replace(/…/g,'...').replace(/€/g,'euro').replace(/→/g,'>').replace(/[^\x00-\xff]/g,'');
/* d: {nome,codice,specie,sci,data,foto,campi:[[k,v]],livello,verdetto,sintesi,mesi,nidi,cifre:[[v,k]],tagli:[{n,titolo,dove,perche,anno}],avvisi:[[t,x]],legge:[],costo:[[k,v]],fonti:[],autore,storico:[[data,testo]]} */
async function crea(d){await carica();const doc=new root.jspdf.jsPDF({unit:'mm',format:'a4',compress:true}),W=210,B=18,L=W-B*2,LEAF=[74,122,54],INK=[18,22,17],MUT=[98,106,96];let y=0;
 const f=(s,st='normal',c=INK)=>{doc.setFont('helvetica',st);doc.setFontSize(s);doc.setTextColor(...c)},nuova=()=>{doc.addPage();y=20},posto=h=>{if(y+h>278)nuova()};
 const testo=(t,s=10,st='normal',c=INK,x=B,w=L,int=1.38)=>{f(s,st,c);const r=doc.splitTextToSize(pul(t),w),h=s*.3528*int;for(const q of r){posto(h);doc.text(q,x,y+s*.3);y+=h}};
 const titolo=t=>{posto(20);y+=6;f(14,'bold');doc.text(pul(t),B,y+4);y+=9};
 doc.setFillColor(0,0,0);doc.rect(0,0,W,92,'F');if(d.foto)try{doc.addImage(d.foto,'JPEG',W-112,0,112,92)}catch{}
 f(11,'bold',[169,209,142]);doc.text('Chioma',B,16);f(25,'bold',[255,255,255]);let ty=34;for(const r of doc.splitTextToSize(pul(d.nome),84)){doc.text(r,B,ty);ty+=10}f(11,'italic',[200,206,198]);doc.text(pul(d.sci||''),B,ty);f(10,'normal',[200,206,198]);doc.text(pul(`Relazione di potatura, ${d.data}`),B,80);doc.text(pul(`Codice ${d.codice}${d.autore?'. '+d.autore:''}`),B,85.5);y=100;
 const c=d.campi,cw=L/3;for(let i=0;i<c.length;i+=3){posto(13);for(let j=0;j<3&&c[i+j];j++){f(8.5,'normal',MUT);doc.text(pul(c[i+j][0]),B+cw*j,y+3);f(11,'bold');doc.text(doc.splitTextToSize(pul(c[i+j][1]),cw-4)[0],B+cw*j,y+8.2)}y+=13}
 titolo(d.livello);testo(d.verdetto,11,'bold');y+=1;testo(d.sintesi);y+=3;
 posto(20);const m=L/12;d.mesi.forEach((v,i)=>{doc.setFillColor(...(v===2?[120,170,94]:v===1?[205,224,194]:[236,238,234]));doc.roundedRect(B+m*i,y,m-1.2,8,1,1,'F');if(d.nidi[i]){doc.setDrawColor(150,60,54);doc.setLineWidth(.4);doc.line(B+m*i,y+9.4,B+m*(i+1)-1.2,y+9.4)}f(8,'normal',MUT);doc.text('GFMAMGLASOND'[i],B+m*i+(m-1.2)/2,y+13.5,{align:'center'})});y+=19;
 f(8,'normal',MUT);doc.text(pul('Verde pieno: mesi adatti. Verde chiaro: con cautela.'+(d.nidi.some(Boolean)?' Linea rossa: stagione dei nidi, da evitare.':'')),B,y);y+=5;
 if(d.cifre.length){posto(16);const w=L/d.cifre.length;d.cifre.forEach(([v,k],i)=>{f(15,'bold',LEAF);doc.text(pul(v),B+w*i,y+6);f(8.5,'normal',MUT);doc.text(doc.splitTextToSize(pul(k),w-3),B+w*i,y+10.5)});y+=18}
 if(d.tagli.length){titolo(`${d.tagli.length} ${d.tagli.length===1?'taglio':'tagli'}, nell'ordine`);for(const t of d.tagli){posto(17);const y0=y;doc.setFillColor(...INK);doc.circle(B+3,y+3,3,'F');f(9,'bold',[255,255,255]);doc.text(String(t.n),B+3,y+4.1,{align:'center'});testo(t.titolo+(t.anno?`, anno ${t.anno}`:''),10.5,'bold',INK,B+10,L-10);testo(t.dove,9.5,'normal',INK,B+10,L-10);testo(t.perche,9.5,'normal',MUT,B+10,L-10);y=Math.max(y,y0+9)+2.5}}
 if(d.avvisi.length){titolo('Avvertenze');for(const [t,x] of d.avvisi){testo(t,10,'bold');testo(x,9.5,'normal',MUT);y+=1.5}}
 if(d.legge.length){titolo('Regole del posto');for(const t of d.legge){testo(t,9.5);y+=1}}
 if(d.costo.length){titolo('Stima di costo');for(const [k,v] of d.costo){posto(7);f(10,k==='Totale'?'bold':'normal');doc.text(pul(k),B,y+3.5);doc.text(pul(v),W-B,y+3.5,{align:'right'});y+=6.2}testo('Stima indicativa, IVA esclusa.',8.5,'normal',MUT)}
 if(d.storico.length){titolo('Storico');for(const [a,b] of d.storico){posto(6);f(9.5,'bold');doc.text(pul(a),B,y+3.5);const y0=y;y+=.3;testo(b,9.5,'normal',INK,B+36,L-36);y=Math.max(y,y0+5.6)}}
 titolo('Metodo e limiti');testo('Misure ricavate da una ricostruzione 3D fatta con foto o video, quando presente. Altezze e diametri sono indicativi e vanno controllati sul ramo vero. Non è una valutazione di stabilità: quella spetta a un tecnico abilitato. Tagli subito fuori dal collare, mai a filo del tronco, senza mastice.',9,'normal',MUT);
 if(d.fonti.length)testo('Fonti: '+d.fonti.join('; ')+'.',8.5,'normal',MUT);
 posto(22);y+=12;doc.setDrawColor(150);doc.setLineWidth(.2);doc.line(B,y,B+70,y);doc.line(W-B-70,y,W-B,y);f(8.5,'normal',MUT);doc.text('Data',B,y+4);doc.text('Firma',W-B-70,y+4);
 const n=doc.getNumberOfPages();for(let i=1;i<=n;i++){doc.setPage(i);f(8,'normal',MUT);doc.text(pul(`${d.codice}, ${d.nome}`),B,290);doc.text(`${i} di ${n}`,W-B,290,{align:'right'})}
 return doc.output('blob')}
root.Relazione={crea,pul};
})(window);

/* Magnolia giapponese di esempio, già nel formato del modello: [attacco, metà, punta], altezza = 1 */
window.ESEMPIO={H:4.2,pianta:{nome:'Magnolia giapponese',scientifico:'Magnolia × soulangeana',sicurezza:'alta'},
stagioni:{sempreverde:false,fiori:[3,4],colore:'#d6638f',foglia:'#5f9a4e'},
rami:[
['A',null,'tronco',11,[-.02,0,.01],[-.075,.27,.05],[-.225,.52,.11]],
['B',null,'tronco',13,[0,0,-.01],[-.005,.31,-.045],[.015,.6,-.07]],
['C',null,'tronco',10,[.025,0,.01],[.09,.27,.03],[.235,.5,.03]],
['A1','A','principale',6,[-.225,.52,.11],[-.33,.62,.2],[-.41,.76,.27]],
['A2','A','principale',6,[-.225,.52,.11],[-.25,.7,.06],[-.26,.9,-.02]],
['A3','A','principale',5,[-.11,.35,.07],[-.25,.4,.19],[-.42,.44,.3]],
['A4','A','secondario',4,[-.16,.45,.09],[-.28,.55,-.06],[-.39,.64,-.22]],
['B1','B','principale',6,[.015,.6,-.07],[-.02,.79,-.12],[-.08,1,-.16]],
['B2','B','principale',6,[.015,.6,-.07],[.08,.77,-.04],[.12,.97,.01]],
['B3','B','secondario',3,[0,.3,-.045],[-.105,.4,.078],[-.2,.48,.22]],
['B4','B','principale',5,[.01,.48,-.06],[.03,.6,-.24],[.04,.74,-.43]],
['B5','B','secondario',4,[.01,.55,-.065],[.04,.68,.12],[.05,.8,.3]],
['C1','C','principale',5,[.235,.5,.03],[.34,.62,-.06],[.42,.77,-.16]],
['C2','C','principale',5,[.235,.5,.03],[.25,.68,.1],[.28,.88,.17]],
['C3','C','principale',4,[.13,.33,.03],[.28,.37,-.03],[.43,.41,-.1]],
['C4','C','secco',3,[.19,.43,.03],[.28,.47,.14],[.36,.52,.24]],
['C5','C','secondario',4,[.17,.4,.03],[.22,.5,-.14],[.25,.62,-.32]],
['W1','B','succhione',2,[0,.28,-.04],[.055,.46,.02],[.065,.74,.05]],
['W2','A','succhione',2,[-.13,.39,.075],[-.115,.57,.09],[-.12,.8,.08]],
['S1',null,'pollone',1.5,[-.055,0,.05],[-.09,.1,.08],[-.115,.24,.1]],
['S2',null,'pollone',1.5,[.06,0,.045],[.1,.1,.07],[.12,.22,.075]]
].map(([id,su,tipo,d,...p])=>({id,su,tipo,d,p}))};
{const e=[0,0,0,0,0,1,2,2,2,0,0,0],T={
 s1:['S1',.04,'Pollone alla base, a sinistra','Se la pianta è innestata viene dal portinnesto e ruba forza. Scosta la terra e taglialo dove nasce.'],
 s2:['S2',.04,'Pollone alla base, a destra','Come il precedente: si toglie da terra, in un minuto.'],
 dead:['C4',.05,'Ramo secco','Legno morto: si toglie in qualsiasi mese. Non intaccare il tessuto vivo.'],
 w1:['W1',.05,'Succhione al centro','Getto verticale e vigoroso, debole e quasi senza fiori. Affolla il centro.'],
 w2:['W2',.05,'Succhione sul fusto sinistro','Cresce dritto dentro la chioma e toglie luce.'],
 x:['B3',.05,'Ramo che incrocia','Attraversa il fusto sinistro e sfrega: quelle ferite non si chiudono.'],
 a3:['A3',.05,'Ramo basso a sinistra','Alza la chioma e libera il passaggio sotto la pianta.'],
 c3:['C3',.05,'Ramo basso a destra','Bilancia il taglio di sinistra, così la forma resta simmetrica.'],
 rb:['B',.83,'Fusto centrale, sopra il ramo di dietro','Abbassa la cima. Il ramo rimasto sotto il taglio diventa la nuova guida.',1],
 ra:['A',.72,'Fusto sinistro, sopra il ramo basso','Solo se l’anno prima la pianta ha ributtato bene.',2],
 rc:['C',.68,'Fusto destro, sopra il ramo basso','Chiude il rinnovo. Tieni pochi getti nuovi ben distanziati e togli gli altri.',3]};
const g=(...k)=>k.map(i=>({ramo:T[i][0],t:T[i][1],titolo:T[i][2],perche:T[i][3],anno:T[i][4]||1}));
window.ESEMPIO.piani={
 facile:{sintesi:'Solo ciò che raggiungi da terra con la cesoia: polloni, secco e il succhione più basso. Rischio minimo, la fioritura non cambia.',tempo:'30 min',attrezzi:'cesoia',mesi:[1,1,1,1,1,1,2,2,2,1,1,1],quando:'Il secco si toglie sempre. Polloni e succhioni, che sono vivi, aspettano l’estate.',rischi:'Quasi nessuno. Se non sai se un ramo è secco, gratta la corteccia con l’unghia: verde sotto vuol dire vivo.',tagli:g('s1','s2','dead','w1')},
 migliore:{sintesi:'La più utile alla pianta: pulizia più i rami che si incrociano. Le magnolie decidue chiedono poca potatura, quindi un anno sì e uno no può bastare.',tempo:'1–2 ore',attrezzi:'cesoia, troncarami',mesi:e,quando:'In piena foglia i tagli non perdono linfa e si chiudono prima.',rischi:'Le gemme dei fiori si formano sul legno dell’anno: i rami tolti in estate portano via i loro fiori della primavera dopo.',tagli:g('s1','s2','dead','w1','w2','x')},
 massimo:{sintesi:'Il limite di una sola stagione. Oltre un quarto della chioma la magnolia si stressa e risponde con succhioni.',tempo:'Mezza giornata',attrezzi:'troncarami, seghetto',mesi:e,quando:'Stessa finestra estiva, scegliendo giorni non torridi. Bagna a fondo prima e nelle settimane dopo.',rischi:'Meno fiori la primavera seguente e getti verticali da togliere l’estate dopo. Poi lasciala ferma almeno un anno.',tagli:g('s1','s2','dead','w1','w2','x','a3','c3')},
 radicale:{sintesi:'Per una pianta troppo grande o deformata. Si fa in tre estati, un fusto alla volta, sempre sopra un ramo laterale: non è una capitozzatura.',tempo:'3 anni',attrezzi:'seghetto',mesi:e,quando:'Un passo per estate. Passa al successivo solo se la pianta ha reagito bene.',rischi:'La ripresa può essere lenta e la fioritura scarsa per qualche anno. Se la pianta è sana e ti piace, evitala.',pro:true,tagli:g('s1','s2','dead','w1','w2','rb','ra','rc')}}}

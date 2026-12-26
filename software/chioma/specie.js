/* Archivio delle specie. Una riga per pianta, clima di riferimento: Italia centrale tirrenica.
   Colonne: id | nome | scientifico | altri nomi | categoria | foglia (c caduca, s sempreverde) | altezza min-max in m |
   mesi di fioritura | legno che fiorisce (v anno prima, n anno in corso, - non conta) | mesi per la potatura leggera (12 cifre da gennaio: 0 no, 1 con cautela, 2 ideale) |
   mesi per il taglio forte | quanto sopporta il taglio forte (0 mai, 1 poco e a tappe, 2 bene a tappe, 3 anche in una volta) |
   chiusura delle ferite (D debole: max 5 cm, B buona: max 10 cm, - non nota: max 5 cm) | avvertenze | fonti | come si fa | errore da evitare */
(function(root){
const T=`
magnolia-soulangeana|Magnolia giapponese|Magnolia × soulangeana|magnolia decidua, magnolia liliflora, magnolia obovata|albero|c|3-8|3,4|v|000001222000|000000222000|1|-|linfa|a,r|Togli secco, incroci e succhioni al collare. Se è cresciuta troppo, riduci in due o tre estati.|Potare in inverno o a inizio primavera: perde linfa e fiori.
magnolia-stellata|Magnolia stellata|Magnolia stellata|magnolia a stella|arbusto|c|1.5-3|3|v|000001222000|000000222000|1|-|linfa|a,r|Quasi nulla: cresce piano e si forma da sola. Solo secco e rami che si toccano.|Accorciare le punte: portano i fiori dell’anno dopo.
magnolia-grandiflora|Magnolia sempreverde|Magnolia grandiflora|magnolia americana|albero|s|8-20|5,6,7|n|001220110000|001200000000|1|-||a,c|Alza la chioma a poco a poco e togli i rami che si incrociano. A muro, accorcia i laterali a 2–4 gemme.|Grandi tagli sul tronco: si chiudono lentamente.
acero-palmato|Acero giapponese|Acer palmatum|acero palmato|albero|c|2-6|4|-|100000000022|000000000022|1|-|linfa|a,r|Solo secco e rametti fitti all’interno, con cesoia pulita. Rispetta le linee dei rami.|Potarlo a fine inverno: sanguina molto.
acero-campestre|Acero campestre|Acer campestre|oppio, testucchio|albero|c|6-12|4|-|000001210011|000000100011|3|-|linfa,discorde|t,a|Sopporta bene siepe e contenimento. Come albero, toglie poco e spesso.|Tagli grossi in primavera, con la linfa in salita.
acero-riccio|Acero riccio|Acer platanoides|acero norvegese|albero|c|12-25|3,4|-|000001210011|000000100011|1|-|linfa,discorde|t,a|Forma la chioma da giovane, togliendo le doppie cime. Da adulto solo secco e rami deboli.|Capitozzarlo: il legno si caria in fretta.
betulla|Betulla|Betula pendula|betulla bianca|albero|c|8-20|3,4|-|000000122011|000000000000|0|D|linfa|l,a,h|Il meno possibile: togli secco e rami bassi ancora sottili.|Tagli sopra i 5 cm: chiude male e marcisce.
noce|Noce|Juglans regia|noce da frutto|frutto|c|10-20|4,5|-|000000122000|000000022000|1|-|linfa|a,t|Pota tra metà estate e inizio autunno, rami piccoli, chioma ariosa.|Inverno e primavera: la ferita piange per settimane.
tiglio|Tiglio|Tilia × europaea|tiglio selvatico, tiglio nostrano|albero|c|15-30|6|n|221001100012|220000000012|3|B||h|Regge bene riduzioni e forme obbligate. Togli ogni anno i polloni alla base.|Lasciare crescere i ricacci su vecchie capitozze: si staccano.
leccio|Leccio|Quercus ilex|elce|albero|s|10-25|4,5|-|012100001000|012000000000|2|B||a,h|Diradamento leggero dall’interno, a fine inverno. Si presta anche a siepi alte.|Svuotare la chioma in estate: la corteccia si scotta.
roverella|Roverella|Quercus pubescens|quercia, farnia, rovere|albero|c|10-25|4|-|221001100012|220000000001|1|B||h|Secco e rami deboli. Riduci poco e mai più di un decimo di chioma da adulta.|Togliere branche intere sopra i 10 cm.
faggio|Faggio|Fagus sylvatica|fayard|albero|c|15-30|4|-|221000120012|210000000001|2|B||h,s|Come siepe si cima ad agosto. Come albero, solo secco e correzioni da giovane.|Scoprire il tronco al sole: la corteccia sottile brucia.
carpino|Carpino bianco|Carpinus betulus|carpino|albero|c|8-20|4|-|221000120012|220000000001|3|B||h,s|Ottimo da siepe: un taglio ad agosto, uno a fine inverno.|Dimenticarlo per anni e poi tagliare solo da un lato.
platano|Platano|Platanus × acerifolia|platano comune|albero|c|15-35|4,5|-|210000000012|210000000012|3|-|platano,disinfetta|p|Solo in riposo e con tempo asciutto. Attrezzi disinfettati tra un albero e l’altro.|Tagliare senza comunicazione: nel Lazio va avvisato prima il Servizio Fitosanitario.
pioppo|Pioppo|Populus nigra|pioppo cipressino, pioppo bianco|albero|c|15-30|3|-|221000000012|220000000001|2|D||h|Togli il secco e alleggerisci i rami lunghi, prima che siano grossi.|Tagli larghi: il legno tenero marcisce e il ramo sopra si spezza.
salice-piangente|Salice piangente|Salix babylonica|salice|albero|c|8-15|3,4|-|220000000012|220000000002|3|D||r,h|Ricaccia da ogni punto: accorcia i rami penduli e rinnova la chioma a turno.|Lasciare monconi grossi, dove entra la carie.
ippocastano|Ippocastano|Aesculus hippocastanum|castagno d’India|albero|c|12-25|4,5|v|221001100012|210000000001|1|D||h|Alleggerisci le punte pesanti con piccoli tagli di ritorno.|Togliere branche grosse: la carie scende nel tronco.
robinia|Robinia|Robinia pseudoacacia|acacia, gaggia|albero|c|8-20|5|v|210001100012|210000000001|2|-|spine,tossica||Pota ogni pochi anni, rami sottili. In estate ricaccia meno.|Tagli forti a terra: escono polloni da tutte le radici.
albero-giuda|Albero di Giuda|Cercis siliquastrum|siliquastro|albero|c|4-8|4|v|010022100000|010000000001|1|-|||Dopo la fioritura, togli i rami che si incrociano e forma un fusto solo o pochi.|Potare a fine inverno se vuoi i fiori: sono già sul legno vecchio.
ciliegio-fiore|Ciliegio da fiore|Prunus serrulata|ciliegio giapponese, sakura|albero|c|4-8|4|v|000012220000|000000000000|0|D|disinfetta|a,h|Il meno possibile, con tempo asciutto e rami sotto i 3 cm.|Potarlo in inverno: entra il mal del piombo.
susino-rosso|Susino rosso|Prunus cerasifera|pruno, Prunus pissardii, mirabolano|albero|c|4-8|3|v|000012220000|000000120000|1|D|disinfetta|a,h|Subito dopo i fiori o in estate: dirada l’interno, togli i polloni.|Tagli grossi: escono gomma e getti dritti.
albizzia|Acacia di Costantinopoli|Albizia julibrissin|gaggia arborea, mimosa rosa|albero|c|5-10|6,7,8|n|022000000001|022000000000|2|-|||A fine inverno accorcia i rami lunghi, mantieni la forma a ombrello.|Capitozzare: vive meno e diventa fragile.
liquidambar|Liquidambar|Liquidambar styraciflua|storace americano|albero|c|10-25|4|-|221000000012|200000000001|1|-|||Conserva la cima unica, togli solo secco e doppie punte.|Accorciare la freccia: perde la forma a piramide.
ginkgo|Ginkgo|Ginkgo biloba|albero dei ventagli|albero|c|10-25|4|-|221000000012|200000000001|1|-|||Si forma da solo. Correggi le doppie cime quando è giovane.|Accorciare i rami: quasi non ramificano dopo il taglio.
catalpa|Catalpa|Catalpa bignonioides|albero dei sigari|albero|c|6-12|6|n|221000000012|220000000001|3|-|||Accetta la testa di salice: ogni inverno si torna sulle stesse teste.|Iniziare la forma bassa su un albero già adulto.
gelso|Gelso|Morus alba|gelso bianco, moro|albero|c|6-12|4,5|n|220000000012|220000000002|3|-|linfa,lattice||In pieno riposo. Regge la forma a testa, da rifare ogni inverno.|Potare a primavera iniziata: perde molta linfa.
olmo|Olmo|Ulmus minor|olmo campestre|albero|c|10-25|2,3|-|000001210011|000000100011|2|-|linfa,disinfetta|t|Tagli piccoli e attrezzi disinfettati: la grafiosi passa da una pianta all’altra.|Lasciare legna tagliata sul posto: attira gli insetti che portano la malattia.
frassino|Frassino|Fraxinus ornus|orniello, frassino maggiore|albero|c|8-20|4,5|v|221000000012|210000000001|2|-|||Forma la chioma da giovane, poi solo secco.|Riduzioni ripetute sullo stesso punto.
bagolaro|Bagolaro|Celtis australis|spaccasassi|albero|c|10-22|4|-|221000000012|210000000001|2|-|||Robusto: basta togliere rami bassi e doppie cime.|Tagli larghi sul tronco: la carie avanza piano ma avanza.
lagerstroemia|Lagerstroemia|Lagerstroemia indica|mirto crespo, albero di San Bartolomeo|albero|c|3-7|7,8,9|n|022100000000|022000000000|3|-|||Accorcia i rami dell’anno a 2–4 gemme e togli i polloni: fiorisce sui getti nuovi.|Capitozzarla ogni anno nello stesso punto: nodi brutti e rami deboli.
melia|Melia|Melia azedarach|albero dei rosari, albero dei paternostri|albero|c|6-12|5|n|221000000001|220000000000|2|-|tossica||Fine inverno, tieni pochi rami portanti ben distanziati.|Lasciare rami lunghi e sottili: il legno è fragile.
paulownia|Paulownia|Paulownia tomentosa|albero della principessa|albero|c|8-15|4|v|122000000000|022000000000|3|-|||Dopo il freddo. Tagliata a terra rinasce con foglie enormi.|Tagli forti se vuoi i fiori: le gemme sono già pronte dall’autunno.
biancospino|Biancospino|Crataegus monogyna|azzeruolo selvatico|arbusto|c|3-7|4,5|v|210001000012|220000000001|3|-|spine,fuoco|s|Siepe: riduci anche della metà in una volta, in pieno inverno.|Potare con tempo caldo e umido in fiore: rischio colpo di fuoco.
maggiociondolo|Maggiociondolo|Laburnum anagyroides|avorniello|albero|c|4-7|5|v|000000121000|000000000000|0|-|linfa,tossica||Solo secco e polloni, in tarda estate.|Tagli grossi: non li chiude. Semi e foglie sono velenosi.
eucalipto|Eucalipto|Eucalyptus gunnii|eucalyptus|albero|s|8-25|7|n|012100000000|012000000000|3|-||g|A fine inverno. Tenuto basso fa foglie giovani e tonde.|Potare in autunno: i getti nuovi gelano.
mimosa|Mimosa|Acacia dealbata|acacia dealbata|albero|s|4-10|2,3|v|001220000000|001200000000|1|-||a|Subito dopo i fiori accorcia i rami che hanno fiorito, poi basta.|Tagliare dopo l’estate: togli i fiori di febbraio. Il legno vecchio ricaccia poco.
corbezzolo|Corbezzolo|Arbutus unedo|albatro|arbusto|s|2-6|10,11,12|-|001210000000|001200000000|2|-||a|Primavera: togli secco e rami bassi se lo vuoi ad alberello.|Potare in autunno: porta insieme fiori e frutti.
corniolo-florida|Corniolo da fiore|Cornus florida|dogwood, Cornus kousa|albero|c|3-7|5|v|000002100011|000000000001|1|-|linfa||Quasi niente: secco e rami che si toccano.|Accorciare le punte: toglie i fiori e la forma a piani.
amamelide|Amamelide|Hamamelis × intermedia|nocciolo delle streghe|arbusto|c|2-4|1,2|v|002100000000|001200000000|1|-||l,r|Dopo la fioritura, solo rami mal messi. Se è vecchia, rinnova in due o tre anni.|Tagliare sotto l’innesto.
cipresso|Cipresso|Cupressus sempervirens|cipresso comune, cipresso toscano|conifera|s|8-25|3|-|000221122000|000000000000|0|-|nudo,disinfetta|a|Cima leggera sul verde. Togli i rami malati fino al legno sano, con tempo asciutto.|Entrare nel legno senza foglie: non ricaccia. Attrezzi sporchi: passa il cancro del cipresso.
leylandii|Leylandii|× Cuprocyparis leylandii|cipresso di Leyland|conifera|s|6-20||-|000221122000|000000000000|0|-|nudo|a|Due o tre cimature l’anno, sempre dentro il verde.|Lasciarla scappare: poi non si può più abbassare senza buchi marroni.
tuia|Tuia|Thuja occidentalis|thuja, albero della vita|conifera|s|3-12||-|000221122000|000000000000|0|-|nudo|a|Siepe: cima in primavera e a fine estate, base più larga della cima.|Tagliare fino al marrone.
falso-cipresso|Falso cipresso|Chamaecyparis lawsoniana|cipresso di Lawson|conifera|s|3-15||-|000221122000|000000000000|0|-|nudo|a|Solo punte verdi.|Tagli forti: restano vuoti per sempre.
tasso|Tasso|Taxus baccata|albero della morte|conifera|s|2-12|3|-|000221122000|001200000000|3|-|tossica|a,e,s|L’unica conifera che rinasce dal legno vecchio: si può ridurre anche molto.|Lasciare le potature dove passano animali: rami e semi sono velenosi.
pino-domestico|Pino domestico|Pinus pinea|pino da pinoli, pino marittimo|conifera|s|12-25|4,5|-|210000000012|000000000000|0|-|nudo,discorde|a|Solo palchi bassi e secco, pochi per volta. In Italia si preferisce il freddo, quando gli scolitidi sono fermi.|Alleggerire troppo la chioma: il vento lavora peggio e l’albero si indebolisce.
pino-mugo|Pino mugo|Pinus mugo|mugo|conifera|s|0.5-3|5|-|000022000000|000000000000|0|-|nudo||Spezza a metà le candele nuove, prima che gli aghi si aprano.|Tagliare i rami vecchi: non rispuntano.
cedro|Cedro|Cedrus atlantica|cedro del Libano, cedro deodara|conifera|s|15-30|9|-|000221120000|000000000000|0|-|nudo|a|Lascia i rami bassi e la cima. Solo secco.|Tagliare la cima: diventa pericolosa.
abete|Abete|Picea abies|abete rosso, abete bianco, Abies|conifera|s|10-30|5|-|000221120000|000000000000|0|-|nudo|a|Non si pota. Togli secco e doppie cime da giovane.|Tagliarlo a metà: il moncone marcisce e la nuova cima si stacca.
ginepro|Ginepro|Juniperus communis|juniperus|conifera|s|0.5-5|4|-|000221122000|000000000000|0|-|nudo|a|Accorcia i rami lunghi fino a un laterale verde.|Entrare nel legno nudo.
palma-canarie|Palma delle Canarie|Phoenix canariensis|phoenix|palma|s|6-15|4,5|-|200000000002|000000000000|0|-|punteruolo,spine|t|Solo foglie secche e spadici, tra dicembre e febbraio.|Tagliare foglie verdi: l’odore attira il punteruolo rosso.
palma-cinese|Palma cinese|Trachycarpus fortunei|palma di Fortune|palma|s|3-8|5|-|200000000002|000000000000|0|-|punteruolo|t|Togli le foglie secche pendenti, in pieno inverno.|Pelare il fusto o tagliare foglie verdi: arriva la Paysandisia.
palma-nana|Palma nana|Chamaerops humilis|palma di San Pietro|palma|s|1-4|4|-|200000000002|000000000000|0|-|punteruolo,spine|t|Foglie secche e qualche pollone se è troppo fitta.|Tagliare foglie verdi in stagione calda.
olivo|Olivo|Olea europaea|ulivo|frutto|s|3-10|5,6|v|012201110000|012200000000|3|-|xylella,disinfetta|o|Fine inverno, passato il gelo: apri il centro, rinnova i rami che hanno prodotto. Polloni via in estate.|Potare prima delle gelate: spacca la corteccia e apre alla rogna.
limone|Limone|Citrus × limon|agrumi|frutto|s|2-5|4,5,9|-|000221100000|000200000000|2|-|spine,disinfetta||Dopo il freddo: togli secco, succhioni e rami dentro la chioma.|Tagliare con tempo fresco e piovoso: entra il mal secco.
arancio|Arancio e mandarino|Citrus × sinensis|agrumi, clementino|frutto|s|3-6|4,5|v|001220000000|000200000000|2|-|disinfetta||Dopo la raccolta e il freddo. Pochi tagli, chioma fitta fino a terra.|Svuotarlo: tronco e frutti si scottano.
vite|Vite|Vitis vinifera|uva, pergola|rampicante|c|2-10|5,6|n|220000000001|220000000000|3|-|linfa|a,c|In pieno riposo: lascia capi a frutto nuovi, 6–10 gemme, e uno sperone di 2.|Potare tardi, a marzo inoltrato: piange. Grossi tagli sul ceppo: mal dell’esca.
melo|Melo|Malus domestica|melo da fiore, Malus|frutto|c|3-8|4|v|221000110012|220000000001|2|D|fuoco|h,i|Inverno per la struttura, agosto per i succhioni. Dirada, non accorciare tutto.|Tagliare tutti i rami dell’anno: solo legno e niente mele.
pero|Pero|Pyrus communis|pero da fiore, Pyrus calleryana|frutto|c|4-10|3,4|v|221000110012|220000000001|2|-|fuoco|i|Come il melo. Piega i getti dritti invece di tagliarli.|Potare in fioritura con caldo umido: rischio colpo di fuoco.
pesco|Pesco|Prunus persica|nettarina, pesco da fiore|frutto|c|3-5|3|v|022000011000|012000000000|2|D|disinfetta|v,h|A gemme gonfie, dopo il freddo. Fruttifica sui rami dell’anno prima: rinnovali sempre.|Lasciarlo senza potatura: si spoglia dal basso.
albicocco|Albicocco|Prunus armeniaca||frutto|c|3-6|3|v|000000222000|000000120000|1|D|disinfetta|h|Fine estate, dopo la raccolta e con tempo secco.|Tagli grossi in inverno: gommosi e rami che seccano.
susino|Susino|Prunus domestica|prugno|frutto|c|3-6|3|v|000012220000|000000120000|1|D|disinfetta|a,h|Dopo la raccolta, togli succhioni e rami vecchi rivolti all’interno.|Inverno: più rischio di mal del piombo.
ciliegio|Ciliegio|Prunus avium|ciliegio da frutto|frutto|c|5-15|4|v|000012220000|000000120000|1|D|disinfetta|a,h|Subito dopo la raccolta, tagli piccoli.|Grossi tagli in inverno: gomma e carie.
mandorlo|Mandorlo|Prunus dulcis||frutto|c|4-8|2|v|200000001112|100000000001|2|D|disinfetta|h|Dopo la raccolta e fino all’inverno, prima che le gemme si gonfino.|Tagliare in fiore, tra fine gennaio e febbraio.
fico|Fico|Ficus carica||frutto|c|3-8|6|-|022000000001|022000000000|2|-|lattice||Fine inverno, solo per dare luce al centro. Usa i guanti.|Accorciare tutti i rami: perdi i fioroni, che stanno in punta.
melograno|Melograno|Punica granatum||frutto|c|2-5|5,6|n|022000000011|022000000000|2|-|spine||Pochi fusti, polloni via più volte l’anno, centro aperto.|Accorciare le punte: i fiori nascono lì.
kaki|Kaki|Diospyros kaki|cachi, loto|frutto|c|4-10|5|n|220000000012|210000000001|2|-|||Alleggerisci i rami lunghi: il legno si spezza sotto i frutti.|Tagliare le gemme in punta: portano i frutti.
nespolo-giappone|Nespolo del Giappone|Eriobotrya japonica|nespolo|frutto|s|4-8|11,12|n|000001121000|000001100000|2|-|fuoco||Dopo la raccolta, apri il centro della chioma.|Potare in autunno: togli fiori e frutti.
nocciolo|Nocciolo|Corylus avellana|avellano|frutto|c|2-6|1,2|v|222000000012|220000000001|3|-||r|Cespuglio: ogni inverno togli alla base un terzo dei fusti più vecchi.|Lasciare tutti i polloni.
kiwi|Kiwi|Actinidia deliciosa|actinidia|rampicante|c|4-9|5|n|210001100002|200000000001|3|-|linfa||In pieno inverno, entro gennaio. In estate accorcia i getti oltre i frutti.|Potare da febbraio: piange moltissimo.
feijoa|Feijoa|Acca sellowiana|guaiava ananas|frutto|s|2-4|5,6|n|001210000000|001200000000|2|-|||Fine inverno, dirada l’interno.|Tosarla in estate: niente frutti.
castagno|Castagno|Castanea sativa||frutto|c|10-25|6|n|221000000012|220000000001|3|-|disinfetta||Secco e rami malati. Il ceppo tagliato ricaccia con forza.|Attrezzi sporchi: passa il cancro corticale.
ortensia|Ortensia|Hydrangea macrophylla|hydrangea, ortensia dei giardini|arbusto|c|1-2|6,7,8|v|012200000000|012000000000|2|-||g,f|Fine inverno: togli i fiori secchi fino alla prima coppia di gemme grosse. Via i fusti più vecchi alla base.|Tagliarla bassa: un anno senza fiori.
ortensia-paniculata|Ortensia paniculata|Hydrangea paniculata|Hydrangea arborescens, Annabelle|arbusto|c|1.5-3|7,8|n|022100000000|022000000000|3|-||f|A febbraio accorcia tutti i rami a 2–3 gemme: fiorisce sul nuovo.|Confonderla con l’ortensia comune.
forsizia|Forsizia|Forsythia × intermedia||arbusto|c|1.5-3|2,3|v|000220000000|210000000011|3|-||g|Appena sfiorita accorcia i rami che hanno fiorito e togli alla base un quinto dei vecchi.|Potarla in autunno o inverno: via tutti i fiori.
filadelfo|Filadelfo|Philadelphus coronarius|fiore d’angelo, falso gelsomino|arbusto|c|1.5-3|5,6|v|000001200000|210000000011|3|-||g,r|Dopo i fiori accorcia fino ai getti nuovi e rinnova un quarto dei fusti.|Tosarlo a palla.
weigela|Weigela|Weigela florida||arbusto|c|1.5-2.5|5,6|v|000001200000|210000000011|3|-||g|Dopo la fioritura, togli i rami sfioriti e qualche fusto vecchio.|Potare a fine inverno.
lilla|Lillà|Syringa vulgaris|serenella|arbusto|c|2-5|4,5|v|000012000000|210000000001|3|-|||Togli i fiori secchi e i polloni. Un arbusto vecchio si rinnova in tre inverni.|Tagliare le punte in estate: le gemme a fiore sono già lì.
spirea-sposa|Spirea bianca|Spiraea × vanhouttei|velo da sposa|arbusto|c|1.5-2.5|4|v|000022000000|210000000011|3|-||r|Dopo i fiori, via alla base i fusti più vecchi: gli archi restano morbidi.|Cimarla: perde la forma a cascata.
spirea-giapponese|Spirea giapponese|Spiraea japonica||arbusto|c|0.5-1.5|6,7|n|022000000000|022000000000|3|-|||A fine inverno tagliala bassa, 15–20 cm.|Aspettare la primavera avanzata.
deutzia|Deutzia|Deutzia gracilis|Deutzia scabra|arbusto|c|1-2.5|5|v|000001200000|210000000011|3|-||r|Dopo i fiori accorcia fino ai getti nuovi.|Potare in inverno.
buddleja|Buddleja|Buddleja davidii|albero delle farfalle|arbusto|c|2-4|7,8,9|n|012100000000|012100000000|3|-||g,f|A fine inverno, quando le gemme si gonfiano, riducila a 40–60 cm.|Lasciare maturare i semi: è invadente.
ibisco|Ibisco|Hibiscus syriacus|altea|arbusto|c|2-4|7,8,9|n|022100000000|022000000000|2|-|||Accorcia i rami dell’anno a 2–3 gemme.|Potare in autunno nelle zone fredde.
cotinus|Albero della nebbia|Cotinus coggygria|scotano|arbusto|c|2-5|6|v|012000000000|012000000000|3|-|lattice|g,r|Tagliato basso fa foglie grandi. Lasciato libero fa i pennacchi.|Volere foglie grandi e fiori insieme.
corniolo-rosso|Corniolo a rami rossi|Cornus alba|sanguinella siberiana|arbusto|c|1-3|5|v|012000000000|012000000000|3|-||g,r|Fine inverno: un terzo dei fusti a 10 cm da terra, per avere rami colorati.|Lasciarlo invecchiare: il colore sparisce.
sambuco|Sambuco|Sambucus nigra||arbusto|c|3-6|5,6|v|220000000011|220000000001|3|-|tossica|g|In riposo, anche a zero: ricaccia forte.|Usare foglie e legno verde in cucina: sono tossici.
kerria|Kerria|Kerria japonica|rosa del Giappone|arbusto|c|1-2|4|v|000022000000|000011000000|3|-||g|Dopo i fiori, taglia a terra i fusti fioriti.|Tosarla in alto.
cotogno-giapponese|Cotogno del Giappone|Chaenomeles speciosa|fior di pesco|arbusto|c|1-2.5|2,3|v|000220000000|000100000000|2|-|spine,fuoco|c|Dopo i fiori, laterali a 2–4 gemme.|Potare in autunno.
rosa-cespuglio|Rosa a cespuglio|Rosa × hybrida|rosa ibrida di tea, floribunda|arbusto|c|0.6-1.8|5,6,7,8,9,10|n|121000010000|121000000000|3|-|spine|j|Fine inverno: 4–5 rami sani, tagliati a 3–5 gemme, taglio obliquo sopra una gemma esterna.|Tagliare prima delle ultime gelate forti.
rosa-rampicante|Rosa rampicante|Rosa (rampicante rifiorente)||rampicante|c|2-5|5,6,7,8,9|n|220000000001|210000000001|2|-|spine|i|Lega i rami lunghi in orizzontale, accorcia i laterali di due terzi.|Tagliare i rami portanti ogni anno.
rosa-banksiae|Rosa banksiae|Rosa banksiae|rosa antica non rifiorente|rampicante|s|4-10|4|v|000022000000|000011000000|2|-|||Subito dopo i fiori, togli il vecchio e accorcia.|Potare in inverno: niente fioritura.
viburno-opulus|Palla di neve|Viburnum opulus|pallon di maggio|arbusto|c|2-4|5|v|000002100000|210000000001|3|-|||Dopo i fiori, via qualche fusto vecchio alla base.|Tosarlo a palla.
berberis|Berberis|Berberis thunbergii|crespino|arbusto|c|0.6-2|4|v|000022000000|210000000011|3|-|spine|e,r|Dopo la fioritura. Guanti spessi.|Lasciare le spine a terra.
vitex|Agnocasto|Vitex agnus-castus|albero del pepe|arbusto|c|2-4|7,8|n|022000000000|022000000000|3|-|||Fine inverno, rami dell’anno a 2–3 gemme.|Potare in estate.
calicanto|Calicanto|Chimonanthus praecox|calicanto d’inverno|arbusto|c|2-4|12,1|v|002200000000|001100000000|2|-|||Dopo i fiori, sfoltisci i fusti vecchi.|Potare in autunno: via il profumo di gennaio.
camelia|Camelia|Camellia japonica||arbusto|s|2-6|2,3,4|v|000121000000|000200000000|3|-||g,e|Appena finiti i fiori, prima dei getti nuovi. Regge anche il taglio basso, poi concima.|Tagliare da luglio in poi: le gemme sono già formate.
camelia-sasanqua|Camelia sasanqua|Camellia sasanqua|camelia d’autunno|arbusto|s|1.5-4|10,11,12|v|012100000000|001200000000|3|-||e|Fine inverno, dopo la fioritura.|Potare in estate.
rododendro|Rododendro|Rhododendron ponticum||arbusto|s|1-4|4,5|v|000021000000|000110000000|2|-|tossica|g,e|Togli solo i fiori secchi. Se è spoglio, riduci in tre anni.|Rompere le gemme sotto il fiore secco.
azalea|Azalea|Rhododendron simsii|azalea japonica|arbusto|s|0.5-1.5|4|v|000022000000|000110000000|2|-|tossica|e|Leggera spuntatura appena sfiorita.|Tosare a fine estate.
oleandro|Oleandro|Nerium oleander|mazza di San Giuseppe|arbusto|s|2-6|6,7,8,9|n|012100001100|012000000000|3|-|tossica,lattice,xylella||Fine inverno: togli i fusti vecchi alla base e accorcia gli altri. Guanti e occhiali.|Bruciare i rami o usarli in cucina: anche il fumo è velenoso.
pitosforo|Pitosforo|Pittosporum tobira||arbusto|s|1.5-5|4,5|v|001012011000|001200000000|2|-|||Siepe: dopo i fiori e a fine estate.|Tagliare fino al legno nudo tutto insieme.
lauroceraso|Lauroceraso|Prunus laurocerasus|lauro|arbusto|s|2-6|4,5|v|000021011000|001200000000|3|-|tossica|g,e|Meglio la cesoia del tagliasiepi: le foglie grandi tagliate a metà anneriscono.|Ammucchiare i rami tagliati in un locale chiuso.
alloro|Alloro|Laurus nobilis|lauro nobile|arbusto|s|2-10|3,4|-|001200011000|001200000000|3|-||a|Primavera e fine estate. Vecchio, si riduce molto e ricaccia dalla base.|Lasciare la cocciniglia sui rami: brucia i residui dove è permesso o smaltiscili.
fotinia|Fotinia|Photinia × fraseri|photinia red robin|arbusto|s|1.5-4|4,5|v|002101011000|001200000000|2|-|fuoco||Tre leggere cimature l’anno: ogni taglio porta foglie rosse.|Tagliare con pioggia e umido: macchie sulle foglie.
viburno-tino|Lentaggine|Viburnum tinus|viburno tino, laurotino|arbusto|s|1.5-3.5|11,12,1,2,3|v|001200000000|000200000000|3|-||g,e|Dopo i fiori. Regge il taglio basso in primavera.|Tosare in autunno: toglie i boccioli.
agrifoglio|Agrifoglio|Ilex aquifolium|pungitopo maggiore|arbusto|s|2-8|5|v|001200010000|000200000000|3|-|spine,tossica|a,e,s|Primavera, o fine estate per le siepi.|Tagliare le femmine in inverno se vuoi le bacche.
bosso|Bosso|Buxus sempervirens|buxus|arbusto|s|0.5-4|3,4|v|000120021000|000200000000|3|-|tossica,disinfetta|g,e,s|Con cielo coperto. Controlla la piralide prima di tagliare.|Tosare in pieno sole: le foglie interne si bruciano.
evonimo|Evonimo|Euonymus japonicus||arbusto|s|1-3|5,6|-|001200011000|000200000000|3|-|tossica|e|Primavera e fine estate.|Lasciare rami verdi nelle varietà variegate.
eleagno|Eleagno|Elaeagnus × ebbingei|olivagno|arbusto|s|2-4|10|v|001200011000|001200000000|2|-|||Cresce in fretta: due o tre tagli l’anno.|Lasciarlo andare un anno intero.
ligustro|Ligustro|Ligustrum ovalifolium|ligustro giapponese|arbusto|s|1.5-5|6|v|002011011000|002000000000|3|-|tossica||Siepe: più tagli leggeri. Vecchia, si abbassa anche molto.|Tagliare la cima più larga della base.
aucuba|Aucuba|Aucuba japonica|alloro macchiato|arbusto|s|1-3|3,4|-|001200000000|000200000000|3|-||e|Accorcia ogni ramo sopra una foglia, con la cesoia.|Usare il tagliasiepi.
choisya|Choisya|Choisya ternata|arancio messicano|arbusto|s|1-2.5|4,5|v|000021000000|000200000000|3|-||e|Dopo i fiori, accorcia 20–30 cm.|Potare in autunno.
mahonia|Mahonia|Mahonia aquifolium|uva d’Oregon|arbusto|s|0.8-2.5|1,2,3|v|000220000000|000200000000|3|-|spine|e|Dopo i fiori abbassa i fusti più alti.|Cimare sempre alla stessa altezza.
nandina|Nandina|Nandina domestica|bambù sacro|arbusto|s|0.8-2|6|n|012000000000|012000000000|2|-|tossica||Fine inverno: un terzo delle canne a terra, le altre a altezze diverse.|Tosarla in piano: diventa nuda sotto.
osmanto|Osmanto|Osmanthus fragrans|olea fragrans|arbusto|s|2-5|9,10|v|001210000000|001200000000|2|-|||Primavera, solo per la forma.|Potare in estate: addio profumo d’ottobre.
pieris|Pieris|Pieris japonica|andromeda|arbusto|s|1-3|2,3,4|v|000120000000|000200000000|3|-|tossica|e|Togli i fiori secchi e accorcia di poco.|Potare dopo giugno.
dafne|Dafne|Daphne odora||arbusto|s|0.5-1.5|2,3|v|000100000000|000000000000|0|-|tossica|e|Non si pota: al massimo una punta rotta.|Tagliare il legno vecchio: spesso muore.
ceanothus|Ceanothus sempreverde|Ceanothus thyrsiflorus|lillà della California|arbusto|s|1-4|4,5|v|000021000000|000000000000|0|-||g,e,c|Accorcia solo i getti che hanno appena fiorito.|Tagliare il legno vecchio: non ricaccia.
escallonia|Escallonia|Escallonia rubra||arbusto|s|1-3|6,7,8|n|001220000000|001200000000|2|-||g,e|Primavera. Come siepe regge anche tagli più forti.|Potare in autunno.
abelia|Abelia|Abelia × grandiflora|Linnaea grandiflora|arbusto|s|1-2|6,7,8,9|n|012100000000|012000000000|3|-|||Fine inverno, togli alla base un terzo dei fusti.|Tosarla in estate: fiorisce fino a ottobre.
callistemon|Callistemo|Callistemon citrinus|scovolino|arbusto|s|1.5-4|5,6|v|000001200000|000001000000|1|-|||Accorcia appena sotto il fiore sfiorito.|Scendere nel legno senza foglie.
mirto|Mirto|Myrtus communis||arbusto|s|1-3|6,7|n|002100001000|002000000000|2|-|xylella||Primavera; a siepe anche a fine estate.|Tosare in estate se vuoi le bacche.
lentisco|Lentisco|Pistacia lentiscus|lentischio|arbusto|s|1-4|4|-|012000001000|012000000000|3|-|||Fine inverno. Ricaccia anche dal ceppo.|Potare col gran caldo.
fatsia|Fatsia|Fatsia japonica|aralia|arbusto|s|1-3|10|n|001220000000|000200000000|2|-||g,e|Primavera: abbassa i fusti spogli, uno su tre per anno.|Togliere tutte le foglie in cima.
hebe|Hebe|Hebe speciosa|veronica arbustiva|arbusto|s|0.4-1.5|6,7,8|n|000220000000|000100000000|1|-||g,e|Spuntatura leggera in primavera.|Tagliare nel legno nudo.
piracanta|Piracanta|Pyracantha coccinea|agazzino|arbusto|s|2-4|5|v|001002010000|001100000000|2|-|spine,fuoco|c|A muro: laterali a 2–4 gemme. Dopo i fiori, lascia le bacche in vista.|Potare forte in primavera: niente bacche.
cotoneaster|Cotoneaster|Cotoneaster lacteus|cotognastro|arbusto|s|0.5-3|5,6|v|002000010000|001200000000|2|-|fuoco||Fine inverno, togli i rami vecchi e quelli che escono dalla forma.|Potare con caldo umido in fiore.
lavanda|Lavanda|Lavandula angustifolia|lavandula|suffrutice|s|0.3-1|6,7|n|001000022000|000000000000|0|-|xylella|g,e|Dopo i fiori accorcia fino a 2 cm sopra il legno, sempre con foglie sotto.|Tagliare nel legno grigio: non rispunta.
rosmarino|Rosmarino|Salvia rosmarinus|Rosmarinus officinalis|suffrutice|s|0.5-2|2,3,4,10|v|000121000000|000000000000|0|-|xylella|g,e|Dopo la fioritura di primavera, punte verdi.|Tagliare i rami nudi.
salvia|Salvia|Salvia officinalis|salvia comune|suffrutice|s|0.4-0.8|5,6|n|002100100000|002000000000|1|-|||Marzo: accorcia di un terzo. Dopo i fiori, una spuntata.|Potare in autunno.
timo|Timo|Thymus vulgaris||suffrutice|s|0.1-0.4|5,6|n|001002200000|000000000000|0|-||g,e|Dopo i fiori, tosa leggero.|Tagliare a terra.
santolina|Santolina|Santolina chamaecyparissus|crespolina|suffrutice|s|0.3-0.6|6,7|n|002200100000|000200000000|2|-||e|Primavera per tenerla compatta, dopo i fiori per pulirla.|Aspettare anni: si apre al centro.
cisto|Cisto|Cistus × purpureus|rosa di roccia|suffrutice|s|0.5-1.5|5|v|000002100000|000000000000|0|-|||Solo punte, dopo i fiori.|Tagliare il legno vecchio.
erica|Erica|Erica carnea|calluna, brugo|suffrutice|s|0.2-1|1,2,3|v|000200000000|000000000000|0|-||g,e|Appena sfiorita, tosa fin sotto i fiori.|Scendere sotto le foglie.
ginestra|Ginestra|Spartium junceum|ginestra odorosa|suffrutice|c|1-3|5,6|v|000001200000|000000000000|0|-|tossica||Dopo i fiori accorcia i rami verdi.|Tagliare il legno marrone.
bouganville|Bouganvillea|Bougainvillea glabra|buganvillea|rampicante|s|3-8|5,6,7,8,9|n|002200000000|001200000000|2|-|spine|c|Passato il freddo, laterali a 3–4 gemme.|Potare in autunno: il gelo entra nei tagli.
plumbago|Plumbago|Plumbago auriculata|gelsomino azzurro|rampicante|s|1.5-4|6,7,8,9,10|n|012100000000|012000000000|3|-||c|Fine inverno, laterali a 3–4 gemme o taglio basso.|Potare prima del freddo.
glicine|Glicine|Wisteria sinensis|wisteria|rampicante|c|4-20|4|v|220000220000|210000000001|2|-|tossica|w|Due volte l’anno: in estate getti a 5–6 foglie, in inverno gli stessi a 2–3 gemme.|Saltare il taglio estivo: tante foglie, pochi fiori.
rincospermo|Falso gelsomino|Trachelospermum jasminoides|rincospermo, rhyncospermum|rampicante|s|3-8|5,6|v|001000221000|001200000000|2|-|lattice|c|Dopo i fiori, togli i getti che scappano.|Tagliarlo forte in primavera: niente fiori.
caprifoglio|Caprifoglio|Lonicera japonica|madreselva|rampicante|s|3-8|5,6,7|v|012000120000|012000000000|3|-|tossica|c|Dopo i fiori accorcia, a fine inverno sgroviglia.|Lasciarlo soffocare altri arbusti.
vite-americana|Vite americana|Parthenocissus tricuspidata|vite vergine, parthenocissus|rampicante|c|5-20|6|-|220000000012|210000000001|3|-|tossica|c|In inverno liberane grondaie, infissi e tegole.|Strapparla dal muro: restano le ventose.
edera|Edera|Hedera helix||rampicante|s|3-20|9,10|-|001200021000|001200000000|3|-|tossica||Primavera e fine estate. Guanti: il succo irrita.|Lasciarla entrare sotto le tegole.
clematide-estate|Clematide estiva|Clematis viticella|clematide gruppo 3|rampicante|c|2-5|7,8,9|n|022000000000|022000000000|3|-|tossica|k,f|Febbraio: taglia tutto alla prima coppia di gemme forti.|Confonderla con quelle primaverili.
clematide-primavera|Clematide primaverile|Clematis montana|Clematis armandii, clematide gruppo 1|rampicante|c|4-10|3,4,5|v|000022000000|000010000000|2|-|tossica|k|Solo dopo i fiori, e solo se serve spazio.|Tagliarla in inverno.
gelsomino|Gelsomino|Jasminum officinale|jasminum|rampicante|s|3-8|6,7,8|v|000000022000|001200000000|3|-|||Dopo i fiori dirada i getti vecchi.|Tosarlo in superficie: dentro secca.
gelsomino-inverno|Gelsomino d’inverno|Jasminum nudiflorum|gelsomino di San Giuseppe|rampicante|c|1.5-4|1,2|v|002100000000|001200000000|3|-||f|Appena sfiorito, accorcia i rami che hanno dato fiori.|Potare in autunno.
passiflora|Passiflora|Passiflora caerulea|fiore della passione|rampicante|s|4-9|6,7,8|n|002200000000|002000000000|3|-|||Passato il freddo, laterali corti dai rami principali.|Potare in autunno.
bignonia|Bignonia|Campsis radicans|gelsomino della Virginia|rampicante|c|5-12|7,8|n|022000000000|022000000000|3|-|lattice||Fine inverno, laterali a 2–3 gemme.|Lasciare i polloni lontani dalla base.
`;
const FONTI={
a:['RHS, When to prune trees','https://www.rhs.org.uk/plants/types/trees/pruning-guide'],
l:['RHS, Light pruning','https://www.rhs.org.uk/plants/types/trees/trees-shrubs-light-pruning'],
g:['RHS, Pruning groups 1–13','https://www.rhs.org.uk/pruning/rhs-pruning-groups'],
e:['RHS, Evergreen shrubs','https://www.rhs.org.uk/plants/types/shrubs/evergreen-pruning-guide'],
r:['RHS, Shrub renovation','https://www.rhs.org.uk/plants/types/shrubs/renovation'],
c:['RHS, Climbers and wall shrubs','https://www.rhs.org.uk/plants/types/climbers/established-pruning-guide'],
s:['RHS, Hedge renovation','https://www.rhs.org.uk/plants/types/hedges/renovation'],
w:['RHS, Wisteria pruning','https://www.rhs.org.uk/plants/wisteria/pruning-guide'],
k:['RHS, Clematis pruning','https://www.rhs.org.uk/plants/clematis/pruning-guide'],
f:['RHS, February jobs: trees and shrubs','https://www.rhs.org.uk/advice/in-month/february/trees-shrubs'],
h:['Dujesiefken e Stobbe, Hamburg Tree Pruning System','https://trees.umn.edu/sites/trees.umn.edu/files/files/media/hamburg_tree_pruning_system.pdf'],
t:['European Tree Pruning Standard, EAS 01:2021','https://natuurinvest.be/public/ETPS-FINAL.pdf'],
p:['Regione Lazio, determinazione G15458 del 6 novembre 2026, allegato 2','https://www.regione.lazio.it/sites/default/files/documentazione/2026/AGC-DD-G15458-06-11-2026-Allegato2.pdf'],
o:['Idealista, Quando potare gli ulivi','https://www.idealista.it/news/node/464771'],
v:['Regione Valle d’Aosta, Potatura dei fruttiferi','https://www.regione.vda.it/allegato.aspx?pk=8101'],
j:['BBC Gardeners’ World, What to prune in winter','https://www.gardenersworld.com/plants/what-to-prune-in-winter-2/'],
i:['Hillier, What to prune when','https://www.hillier.co.uk/garden-and-home-ideas/guide-to-what-to-prune-when/']};
const AVV={
linfa:['Perde linfa','Se tagliata nel momento sbagliato la ferita cola a lungo. Rispetta i mesi indicati.'],
spine:['Ha le spine','Guanti spessi, maniche lunghe e occhiali.'],
tossica:['Parti velenose','Guanti, niente fumo dai residui, tieni lontani bambini e animali dai rami tagliati.'],
lattice:['Succo irritante','Il succo irrita pelle e occhi: usa guanti e occhiali.'],
nudo:['Non ricaccia dal legno nudo','Ogni taglio deve lasciare foglie verdi sotto di sé.'],
disinfetta:['Disinfetta le lame','Pulisci e disinfetta gli attrezzi tra una pianta e l’altra.'],
fuoco:['Sensibile al colpo di fuoco batterico','Evita di potare in fiore con caldo umido. Se vedi rami anneriti a uncino, avvisa il Servizio Fitosanitario.'],
platano:['Regole speciali per il platano','Nel Lazio ogni potatura va comunicata prima via PEC al Servizio Fitosanitario: 10 giorni lavorativi di attesa in zona tampone o indenne, 30 in zona focolaio, dove la potatura è vietata finché ci sono piante infette.'],
punteruolo:['Rischio punteruolo rosso e Paysandisia','Taglia solo foglie secche, tra dicembre e febbraio, quando gli insetti non volano.'],
xylella:['Pianta ospite di Xylella','Se i rami seccano dalla punta senza motivo, avvisa il Servizio Fitosanitario.'],
discorde:['Le fonti non concordano sul periodo','Qui trovi il compromesso più prudente per il clima di Roma.']};
const CAT={albero:'Alberi',conifera:'Conifere',palma:'Palme',frutto:'Da frutto',arbusto:'Arbusti',suffrutice:'Piccoli arbusti',rampicante:'Rampicanti'};
/* colore dei petali per la vista a rami, dove non e' bianco */
const COL={'magnolia-soulangeana':'#d6638f','albero-giuda':'#d1559a','ciliegio-fiore':'#f3b6cb','susino-rosso':'#f2c4d4',albizzia:'#ef8fa8',lagerstroemia:'#d94f86',mimosa:'#ffd84a',forsizia:'#ffd21f',ibisco:'#a77bd0',buddleja:'#8f5fc0',lilla:'#a98bd6',glicine:'#9d86d8',camelia:'#d63a55',rododendro:'#b05bb0',azalea:'#e0588f',oleandro:'#e2799b',lavanda:'#7c68c0',rosmarino:'#7e8fd8',bouganville:'#c22f86',pesco:'#ee8fb0',mandorlo:'#f8dbe4',melograno:'#e8432c',callistemon:'#d32632',ginestra:'#ffd21f',ortensia:'#7f9ad8',ceanothus:'#5f74cf',plumbago:'#9cc3ea',bignonia:'#e8622c',paulownia:'#a994d8',vitex:'#8878c8'};
const cifre=s=>[...s].map(Number);
const S=T.trim().split('\n').map(r=>{const c=r.split('|');if(c.length!==17)throw Error('Specie: riga con '+c.length+' colonne, '+c[0]);const [lo,hi]=c[6].split('-').map(Number),nomi=c[2].replace('× ','').replace(/[()]/g,'').split(' ');
 return{id:c[0],nome:c[1],sci:c[2],genere:nomi[0]==='×'?nomi[1]:nomi[0],alias:c[3]?c[3].split(', '):[],cat:c[4],sempre:c[5]==='s',h:[lo,hi],fiori:c[7]?c[7].split(',').map(Number):[],su:c[8],mesi:cifre(c[9]),duri:cifre(c[10]),forza:+c[11],ferite:c[12],avv:c[13]?c[13].split(','):[],fonti:c[14]?c[14].split(','):[],come:c[15],evita:c[16],petalo:COL[c[0]]||'#ffffff'}});
root.Specie={lista:S,FONTI,AVV,CAT,per:Object.fromEntries(S.map(s=>[s.id,s]))};
})(typeof window!=='undefined'?window:globalThis);
if(typeof module!=='undefined')module.exports=globalThis.Specie;

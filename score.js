// Ziéclair — score « Qualité × Prix », règles v1. Calcul dans le navigateur à partir de data.json, splits.json et comptes.json.
// Étiquette : révisée à la dernière séance de chaque mois, ou dès que de nouveaux comptes sont ajoutés.
// Rangs, phrase et points chiffrés : recalculés à chaque séance.
(function(root){
'use strict';
const NF=(v,p)=>v.toLocaleString('fr-FR',{minimumFractionDigits:p,maximumFractionDigits:p});
const f1=v=>NF(v,1),f0=v=>NF(v,0),pc=(v,p=1)=>NF(v*100,p)+' %';
const ok=v=>v!=null&&isFinite(v);
// Rang de 0 à 100, ex æquo au milieu ; inv = le plus petit est le meilleur
function rank(m,inv){
  const e=Object.entries(m).filter(x=>ok(x[1])),n=e.length,o={};
  for(const [k,x] of e){let lo=0,eq=-1;for(const [,y] of e){if(y<x)lo++;else if(y===x)eq++;}
    const r=n>1?100*(lo+eq/2)/(n-1):50;o[k]=inv?100-r:r;}
  return o;
}
const moy=a=>a.reduce((s,x)=>s+x,0)/a.length;
function moisAvant(iso,n){const [y,m,d]=iso.split('-').map(Number),fin=new Date(Date.UTC(y,m-n,0)).getUTCDate();return new Date(Date.UTC(y,m-1-n,Math.min(d,fin))).toISOString().slice(0,10);}
const joursEntre=(a,b)=>(Date.parse(b)-Date.parse(a))/864e5;

function creer(DATA,SPLITS,CPT){
  const D=Object.keys(DATA).sort(),Q={};
  D.forEach(d=>{const o=Q[d]={};DATA[d].quotes.forEach(q=>o[q.symbol]=q);});
  const px=(k,d)=>{const q=Q[d]&&Q[d][k];if(!q)return null;const v=q.close!=null?q.close:q.ref_price;if(!(v>0))return null;const s=(SPLITS||{})[k];return s&&s.factor&&d<s.date?v/s.factor:v;};
  const echange=(k,d)=>{const q=Q[d][k];return !!(q&&q.volume>0);};
  // Séances sans échange à la date d'indice i
  function sansEchange(k,i){let n=0,dep=null;for(let j=i;j>=0;j--){if(!Q[D[j]][k])break;if(echange(k,D[j]))break;n++;dep=D[j];}return {n,dep};}
  function suspendue(k,i){const s=(CPT.suspendues||{})[k];if(!s||D[i]<s.depuis)return null;for(let j=i;j>=0&&D[j]>=s.depuis;j--)if(echange(k,D[j]))return null;return s;}
  // Comptes connus à la date d (date d'ajout sur le site si elle est indiquée, sinon date de publication BRVM)
  const effet=c=>c.ajoute||c.publie;
  function comptes(k,d){const v=(CPT.valeurs||{})[k];if(!v)return null;const l=v.comptes.filter(c=>effet(c)<=d).sort((a,b)=>effet(a)<effet(b)?-1:1);return l.length?{f:v.famille,c:l[l.length-1],prec:l[l.length-2]||null}:null;}

  // Contrôles : renvoie un motif si la donnée n'est pas fiable, sinon null
  function controle(k,d,F){
    const {f,c,prec}=F,q=Q[d][k],p=px(k,d);
    const req=f==='E'?['ro','rn','titres']:['pnb','pnb0','frais','rbe','risque','rn','fp','fp0','bilan','titres'];
    if(req.some(x=>!ok(c[x])))return 'une donnée comptable manque';
    if(f==='B'&&Math.abs(c.pnb-c.frais-c.rbe)>.01*Math.abs(c.pnb))return 'les comptes ne sont pas cohérents entre eux';
    if(ok(c.actif)&&ok(c.passif)&&Math.abs(c.actif-c.passif)>.001*c.actif)return "le bilan ne s'équilibre pas";
    if(!(p>0))return 'le cours manque';
    if(d>(c.exercice+2)+'-09-30')return 'les derniers comptes sont trop anciens';
    const base=[c.rnt,c.rn,c.rn_bulletin,prec&&(prec.rnt||prec.rn),prec&&prec.rn_bulletin].filter(x=>x>0);
    if(q.per>0&&base.length&&!base.some(b=>Math.abs(p*c.titres/b/q.per-1)<=.1))return 'notre PER et celui du bulletin divergent';
    return null;
  }
  function dividende(k,d,c){const q=Q[d][k];if(q.div_date&&q.div_date>c.exercice+'-12-31'&&q.div_amount_net>0)return q.div_amount_net;return ok(c.div_net_prevu)?c.div_net_prevu:0;}

  function calcul(i,prev){
    const d=D[i],cible=moisAvant(d,3);let i3=-1;for(let j=0;j<=i&&D[j]<=cible;j++)i3=j;
    const R={},etat={};
    for(const k of Object.keys(Q[d])){
      const s=suspendue(k,i);if(s){etat[k]={t:'susp',depuis:s.depuis,motif:s.motif,avis:s.avis,lien:s.lien};continue;}
      const z=sansEchange(k,i);if(z.n>=5){etat[k]={t:'inactif',depuis:z.dep,n:z.n};continue;}
      const F=comptes(k,d);if(!F){etat[k]={t:'non',motif:(CPT.non_notees||{})[k]||'Comptes annuels non trouvés sur le site de la BRVM.'};continue;}
      const m=controle(k,d,F);if(m){etat[k]={t:'verif',motif:m};continue;}
      const c=F.c,p=px(k,d),rnt=ok(c.rnt)?c.rnt:c.rn;let g,perte;
      if(F.f==='E'){
        g=[ok(c.fp)?c.rn/((c.fp+(ok(c.fp0)?c.fp0:c.fp))/2):null,c.ca?c.ro/c.ca:null,c.ro0>0?c.ro/c.ro0-1:null,ok(c.dette)&&ok(c.treso)&&c.fp?(c.dette-c.treso)/c.fp:null,ok(c.flux)&&c.rn>0?c.flux/rnt:null];
        perte=c.ro<0||(ok(c.fp)&&c.fp<0);
      }else{g=[c.rn/((c.fp+c.fp0)/2),c.pnb/c.pnb0-1,c.frais/c.pnb,c.risque/c.rbe,c.fp/c.bilan];perte=c.rbe-c.risque<0||c.fp<0;}
      if(g.filter(ok).length<3){etat[k]={t:'non',motif:'Comptes publiés trop incomplets pour être notés.'};continue;}
      const hao=c.hao||0,rec=Math.abs(hao)>.1*Math.abs(c.rn)?c.rn-.75*hao:c.rn;
      const v=D.slice(Math.max(0,i-19),i+1).map(x=>(Q[x][k]||{}).value_fcfa||0).sort((a,b)=>a-b),h=v.length>>1;
      R[k]={f:F.f,c,g,perte,rec,px:p,per:rec>0?p*c.titres/rec:1e9,pb:c.fp?p*c.titres/c.fp:null,y:dividende(k,d,c)/p,t:i3>=0&&px(k,D[i3])?p/px(k,D[i3])-1:null,liq:(v.length%2?v[h]:(v[h-1]+v[h])/2)/1e6};
    }
    const K=Object.keys(R),de=(fn)=>Object.fromEntries(K.map(k=>[k,fn(R[k])]));
    const Z={},qual={};
    for(const f of ['E','B'])for(let j=0;j<5;j++)Z[f+j]=rank(Object.fromEntries(K.filter(k=>R[k].f===f).map(k=>[k,R[k].g[j]])),f==='E'?j===3:j===2||j===3);
    K.forEach(k=>{const l=[0,1,2,3,4].map(j=>Z[R[k].f+j][k]).filter(ok);qual[k]=moy(l);});
    const a=rank(de(r=>r.per),true),b=rank(de(r=>r.y)),c=rank(de(r=>r.pb),true),T=rank(de(r=>r.t));
    const prix=Object.fromEntries(K.map(k=>[k,ok(c[k])?.5*a[k]+.25*b[k]+.25*c[k]:(.5*a[k]+.25*b[k])/.75]));
    const note=Object.fromEntries(K.map(k=>[k,.45*qual[k]+.45*prix[k]+.1*(ok(T[k])?T[k]:50)]));
    const ordre=(m,l)=>l.slice().sort((x,y)=>m[y]-m[x]),on=ordre(note,K),n=K.length,qr=rank(qual),xr=rank(prix),op=ordre(prix,K),L={};
    on.forEach((k,j)=>{const r=(j+1)/n,x=R[k];x.rn=j+1;x.pct=r;x.q=qr[k];x.x=xr[k];x.note=note[k];
      const bon=x.per<=15&&x.q>=30&&x.x>=30&&x.liq>=5;
      L[k]=x.perte||r>(prev[k]==='P'?.64:.7)?'P':bon&&r<=(prev[k]==='A'?.36:.3)?'A':'N';});
    op.forEach((k,j)=>R[k].rgPrix=j+1);
    ['E','B'].forEach(f=>{const l=ordre(qual,K.filter(k=>R[k].f===f));l.forEach((k,j)=>{R[k].rgQual=j+1;R[k].nQual=l.length;});});
    K.forEach(k=>{R[k].z=[0,1,2,3,4].map(j=>Z[R[k].f+j][k]);R[k].zPer=a[k];R[k].zY=b[k];R[k].zPb=c[k];});
    return {L,R,etat,n,d};
  }

  // Rejeu des révisions depuis la base publiée
  const base=CPT.base,lab=Object.assign({},base.etiquettes),rev={};
  Object.keys(lab).forEach(k=>rev[k]=base.date);
  let derniere=base.date;
  for(let i=0;i<D.length;i++){
    if(D[i]<=base.date)continue;
    const fin=i+1<D.length&&D[i+1].slice(0,7)!==D[i].slice(0,7),avant=D[i-1]||base.date;
    const nouv=Object.entries(CPT.valeurs).filter(([,v])=>v.comptes.some(c=>effet(c)>avant&&effet(c)<=D[i])).map(x=>x[0]);
    if(!fin&&!nouv.length)continue;
    const r=calcul(i,lab);
    Object.keys(r.L).forEach(k=>{if(fin||nouv.includes(k)){lab[k]=r.L[k];rev[k]=D[i];}});
    if(fin)derniere=D[i];
  }
  const J=D.length?calcul(D.length-1,lab):{L:{},R:{},etat:{},n:0};

  function lecture(k){
    const e=J.etat[k];if(e)return e;
    const r=J.R[k];if(!r)return {t:'non',motif:'Comptes annuels non trouvés sur le site de la BRVM.'};
    // Valeur notée pour la première fois entre deux révisions : l'étiquette du jour fait foi jusqu'à la fin du mois
    const l=lab[k]||J.L[k],c=r.c,ent=r.f==='E';let m;
    if(r.perte)m="L'entreprise perd de l'argent sur son activité.";
    else if(l==='A')m=r.per>15||r.x<30?'Entreprise solide, mais le prix a monté depuis la dernière révision.':r.q>=50?'Entreprise solide à un prix raisonnable.':r.q>=30?'Entreprise correcte, à un prix bas.':'Situation en recul depuis la dernière révision.';
    else if(l==='P')m=r.q<30&&r.x<30?'Résultats faibles et action chère.':r.q<30?'Résultats parmi les plus faibles de sa catégorie.':r.x<30?"Action chère au regard des résultats de l'entreprise.":r.pct<=.64?'Situation en amélioration depuis la dernière révision.':'Qualité et prix peu favorables.';
    else if(r.pct<=.36&&r.liq<5)m='Bon profil, mais action peu échangée : difficile à revendre vite.';
    else if(r.q>=60&&r.x<40)m='Bonne entreprise, mais action déjà chère.';
    else if(r.x>=60&&r.q<40)m='Action bon marché, mais résultats en retrait sur sa catégorie.';
    else m='Profil intermédiaire : ni alerte, ni avantage net.';
    const P=[],add=(s,z,t)=>P.push({s,p:Math.abs(z-50),t}),deux=(z,a,b)=>{if(!ok(z))return;if(z>=70)add('+',z,a);else if(z<=30)add('−',z,b);},g=r.g,z=r.z;
    if(c.rn>0&&ok(g[0]))deux(z[0],`Pour 100 F de fonds propres, ${f0(g[0]*100)} F de bénéfice`,`Rentabilité inférieure à la plupart des ${ent?'entreprises':'banques'} : ${f1(g[0]*100)} F pour 100 F de fonds propres`);
    else if(c.rn<=0)add('−',0,"L'entreprise est en perte nette");
    if(ent){
      if(r.perte)add('−',0,'Son activité est déficitaire');else if(ok(g[1]))deux(z[1],`Marge d'exploitation élevée : ${pc(g[1])} des ventes`,`Marge d'exploitation faible : ${pc(g[1])} des ventes`);
      if(ok(g[2])){if(g[2]>0)deux(z[2],`Résultat d'exploitation en hausse de ${pc(g[2],0)}`,`Résultat d'exploitation presque stable : +${pc(g[2])}`);else if(!r.perte)add('−',100-z[2],`Résultat d'exploitation en baisse de ${pc(-g[2],0)}`);}
      if(ok(g[3])){if(g[3]<=0)add('+',z[3],'La trésorerie dépasse les dettes financières');else if(z[3]<=30)add('−',z[3],`Dette nette élevée : ${f1(g[3])} fois les fonds propres`);}
      if(ok(g[4])&&g[4]<0)add('−',0,"L'activité consomme de la trésorerie");
    }else{
      if(g[1]>0)deux(z[1],`Revenus (PNB) en hausse de ${pc(g[1],0)}`,`Revenus (PNB) presque stables : +${pc(g[1])}`);else add('−',Math.min(z[1],30),`Revenus (PNB) en baisse de ${pc(-g[1])}`);
      deux(z[2],`Frais bien tenus : ${pc(g[2],0)} des revenus`,`Frais élevés : ${pc(g[2],0)} des revenus`);
      deux(z[3],'Peu de pertes sur les crédits',`Pertes sur crédits élevées : ${pc(g[3],0)} du résultat brut`);
      deux(z[4],`Fonds propres confortables : ${pc(g[4],0)} du bilan`,`Fonds propres minces : ${pc(g[4],0)} du bilan`);
    }
    if(r.per<1e6)deux(r.zPer,`Prix bas : ${f1(r.per)} années de bénéfices`,r.per<=100?`Prix élevé : ${f0(r.per)} années de bénéfices`:'Prix très élevé : plus de 100 années de bénéfices');
    if(ok(r.pb)&&r.zPb<=30)add('−',r.zPb,`Le cours vaut ${f1(r.pb)} fois les fonds propres`);
    if(!r.y)add('−',20,'Pas de dividende au titre du dernier exercice');else if(r.zY>=70)add('+',r.zY,`Dividende net élevé : ${pc(r.y)} du cours`);
    if(r.liq<5)add('−',20,'Action peu échangée : difficile à revendre vite');
    P.sort((a,b)=>b.p-a.p);
    const un=P.filter(p=>p.s===(l==='P'?'−':'+')),au=P.filter(p=>p.s!==(l==='P'?'−':'+'));let sel=un.slice(0,2).concat(au.slice(0,1));
    if(sel.length<3)sel=sel.concat(P.filter(p=>!sel.includes(p)).slice(0,3-sel.length));
    // Pourquoi notre PER peut différer du bulletin
    const q=Q[D[D.length-1]][k],np=[];
    if(q.per>0&&r.per<1e6&&Math.abs(r.per/q.per-1)>.03){
      if(ok(c.rnt)&&c.rnt!==c.rn)np.push('il ne retient que le bénéfice revenant aux actionnaires du groupe');
      if(ok(c.hao)&&r.rec!==c.rn)np.push('il écarte les gains ou pertes exceptionnels');
      if(c.rn_bulletin)np.push('le bulletin utilise les comptes aux normes IFRS');
    }
    const pos=100*(1-(r.rn-.5)/J.n),zone={A:[73,97],N:[33,67],P:[4,27]}[l];
    return {t:'ok',l,nom:{A:'Attractif',N:'Neutre',P:'Prudence'}[l],cls:{A:'buy',N:'hold',P:'sell'}[l],phrase:m,points:sel.map(p=>[p.s,p.t]),
      aiguille:Math.max(zone[0],Math.min(zone[1],pos)),note:r.note,rgQual:r.rgQual,nQual:r.nQual,rgPrix:r.rgPrix,n:J.n,banque:!ent,revue:rev[k]||derniere,
      per:r.per<1e6?r.per:null,rdt:r.y,roe:c.rn>0||ok(g[0])?g[0]:null,g,exercice:c.exercice,publie:c.publie,notePer:np};
  }
  const cache={};
  return {get:k=>cache[k]||(cache[k]=lecture(k)),derniere,labels:lab,_J:J,_calcul:calcul,_D:D};
}
root.ZScore={creer};
if(typeof module!=='undefined')module.exports=root.ZScore;
})(typeof window!=='undefined'?window:globalThis);

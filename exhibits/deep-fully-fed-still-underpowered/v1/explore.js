'use strict';
(()=>{
const root=document.querySelector('.whale-lab');
const q=s=>root.querySelector(s), all=s=>[...root.querySelectorAll(s)];
const fmt=x=>x.toLocaleString('en-US',{maximumFractionDigits:1});
const put=(id,v)=>q('#'+id).textContent=v;
const pressed=(s,n)=>all(s).forEach((b,i)=>b.setAttribute('aria-pressed',i===n));
const data={"trial":[{"commit":44478,"ordinal":0,"wet_kg":0.8568},{"commit":44734,"ordinal":0,"wet_kg":0.8537455888145375},{"commit":45050,"ordinal":0,"wet_kg":0.8549660444677679},{"commit":45150,"ordinal":0,"wet_kg":0.8568}],"uninterrupted":[{"commit":44478,"ordinal":0,"wet_kg":0.8568},{"commit":44734,"ordinal":0,"wet_kg":0.8537455888145375},{"commit":45050,"ordinal":0,"wet_kg":0.8549660444677679},{"commit":45150,"ordinal":0,"wet_kg":0.8568}],"interrupted_after_commit":45050};
const meals=all('.meals button');
function choose(i){
 const r=data.trial[i], c=data.uninterrupted[i], cut=r.commit===data.interrupted_after_commit;
 pressed('.meals button',i);
 put('when','Step '+fmt(r.commit)+(cut?' · Interruption':''));
 put('trial',r.wet_kg.toFixed(6)+' kg');put('control',c.wet_kg.toFixed(6)+' kg');
 put('detail',cut?'Both receipts point to this same saved step. The meal appears once in each run.':(i<2?'Before the interruption.':'After recovery.')+' Both records show the same withdrawal.');
}
meals.forEach((b,i)=>b.onclick=()=>choose(i));
const food=q('#food'),step=q('#step');
function budget(){
 const grams=Number(food.value)/10, gain=grams*3420, cost=19376.4;
 put('rate',fmt(grams)+' g/s');food.setAttribute('aria-valuetext',fmt(grams)+' grams per second');
 put('absorb',fmt(gain));q('#fill').style.width=(gain/cost*100)+'%';
 put('gap',fmt(cost-gain)+' J/s short');
 put('cover',(grams===4?'At the limit, digestion covers ':'Digestion covers ')+fmt(gain/cost*100)+'% of minimum upkeep.');
}
function payment(){
 const n=Number(step.value);
 put('elapsed',fmt(n/2)+' s');step.setAttribute('aria-valuetext',fmt(n/2)+' seconds');
 put('stepno','Step '+n+' of 120');put('opening',n===1?'0 J':'6,840 J');put('miss',n===1?'9,688.2 J':'2,848.2 J');
 put('unpaid',fmt((96882+(n-1)*28482)/10)+' J unpaid so far');
 all('.steps button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.n===step.value));
}
all('.steps button').forEach(b=>b.onclick=()=>{step.value=b.dataset.n;payment()});
food.oninput=budget;step.oninput=payment;
all('.choices button').forEach((b,i)=>b.onclick=()=>{
 pressed('.choices button',i);all('.view').forEach((v,j)=>v.hidden=i!==j)
});
choose(2);budget();payment();root.hidden=false;
})();

'use strict';
(()=>{
const el=id=>document.getElementById(id),names=['Red','Pearl','Blue'],target=[2,0,1,0,1,2,1,2,0],buttons=[...el('buttons').children];
const merge=(a,b)=>a===b?a:a===1?b:b===1?a:1;
let budget=1,chosen=0;
function route(i){return budget===1?0:budget===2?Number(i===0):i===0?2:i===8?0:1}
function answer(i,m){let v=merge(Math.floor(i/3),i%3);return budget===1?v:budget===2?(m?2:v):merge(merge(v,m),m)}
function fixed(){
 let m=Number(el('msg').value);el('table').textContent=['       Red   Pearl Blue',...[0,1,2].map(a=>names[a].padEnd(7)+[0,1,2].map(b=>names[answer(3*a+b,m)].padEnd(6)).join('').trimEnd())].join('\n')
}
const cells=[];
target.forEach((t,i)=>{
 if(i%3===0)el('grid').insertAdjacentHTML('beforeend','<small>'+names[i/3]+'</small>');
 const btn=document.createElement('button');btn.onclick=()=>{chosen=i;draw()};el('grid').append(btn);cells.push(btn);
});
function draw(){
 let good=0;
 buttons.forEach((b,j)=>b.setAttribute('aria-pressed',budget===j+1));
 cells.forEach((c,i)=>{
 const out=answer(i,route(i)),ok=out===target[i];good+=Number(ok);
 c.dataset.ok=ok;c.setAttribute('aria-pressed',chosen===i);
 c.innerHTML='<span><i class="sw c'+out+'"></i>'+names[out]+'</span>'+(ok?'✓':'×');
 c.setAttribute('aria-label',names[Math.floor(i/3)]+' and '+names[i%3]+', answer '+names[out]+', '+(ok?'correct':'miss'));
 });
 const i=chosen,x=Math.floor(i/3),y=i%3,m=route(i),v=merge(x,y),out=answer(i,m);
 el('score').textContent=good+' / 9';el('bar').style.width=100*good/9+'%';
 el('pair').textContent=names[x]+' + '+names[y];
 el('verdict').innerHTML='<span class="pill '+(out===target[i]?'':'bad')+'">Target '+names[target[i]]+' · Got '+names[out]+'</span>';
 el('why').textContent=budget===3?'Send '+names[m].toLowerCase()+'. The first merge gives '+names[v].toLowerCase()+'. Using the message twice takes the answer through '+names[merge(v,m)].toLowerCase()+' to '+names[out].toLowerCase()+'.':budget===2&&m?'Red with red selects the constant blue rule. All other pairs use the ordinary merge.':'Use the ordinary merge. Equal colors stay put, pearl yields to its partner, and red with blue gives pearl.';
 el('msg').replaceChildren();(budget===1?['Merge']:budget===2?['Merge','Constant blue']:names).forEach((n,j)=>el('msg').add(new Option(n,j)));el('msg').value=String(m);fixed()
}
el('msg').onchange=fixed;buttons.forEach((b,i)=>b.onclick=()=>{budget=i+1;draw()});draw();

document.querySelector('.lab').hidden=false;
})();

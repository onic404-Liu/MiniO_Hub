const $=(s,r=document)=>r.querySelector(s);
const rnd=n=>Math.floor(Math.random()*n);
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=rnd(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
let _ac;
function beep(f=440,d=.08,type='sine',v=.07){try{_ac=_ac||new(window.AudioContext||window.webkitAudioContext)();const o=_ac.createOscillator(),g=_ac.createGain();o.type=type;o.frequency.value=f;g.gain.setValueAtTime(v,_ac.currentTime);g.gain.exponentialRampToValueAtTime(.001,_ac.currentTime+d);o.connect(g);g.connect(_ac.destination);o.start();o.stop(_ac.currentTime+d)}catch(e){}}
function buzz(ms=30){try{navigator.vibrate&&navigator.vibrate(ms)}catch(e){}}
function load(k,d){try{const v=localStorage.getItem('pg_'+k);return v==null?d:JSON.parse(v)}catch(e){return d}}
function save(k,v){try{localStorage.setItem('pg_'+k,JSON.stringify(v))}catch(e){}}
function toast(t){const d=document.createElement('div');d.className='toast';d.textContent=t;document.body.appendChild(d);setTimeout(()=>d.remove(),1900)}
function overlay(title,sub,btns){
  const p=document.createElement('div');p.className='panel';
  p.innerHTML='<h2></h2><p></p>';p.firstChild.textContent=title;p.children[1].innerHTML=sub;
  btns.forEach(b=>{const e=document.createElement('button');e.className='main';e.textContent=b[0];e.onclick=()=>{p.remove();b[1]&&b[1]()};p.appendChild(e)});
  document.body.appendChild(p);return p;
}
function fitCanvas(cv,cb){const f=()=>{const d=Math.min(devicePixelRatio||1,2);cv.width=innerWidth*d;cv.height=innerHeight*d;cv.getContext('2d').setTransform(d,0,0,d,0,0);cb&&cb(innerWidth,innerHeight)};addEventListener('resize',f);f()}

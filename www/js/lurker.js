"use strict";
/* ============================== The Lurker (1.8) ==============================
   A creature that hunts by sound. It cannot see you; it hears you.
   - Standing still or hiding makes no sound. Sneaking is heard only right next
     to it, walking about four steps away, running from far away.
   - When it hears you, it walks to where the sound was, then searches.
   - Its own music plays while it is on the level: a low drone and a slow,
     sad bell tune. The closer it is, the louder and more out of tune it gets.
   - Its footsteps come from its side, slow and careful.
   - Hiding is safe if it did not hear you go in. If it heard you, it may
     tear the hiding spot open.
   The Lurker mode: six levels with only the Lurker hunting you. The Lurker
   endless mode: how deep you get before it finds you. The Lurker also turns
   up now and then in Endless mode, from depth 5.
   Uses the game's globals (G, MT, BEST, ACH, t, PT, say, bfs, moveMon,
   stepToward, wander, spot, osc, noise, filt, gainNode, envelope, A, unlock). */
(function(){
const L=(en,pt,v)=>{if(pt)PT[en]=pt;return t(en,v);};
const GOAL=6;                                   // levels to finish the Lurker mode

MT.lurker={name:'the Lurker',sound:'slow, careful footsteps that stop whenever you stop',
  pt:{name:'o Espreitador',sound:'passos lentos e cuidadosos que param sempre que você para'},
  sfx:null,sense:4,chase:0.6,hostile:true};
BEST.lurker={en:['Something tall that lives in the dark corners of the Backrooms. Nobody has seen its face. It has no eyes, only ears.','It hunts by sound. Stand still or hide and it cannot find you. Sneak and it only hears you up close. Walk and it hears you a few steps away. Run and it hears you from far away. Its music gets louder and more out of tune as it gets closer.'],
  pt:['Algo alto que vive nos cantos escuros dos Backrooms. Ninguém viu o rosto dele. Ele não tem olhos, só ouvidos.','Ele caça pelo som. Fique parado ou se esconda e ele não te acha. Andando devagar, ele só ouve de perto. Andando normal, ele ouve a alguns passos. Correndo, ele ouve de longe. A música dele fica mais alta e mais desafinada quando ele chega perto.']};
if(typeof BORDER!=='undefined'&&!BORDER.includes('lurker'))BORDER.splice(2,0,'lurker');
ACH.push({id:'lurkwin',en:['Unheard','Escape the Lurker mode.'],pt:['Sem Ser Ouvido','Escape do modo Espreitador.']},
         {id:'lurknerves',en:['Nerves of Steel','Escape the Lurker mode without hiding once.'],pt:['Nervos de Aço','Escape do modo Espreitador sem se esconder nenhuma vez.']},
         {id:'lurkbreath',en:['Hold Your Breath','Hide while the Lurker stops right outside, and let it walk away.'],pt:['Prenda a Respiração','Fique escondido enquanto o Espreitador para bem do lado de fora, e deixe ele ir embora.']});
Object.assign(PT,{'the lurker':'o espreitador','the lurker endless':'o espreitador infinito'});

/* ---------- how far it hears you ---------- */
function earshot(){
  if(G.inHide)return 0;
  const still=G._pPos&&G._pPos[0]===G.x&&G._pPos[1]===G.y&&!G.sprinted;
  if(still)return 0;
  let r=G.sprinted?10:G.sneak?1:4;
  if(S.diff==='easy')r=Math.max(G.sneak?1:0,r-1); else if(S.diff==='nightmare')r+=1;
  return r;
}
const lurkers=()=>(G.mons||[]).filter(m=>m.type==='lurker');

/* ---------- its turn (called from monstersTurn) ---------- */
// it only walks into you if it is coming for you: roaming, it never bumps into you by luck
function step(m,k){if(k===undefined||k<0)return;if(!m.hunting&&m.x+DX[k]===G.x&&m.y+DY[k]===G.y)return;moveMon(m,k);}
window.lurkerTurn=function(m,d,dist){
  if(!m.told){m.told=true;seeMon('lurker');if(!G.lurk)G.extras.push({text:L('Somewhere close, slow footsteps stop whenever you stop. The Lurker is on this level. It hunts by sound. Move quietly.','Em algum lugar perto, passos lentos param sempre que você para. O Espreitador está neste nível. Ele caça pelo som. Ande em silêncio.')});}
  const r=earshot();
  // loud things you throw or set off pull it too
  if(G.noise&&G.noise.turns>0){const nd=bfs(G.noise.x,G.noise.y);if(nd[m.y][m.x]<=12){m.tx=G.noise.x;m.ty=G.noise.y;m.search=0;}}
  if(d>0&&d<=r){
    if(!m.hunting){const {w,pan}=relDirWords(m.x,m.y);lurkHeard(pan);
      G.extras.push({text:L('The footsteps stop, {w}. The Lurker heard you.','Os passos param, {w}. O Espreitador ouviu você.',{w})});}
    m.hunting=true;m.tx=G.x;m.ty=G.y;m.search=0;
    moveMon(m,stepToward(dist,m.x,m.y));
    if(G.sprinted&&d>2)moveMon(m,stepToward(bfs(G.x,G.y),m.x,m.y));
  }else if(m.tx!==undefined&&m.tx!==null){
    if(m.x===m.tx&&m.y===m.ty){m.tx=null;m.search=4;}
    else step(m,stepToward(bfs(m.tx,m.ty),m.x,m.y));
  }else if(m.search>0){m.search--;{const ds=[0,1,2,3].filter(k=>isOpen(m.x,m.y,k));if(ds.length)step(m,ds[Math.floor(Math.random()*ds.length)]);}
    if(m.search===0&&m.hunting){m.hunting=false;G.extras.push({text:L('The footsteps slow down and drift away. It lost you.','Os passos ficam mais lentos e se afastam. Ele perdeu você.')});}
  }else{
    // roams the level slowly
    if(!m.roam||(m.x===m.roam[0]&&m.y===m.roam[1])||Math.random()<0.05){const c=[];for(let y=0;y<G.h;y++)for(let x=0;x<G.w;x++)if(dist[y][x]<90&&dist[y][x]>=2)c.push([x,y]);if(c.length)m.roam=c[Math.floor(Math.random()*c.length)];}
    if(m.roam&&Math.random()<0.55)step(m,stepToward(bfs(m.roam[0],m.roam[1]),m.x,m.y));
  }
  G.lurkD=bfs(G.x,G.y)[m.y][m.x];
};
// when you go into a hiding spot while it is hunting close by, it knows where you went
window.lurkSawHide=function(){lurkers().forEach(m=>{m.sawHide=!!(m.hunting&&G.lurkD!==undefined&&G.lurkD<=4);});};

/* ---------- sounds ---------- */
function lurkHeard(pan){if(!A.ctx)return;const tt=now();const out=spot(pan,0.7,0.2);
  const o=osc('sawtooth',58,tt,1.6);o.frequency.linearRampToValueAtTime(52,tt+1.5);const g=gainNode(0);envelope(g,tt,0.25,0.35,1.3);o.connect(filt('lowpass',380,2)).connect(g).connect(out);
  const n=noise(tt+0.1,1.2);const ng=gainNode(0);envelope(ng,tt+0.1,0.4,0.18,0.8);n.connect(filt('bandpass',700,3)).connect(ng).connect(out);}
const origStep=monStep;
monStep=function(m,pan,vol,muffle){
  if(m.type!=='lurker')return origStep(m,pan,vol,muffle);
  const tt=now();const out=spot(pan,vol,muffle);
  [0,0.95].forEach((dl,i)=>{const o=osc('sine',68-i*4,tt+dl,0.45);o.frequency.exponentialRampToValueAtTime(40,tt+dl+0.4);const g=gainNode(0);envelope(g,tt+dl,0.03,0.55,0.4);o.connect(g).connect(out);
    const n=noise(tt+dl+0.05,0.35);const ng=gainNode(0);envelope(ng,tt+dl+0.05,0.08,0.12,0.25);n.connect(filt('bandpass',420,1.5)).connect(ng).connect(out);});
};
const origMonSound=monSound;
monSound=function(m,pan,vol,muffle){if(m.type!=='lurker')return origMonSound(m,pan,vol,muffle);lurkHeard(pan);};

/* ---------- its music: louder and more out of tune as it gets closer ---------- */
const MZ={on:false,nodes:null,timer:0,level:0};
const TUNE=[220,207.65,196,174.61,196,164.81,174.61,146.83];
function musicStart(){if(MZ.on||!A.ctx)return;MZ.on=true;const c=A.ctx,tt=now();
  const g=c.createGain();g.gain.value=0.0001;g.connect(A.music);
  const lp=filt('lowpass',320,1.2);lp.connect(g);
  const o1=c.createOscillator();o1.type='sawtooth';o1.frequency.value=55;
  const o2=c.createOscillator();o2.type='sawtooth';o2.frequency.value=82.4;
  const lfo=c.createOscillator();lfo.frequency.value=0.18;const lg=c.createGain();lg.gain.value=60;lfo.connect(lg).connect(lp.frequency);
  o1.connect(lp);o2.connect(lp);[o1,o2,lfo].forEach(o=>o.start(tt));
  MZ.nodes={g,o1,o2,lfo};let i=0;
  const bell=()=>{if(!MZ.on)return;const near=MZ.level;const tt2=now();
    const f=TUNE[i%TUNE.length]*(1-near*0.035)*(1+(Math.random()-0.5)*near*0.02);
    [1,2.4].forEach((k,j)=>{const o=osc('sine',f*k,tt2,3);const bg=gainNode(0);envelope(bg,tt2,0.01,(0.05+near*0.12)*(j?0.3:1),2.6);o.connect(bg).connect(A.music);});
    i++;MZ.timer=setTimeout(bell,(2300-near*900)+(i%TUNE.length===0?2000:0));};
  bell();}
function musicStop(){if(!MZ.on)return;MZ.on=false;clearTimeout(MZ.timer);const n=MZ.nodes;MZ.nodes=null;if(!n)return;const tt=now();
  n.g.gain.cancelScheduledValues(tt);n.g.gain.setTargetAtTime(0.0001,tt,0.8);setTimeout(()=>{try{[n.o1,n.o2,n.lfo].forEach(o=>o.stop());n.g.disconnect();}catch(e){}},4000);}
setInterval(()=>{
  const playing=G&&G.state==='play'&&G.mons&&lurkers().length&&!G.mbm;
  if(!playing||!A.ctx){musicStop();return;}
  musicStart();const d=G.lurkD===undefined?12:G.lurkD;const near=Math.max(0,Math.min(1,(10-d)/9));MZ.level=near;
  const n=MZ.nodes;if(!n)return;const tt=now();
  n.g.gain.setTargetAtTime(0.03+near*0.22,tt,0.6);
  n.o2.frequency.setTargetAtTime(82.4*(1+near*0.045),tt,0.8);          // the fifth drifts sharp: out of tune
  n.lfo.frequency.setTargetAtTime(0.18+near*2.2,tt,0.8);               // and it starts to tremble
},400);

/* ---------- the Lurker mode ---------- */
window.lurkDef=function(depth){
  const pool=LEVELS.map((l,i)=>i).filter(i=>!LEVELS[i].run&&!LEVELS[i].secret&&!LEVELS[i].final&&!LEVELS[i].boss);
  const base=pool[Math.floor(Math.random()*pool.length)],b=LEVELS[base];const sz=Math.min(7+depth,13);
  const def={...b,base,w:sz,h:Math.max(6,sz-1),items:{...b.items},mbm:false,calm:false,lurkLevel:true};
  def.mons=(b.mons||[]).filter(x=>MT[x]&&!MT[x].hostile&&x!=='mbm'&&x!=='marcus').concat(['lurker']);
  if(G.lurk&&G.lurk.endless&&depth>=8)def.mons.push('lurker');
  delete def.items.tape;delete def.items.flashlight;delete def.items.radio;
  def.hides=Math.max(b.hides||0,4+Math.floor(depth/3));
  def.pt={...b.pt};return def;
};
window.startLurker=function(endless){G.hard=false;G.ngp=0;G.skills=new Set();
  G.lurk={endless:!!endless,hides:0};G.mode='endless';G.depth=1;G.inv=freshInv();G.inv.flashlight=true;G.inv.battery=60;G.inv.radio=true;
  G.sanity=100;G.steps=0;G.deaths=0;G.tapes=new Set();G.lastTape=-1;G.drank=false;G.startTime=Date.now();G.sneak=false;setSneakUI();
  G.edef=lurkDef(1);G.level=G.edef.base;initAudio();newLevel();show('game');
  const how=L('Something is down here with you. It cannot see, but it can hear. Stand still and it cannot find you. Sneak and it only hears you up close. Walk and it hears you a few steps away. Run and it hears you from far away. Its music gets louder and more out of tune as it comes closer, and its footsteps tell you which side it is on. Hide if you have to, but if it hears you go in, it may find you.',
    'Tem alguma coisa aqui embaixo com você. Ela não enxerga, mas ouve. Fique parado e ela não te acha. Andando devagar, ela só ouve de perto. Andando normal, ela ouve a alguns passos. Correndo, ela ouve de longe. A música dela fica mais alta e mais desafinada quando ela chega perto, e os passos dizem de que lado ela está. Se esconda se precisar, mas se ela ouvir você entrar, pode te achar.');
  const head=endless?L('The Lurker, endless. How deep can you go before it finds you? Your best is depth {b}.','O Espreitador, infinito. Até onde você chega antes que ele te ache? Seu recorde é profundidade {b}.',{b:lsGet('br_lurkbest',0)})
                    :L('The Lurker. Escape {n} levels with it hunting you.','O Espreitador. Escape de {n} níveis com ele caçando você.',{n:GOAL});
  say([head,how,lurkLevelName(),introText(),pathsText()].join(' '));
};
function lurkLevelName(){return G.lurk.endless?t('Depth {n}.',{n:G.depth}):L('Level {n} of {total}.','Nível {n} de {total}.',{n:G.depth,total:GOAL});}
window.lurkStatus=function(){return G.lurk.endless?L('The Lurker, endless. Depth {n}.','O Espreitador, infinito. Profundidade {n}.',{n:G.depth}):L('The Lurker. Level {n} of {total}.','O Espreitador. Nível {n} de {total}.',{n:G.depth,total:GOAL});};
window.lurkExit=function(parts,exitText){
  if(!G.lurk.endless&&G.depth>=GOAL){G.state='over';unlock('lurkwin');if(!G.lurk.hides)unlock('lurknerves');
    const msg=[...parts,exitText,L('The music fades behind you. The footsteps stop, and do not start again. You escaped the Lurker.','A música some atrás de você. Os passos param, e não voltam. Você escapou do Espreitador.')].filter(Boolean).join(' ');
    showEnd(L('YOU ESCAPED THE LURKER','VOCÊ ESCAPOU DO ESPREITADOR'),[[t('Time'),elapsedText()],[t('Steps'),G.steps],[L('Times you hid','Vezes que se escondeu'),G.lurk.hides]],msg);return true;}
  G.depth++;if(G.lurk.endless){const best=lsGet('br_lurkbest',0);if(G.depth>best)lsSet('br_lurkbest',G.depth);}
  say([...parts,exitText,L('Behind you, the footsteps start again. It is following you down.','Atrás de você, os passos começam de novo. Ele está seguindo você para baixo.'),continueHint()].filter(Boolean).join(' '));
  afterExit(()=>{G.sanity=Math.min(100,G.sanity+20);G.sneak=false;setSneakUI();G.edef=lurkDef(G.depth);G.level=G.edef.base;
    initAudio();newLevel();show('game');say(lurkLevelName()+' '+introText()+' '+pathsText());},4500);
  return true;
};
window.lurkOver=function(parts){G.state='over';
  const stats=[[t('Time'),elapsedText()],[t('Steps'),G.steps]];
  if(G.lurk.endless){const best=Math.max(lsGet('br_lurkbest',0),G.depth);lsSet('br_lurkbest',best);stats.unshift([t('Depth reached'),G.depth],[t('Best depth'),best]);}
  else stats.unshift([L('Level','Nível'),L('{n} of {total}','{n} de {total}',{n:G.depth,total:GOAL})]);
  showEnd(L('THE LURKER FOUND YOU','O ESPREITADOR TE ACHOU'),stats,[...parts,L('Your sanity hits zero. The music stops. It found you.','Sua sanidade chega a zero. A música para. Ele te achou.')].join(' '));
};
window.lurkRetry=()=>startLurker(G.lurk&&G.lurk.endless);

// in the Lurker mode its music is the only music: just a low hum under it
const origLM=levelMusic;levelMusic=function(){if(G.lurk&&G.mode==='endless'){if(!A.ctx||G.mbm)return;onlyMusic({drone:0.3},3);return;}return origLM.apply(this,arguments);};

/* ---------- counting hides (for Nerves of Steel) ---------- */
const origHide=hide;hide=function(){if(G.lurk&&G.state==='play'&&!G.inHide)G.lurk.hides++;return origHide.apply(this,arguments);};

/* ---------- menu ---------- */
const menu=document.getElementById('mEndless');
if(menu){
  const mk=(id,en,pt,fn)=>{const b=document.createElement('button');b.id=id;b.innerHTML='<span data-l="en">'+en+'</span><span data-l="pt">'+pt+'</span>';b.addEventListener('click',fn);return b;};
  const b2=mk('mLurkEnd','The Lurker, endless','O Espreitador, infinito',()=>startLurker(true));
  const b1=mk('mLurk','The Lurker','O Espreitador',()=>startLurker(false));
  menu.after(b1);b1.after(b2);
}
})();

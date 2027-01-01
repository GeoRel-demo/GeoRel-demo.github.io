'use strict';
const $=id=>document.getElementById(id), pad=n=>String(n).padStart(2,'0');
const ico=s=>'<svg aria-hidden="true"><use href="#i-'+s+'"/></svg>';
const motion=n=>'media/motion-'+pad(PAIRS[n].motion);
const ref=n=>'media/ref-'+pad(PAIRS[n].reference)+'.png';
const path=(n,method)=>method==='georel'
  ? 'results/'+pad(n) : 'media/'+pad(n)+'/'+method;
const methods={anycharv:'AnyCharV',hunyuan:'HunyuanCustom',mimo:'MIMO',mocha:'MoCha',scail:'SCAIL-2',vace:'VACE',wan:'Wan-Animate',georel:'GeoRel (Ours)'};
const names={ref:'Reference image',drive:'Driving video',...methods};
const media=(uri,alt)=>'<video playsinline muted loop preload="none" disablepictureinpicture poster="'+uri+'.jpg" data-src="'+uri+'.mp4" aria-label="'+alt+'"></video>';
const playable=v=>{v.muted=true;if(!v.hasAttribute('src'))v.src=v.dataset.src;return v};
const clear=el=>{el.querySelectorAll('video').forEach(v=>{v.pause();v.abort?.abort();if(v.objectURL)URL.revokeObjectURL(v.objectURL);v.removeAttribute('src');v.load()});el.replaceChildren()};
// Use the same seekable source for comparisons and enlarged videos on static hosts.
async function loadSeekable(v){
  if(!['http:','https:'].includes(location.protocol))return playable(v);
  const abort=new AbortController();
  v.abort=abort;
  v.muted=true;
  try{
    const response=await fetch(v.dataset.src,{signal:abort.signal,credentials:'omit',referrerPolicy:'no-referrer'});
    if(!response.ok)throw new Error('HTTP '+response.status);
    const blob=await response.blob();
    if(abort.signal.aborted)return;
    v.objectURL=URL.createObjectURL(blob);
    v.src=v.objectURL;
  }catch{
    if(!abort.signal.aborted)playable(v);
  }
}
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const visible=()=>!document.hidden&&!$('modal').open;
const observe=(el,func)=>new IntersectionObserver(([e])=>func(e.isIntersecting),{threshold:0.01}).observe(el);
// Numbered clips in dance/ follow the same order as these descriptions.
const danceClips=[
  "Turn with trailing sleeves",
  "Leg lift in a split skirt",
  "Overhead sweep with sheer sleeves",
  "Spin in a layered skirt",
  "Turn in a wide-sleeved robe",
  "Side leg lift in pleated trousers",
  "Pivot in a skirt with a fringed hem",
  "Circular sweep with long sleeves",
  "Backbend and turn in a long skirt",
  "Spin in a pleated pink skirt",
  "Skirt lift and turn by the water",
  "Overhead reach with wide cuffs",
  "Deep bend in a full skirt",
  "Fan dance in a sheer overskirt",
  "Turn with flowing red silk"
];
const gallerySize=()=>innerWidth<=520?2:innerWidth<=760?3:5;
let batch=0,k=0,gPlaying=!reduced,gVisible=false;
function gallery(){
  k=gallerySize();
  const pages=Math.ceil(danceClips.length/k);
  batch=(batch+pages)%pages;
  clear($('gallery'));
  for(let j=0;j<k;j++){
    const index=(batch*k+j)%danceClips.length;
    const uri='dance/'+pad(index+1),title=danceClips[index];
    const b=document.createElement('button');
    b.className='sample';
    b.setAttribute('aria-label','Enlarge dataset clip · '+title);
    b.innerHTML=media(uri,title)+'<span>'+ico('expand')+'</span>';
    b.onclick=()=>enlarge(title,uri+'.mp4',false,'single',{play:gPlaying,time:b.querySelector('video').currentTime});
    $('gallery').append(b);
  }
  $('dots').innerHTML=Array.from({length:pages},(_,i)=>'<button aria-label="Dataset page '+(i+1)+'" aria-pressed="'+(batch===i)+'"></button>').join('');
  Array.from($('dots').children).forEach((b,i)=>b.onclick=()=>{batch=i;gallery()});
  heroState();
}
function heroState(){
  $('galleryPlay').innerHTML=ico(gPlaying?'pause':'play')+(gPlaying?'Pause clips':'Play clips');
  $('gallery').querySelectorAll('video').forEach(v=>{
    if(gVisible&&visible()&&gPlaying)playable(v).play().catch(e=>{if(e.name==='NotAllowedError'){gPlaying=false;heroState()}});
    else v.pause();
  });
}
$('heroPrev').onclick=()=>{batch--;gallery()};
$('heroNext').onclick=()=>{batch++;gallery()};
$('galleryPlay').onclick=()=>{gPlaying=!gPlaying;heroState()};
addEventListener('resize',()=>{if(gallerySize()!==k){batch=Math.floor(batch*k/gallerySize());gallery()}});
let touch;
$('gallery').addEventListener('touchstart',e=>touch=e.touches[0],{passive:true});
$('gallery').addEventListener('touchend',e=>{if(!touch)return;const end=e.changedTouches[0],dx=touch.clientX-end.clientX;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(touch.clientY-end.clientY)*1.6){batch+=Math.sign(dx);gallery()}touch=null},{passive:true});
gallery();observe($('gallery'),v=>{gVisible=v;heroState()});

const dialog=$('modal');
const panes=['ref','anycharv','hunyuan','mimo','mocha','drive','scail','vace','wan','georel'];

// Both views use the same play button and read-only progress indicator.
function playbackBar(label){
  const bar=$('playbackTemplate').content.firstElementChild.cloneNode(true);
  const button=bar.querySelector('.play'), progress=bar.querySelector('progress');
  function showPlaying(playing){
    const action=(playing?'Pause ':'Play ')+label;
    if(button.getAttribute('aria-label')===action)return;
    button.setAttribute('aria-label',action);
    button.innerHTML=ico(playing?'pause':'play');
  }
  return {bar,button,progress,showPlaying};
}

// Each section owns its case selection, playback clock and decoder state.
function createComparison(section){
  const group=section.dataset.group;
  const ids=Object.keys(PAIRS).map(Number).filter(id=>PAIRS[id].group===group);
  // Number cases within each group. Media paths still use the source IDs.
  const caseLabel=id=>'Case '+pad(ids.indexOf(id)+1);
  section.querySelector('h3').after($('comparisonTemplate').content.cloneNode(true));
  const ui={};
  for(const name of ['caseTitle','prevCase','nextCase','stage','status']){
    ui[name]=section.querySelector('.'+name);
  }
  const stage=ui.stage;
  const controls=playbackBar('comparison');
  stage.before(controls.bar);
  let n=ids[0],videos=[],playing=!reduced,onScreen=false,frame=0,epoch=0,ready=false,busy=false;

  const canPlay=()=>onScreen&&visible()&&playing&&ready;
  function lastFrame(){
   const duration=videos[0]?.duration;
   return Number.isFinite(duration)?Math.max(1,Math.round(duration*30)-1):1;
  }
  const paint=()=>{
   controls.progress.value=frame/lastFrame();
   controls.showPlaying(playing);
  };
  function stop(){videos.forEach(v=>v.pause())}
  function pinpoint(f){
   frame=Math.max(0,Math.min(lastFrame(),Math.round(f)));
   const t=(frame+.18)/30;
   videos.forEach(v=>{if(v.readyState>=1&&Math.abs(v.currentTime-t)>.001)v.currentTime=t});
   paint();
  }
  function warm(){
   if(!onScreen)return;
   const stamp=epoch;
   videos.forEach(v=>{if(!v.hasAttribute('src')&&!v.abort){
    v.preload='auto';
    // Reset the whole grid at the loop boundary, even if one decoder finishes early.
    v.loop=false;
    v.addEventListener('ended',()=>{
      if(stamp!==epoch||!playing||!v.ended||!ready)return;
      ready=false;stop();pinpoint(0);resume();
    });
    v.addEventListener('error',()=>{
      if(stamp===epoch)ui.status.textContent='Could not load a video. Check that the complete media folder is available.';
    });
    v.addEventListener('loadedmetadata',()=>{if(stamp===epoch&&(frame||!playing))v.currentTime=(frame+.18)/30},{once:true});
    const checkReady=()=>{if(stamp===epoch)resume()};
    v.addEventListener('canplay',checkReady);
    v.addEventListener('seeked',checkReady);
    v.addEventListener('waiting',()=>{
     if(stamp!==epoch||!canPlay()||v.seeking||v.readyState>=3)return;
     // Seek all decoders to the same frame so a paused, starved decoder can refill.
     ready=false;stop();pinpoint(frame);ui.status.textContent='Buffering synchronized videos…';
     resume();
    });
    loadSeekable(v);
   }});
  }
  function resume(){
   paint();
   if(!onScreen||!visible()){stop();return}
   warm();
   ready=videos.every(v=>v.readyState>=3&&!v.seeking);
   if(!ready||busy)return;
   ui.status.textContent='';
   if(!playing){stop();return}
   if(videos.every(v=>!v.paused))return;
   if(videos.some(v=>v.ended)){ready=false;stop();pinpoint(0);return}
   busy=true;
   const stamp=epoch;
   const master=videos[0];
   videos.forEach(v=>{if(Math.abs(v.currentTime-master.currentTime)>.055)v.currentTime=master.currentTime});
   Promise.all(videos.map(v=>v.play())).catch(e=>{
    if(stamp===epoch&&e.name!=='AbortError'){playing=false;stop();paint();ui.status.textContent='Use Play to start the synchronized videos.'}
   }).finally(()=>{if(stamp===epoch){busy=false;if(!canPlay())stop()}});
  }
  function update(){
   if(canPlay()&&videos.length&&!videos[0].paused){
     const t=videos[0].currentTime;
     const level=Math.min(lastFrame(),Math.floor(t*30));
     if(frame!==level){frame=level;controls.progress.value=frame/lastFrame()}
     for(const v of videos.slice(1)){
      if(!v.seeking&&!v.ended&&Math.abs(v.currentTime-t)>.065){
        ready=false;stop();pinpoint(frame);break;
      }
     }
   }
  }
  function renderCase(){
   epoch++;busy=false;ready=false;clear(stage);
   frame=0;
   const label=caseLabel(n);
   ui.caseTitle.textContent=label;
   panes.forEach(m=>{
     const name=names[m];
     const photo=m==='ref',uri=m==='drive'?motion(n):path(n,m);
     const tile=document.createElement('div');
     tile.className='tile'+(m==='georel'?' ours':'');
     tile.innerHTML='<span>'+name+'</span><button class="pane" aria-label="Enlarge '+name+'">'+(photo?'<img src="'+ref(n)+'" alt="Reference for '+label+'">':media(uri,name))+'<span class="zoom">'+ico('expand')+'</span></button>';
     tile.querySelector('button').onclick=()=>enlarge(label+' · '+name,photo?ref(n):uri+'.mp4',photo,'single',{
       play:playing,time:(frame+.18)/30
     });
     stage.append(tile);
   });
   videos=Array.from(stage.querySelectorAll('video'));
   ui.status.textContent=onScreen?'Loading synchronized videos…':'';
   resume()
  }

  function stepCase(delta){
   n=ids[(ids.indexOf(n)+delta+ids.length)%ids.length];
   renderCase();
  }
  ui.nextCase.onclick=()=>stepCase(1);
  ui.prevCase.onclick=()=>stepCase(-1);
  controls.button.onclick=()=>{
   playing=!playing;
   if(!playing){stop();pinpoint(frame)}
   resume();
  };

  renderCase();
  observe(stage,inView=>{
   onScreen=inView;
   if(inView&&!ready)ui.status.textContent='Loading synchronized videos…';
   resume();
  });
  return {stop,resume,update};
}

const comparisons=Array.from(document.querySelectorAll('.comparison'),createComparison);
function updateComparisons(){
  comparisons.forEach(panel=>panel.update());
  requestAnimationFrame(updateComparisons);
}
function refresh(){
  heroState();
  comparisons.forEach(panel=>panel.resume());
}
document.addEventListener('visibilitychange',refresh);
updateComparisons();

function popup(kind,title){
  comparisons.forEach(panel=>panel.stop());
  dialog.className=kind;
  $('dialogTitle').textContent=title;
  clear($('inside'));
  dialog.showModal();
  heroState();
  return $('inside');
}
function enlarge(title,src,photo=false,type='single',playback){
  const box=popup(type,title);
  if(photo){box.innerHTML='<img src="'+src+'" alt="'+title+'">';return}
  const v=document.createElement('video');
  v.autoplay=playback.play;v.muted=true;v.playsInline=true;v.loop=true;
  v.setAttribute('aria-label',title);
  v.dataset.src=src;
  const controls=playbackBar('video');
  controls.showPlaying(false);
  const toggle=()=>{if(v.paused)v.play().catch(()=>controls.showPlaying(false));else v.pause()};
  v.onclick=controls.button.onclick=toggle;
  v.addEventListener('play',()=>controls.showPlaying(true));
  v.addEventListener('pause',()=>controls.showPlaying(false));
  v.addEventListener('loadedmetadata',()=>{v.currentTime=playback.time},{once:true});
  v.addEventListener('timeupdate',()=>{
    if(v.duration>0)controls.progress.value=v.currentTime/v.duration;
  });
  if(document.fullscreenEnabled && box.requestFullscreen){
    const expand=document.createElement('button');
    expand.className='round';
    expand.innerHTML=ico('expand');
    const updateLabel=()=>expand.setAttribute('aria-label',document.fullscreenElement===box?'Exit fullscreen':'Enter fullscreen');
    updateLabel();
    box.onfullscreenchange=updateLabel;
    expand.onclick=()=>document.fullscreenElement===box?document.exitFullscreen():box.requestFullscreen();
    controls.bar.append(expand);
  }
  box.append(v,controls.bar);
  loadSeekable(v);
}
$('figure').onclick=()=>enlarge('Pipeline','assets/pipeline.png',true,'scheme');
$('close').onclick=()=>dialog.close();
dialog.onclick=e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}};
dialog.onclose=()=>{$('inside').onfullscreenchange=null;clear($('inside'));refresh()};

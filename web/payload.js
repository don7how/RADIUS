// RADIUS source edition, modified 2026-12-26. SPDX-License-Identifier: AGPL-3.0-only
(() => {
  const el=id=>document.getElementById(id), video=el('loadVideo'), img=el('loadImage'), stage=el('loadStage'), overlay=el('loadOverlay');
  const visitParam=new URLSearchParams(location.search).get('visit');
  const visit=/^[1-9]\d*$/.test(visitParam||'')?Number(visitParam):null;
  let mode='file',kind=null,stream=null,url=null,ready=false,running=false,version=0,controller=null;
  let roi=null,picking=false,drag=null,last=null,lastTime=null,frameProof=null,count=0,linked=false;
  const totals=new Map();
  const base=()=>el('loadBase').value.trim().replace(/\/$/,'');
  const msg=t=>el('loadStatus').textContent=t;
  const fmt=t=>Math.floor(t/60)+':'+(t%60).toFixed(1).padStart(4,'0');
  const media=()=>kind==='image'?img:video;
  function rect() {
    const m=media(),w=m.naturalWidth||m.videoWidth||1,h=m.naturalHeight||m.videoHeight||1;
    const scale=Math.min(stage.clientWidth/w,stage.clientHeight/h);
    return {w:w*scale,h:h*scale,x:(stage.clientWidth-w*scale)/2,y:(stage.clientHeight-h*scale)/2};
  }
  function draw() {
    const w=stage.clientWidth,h=stage.clientHeight,k=devicePixelRatio||1;
    overlay.width=Math.round(w*k);overlay.height=Math.round(h*k);
    const c=overlay.getContext('2d');c.scale(k,k);
    if(!ready)return;
    const r=rect();
    if(frameProof && last && (kind==='camera'||kind==='video'&&running))c.drawImage(frameProof,r.x,r.y,r.w,r.h);
    const box=drag||roi||(last && last.focus!=='全景'?last.box:null);
    if(!box)return;
    const [a,b,x,y]=box;c.strokeStyle=drag||roi?'#bdf78f':last?.code==='unknown'?'#f0bf64':'#79e6c1';c.lineWidth=2;
    c.strokeRect(r.x+a*r.w,r.y+b*r.h,(x-a)*r.w,(y-b)*r.h);
  }
  function buttons() {
    el('inspectLoad').disabled=!ready||picking;
    el('inspectLoad').textContent=running?'停止分析':kind==='video'&&count?'重新分析':'开始分析';
    el('selectBox').disabled=!ready||running;el('clearBox').hidden=!roi;
    el('loadTarget').disabled=running;el('loadInterval').disabled=running;
    el('saveLoad').hidden=!linked;el('saveLoad').disabled=!linked||running||!last?.ticket;
    stage.classList.toggle('picking',picking);
    video.controls=kind==='video'&&!running;
  }
  function clearResult() {
    last=null;lastTime=null;frameProof=null;el('loadLabel').textContent='—';el('loadReason').textContent='等待可见的斗沿和内部物料。';
    el('loadMeta').textContent='按外观目测。';draw();buttons();
  }
  function stop() {
    version++;controller?.abort();controller=null;running=false;picking=false;drag=null;
    if(kind==='video')video.pause();buttons();
  }
  function clearLog() {count=0;totals.clear();el('loadTally').textContent='';el('loadRows').textContent='尚未分析。';el('loadCount').textContent='0 帧';}
  function reset() {
    stop();stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;video.onloadeddata=null;img.onload=null;
    video.removeAttribute('src');video.load();img.removeAttribute('src');
    if(url)URL.revokeObjectURL(url);url=null;kind=null;ready=false;roi=null;
    el('loadFile').value='';el('connectLoad').hidden=false;el('stopLoadCamera').hidden=true;
    el('loadEmpty').classList.remove('hidden');img.classList.add('hidden');video.classList.add('hidden');
    el('roiInfo').textContent='默认自动定位车斗。同框多车时，可在画面中拖一个框指定目标。';
    clearLog();clearResult();msg('等待输入');
  }
  function available(name) {
    ready=true;el('loadEmpty').classList.add('hidden');img.classList.toggle('hidden',kind!=='image');
    video.classList.toggle('hidden',kind==='image');msg(name+' · 可以开始分析');draw();buttons();
  }
  function openFile(file) {
    if((!file || !/^(image|video)\//.test(file.type) || file.size>200*1024*1024)){msg('请选择 200 MB 以内的图片或视频。');return;}
    reset();const v=version;kind=file.type.startsWith('image/')?'image':'video';
    const m=media(),name=file.name;
    const loaded=()=>{if(v===version)available(name);};
    if(kind==='image')img.onload=loaded;else video.onloadeddata=loaded;
    // Blob URLs support arbitrary seeks even on a basic static server without Range responses.
    url=URL.createObjectURL(file);m.src=url;if(kind==='video')video.load();
  }
  const cam=stationCamera(el('loadDevice'),'payload',reset);
  async function connect() {
    reset();const v=version;el('connectLoad').disabled=true;
    try {
      const s=await cam.open();
      if(v!==version || mode!=='camera'){s.getTracks().forEach(t=>t.stop());return;}
      stream=s;kind='camera';video.srcObject=s;await video.play();
      if(v!==version)return;
      cam.list();el('connectLoad').hidden=true;el('stopLoadCamera').hidden=false;available('装载区摄像头');
    } catch(e){if(v===version){reset();msg('无法开启镜头 · '+e.message);}}
    finally{el('connectLoad').disabled=false;}
  }
  function snapshot() {
    const m=media(),w=m.naturalWidth||m.videoWidth,h=m.naturalHeight||m.videoHeight;
    if(!w||!h)throw Error('当前画面未就绪');
    const k=Math.min(1,1280/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.round(w*k);c.height=Math.round(h*k);
    c.getContext('2d').drawImage(m,0,0,c.width,c.height);return c;
  }
  async function seek(t,v) {
    if(Math.abs(video.currentTime-t)<.022 && video.readyState>=2)return;
    await new Promise((resolve,reject)=>{
      const finish=error=>{clearTimeout(timer);video.removeEventListener('seeked',done);error?reject(error):resolve();};
      const done=()=>finish();const timer=setTimeout(()=>finish(Error('读取录像帧超时')),6000);
      video.addEventListener('seeked',done);video.currentTime=t;
    });
    if(v!==version)throw Error('已停止');
    if(Math.abs(video.currentTime-t)>.08 || video.readyState<2)throw Error('视频未能定位到 '+fmt(t)+'，请检查视频编码');
  }
  function showResult(d,time,c) {
    last=d;lastTime=time;frameProof=c;el('loadLabel').textContent=d.label;el('loadReason').textContent=d.reason;
    el('loadMeta').textContent=d.focus+' · '+(time==null?'本帧':fmt(time))+' · '+(d.elapsed_ms/1000).toFixed(1)+' 秒推理';
    draw();buttons();
  }
  async function review(d,time) {
    stop();const v=version;clearResult();
    try {
      await seek(time,v);
      if(v!==version||Math.abs(video.currentTime-time)>.05)return;
      showResult(d,time,null);msg('回看录像 '+fmt(time)+' · '+d.label);
    } catch(e){if(v===version)msg('无法定位这一帧 · '+e.message);}
  }
  function render(d,time,c) {
    showResult(d,time,c);
    if(!count)el('loadRows').replaceChildren();count++;
    const replay=kind==='video' && time!==null;
    const row=document.createElement(replay?'button':'div');row.className='load-row '+d.code;
    if(replay){
      row.type='button';row.title='回看录像 '+fmt(time);row.onclick=()=>review(d,time);
    }
    for(const [tag,text] of [['time',time==null?new Date().toLocaleTimeString('zh-CN'):fmt(time)],['b',d.label],['span',d.reason]]){
      const n=document.createElement(tag);n.textContent=text;row.append(n);
    }
    el('loadRows').prepend(row);if(el('loadRows').children.length>240)el('loadRows').lastElementChild.remove();
    totals.set(d.label,(totals.get(d.label)||0)+1);
    el('loadTally').textContent=Array.from(totals,([label,n])=>label+' '+n+' 帧').join('　·　');
    el('loadCount').textContent=count+' 帧';buttons();
  }
  async function inspect(v,time) {
    const c=snapshot(),blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.93));
    if(v!==version||!blob)return;
    const form=new FormData();form.set('image',blob,'frame.jpg');form.set('target',el('loadTarget').value);
    if(roi)form.set('roi',JSON.stringify(roi));
    if(visit && linked)form.set('visit_id',String(visit));if(time!==null)form.set('offset',String(time));
    controller=new AbortController();
    const endpoint=kind==='camera'?'/payload/camera/frame':'/payload/media';
    const res=await fetch(base()+endpoint,{method:'POST',body:form,signal:controller.signal});
    const data=await res.json();if(v!==version)return;
    if(!res.ok)throw Error(typeof data.detail==='string'?data.detail:'服务返回 '+res.status);
    render(data,time,c);
  }
  async function start() {
    if(running){
      if(kind==='video'&&last&&lastTime!==null)await review(last,lastTime);
      else{stop();msg('分析已停止');}
      return;
    }
    if(!ready)return;
    const v=++version;running=true;clearLog();clearResult();buttons();
    try {
      if(kind==='video'){
        video.pause();const duration=video.duration,step=Number(el('loadInterval').value);
        if(!Number.isFinite(duration)||duration<=0)throw Error('录像时长不可读');
        for(let t=0;t<duration && v===version;t+=step){
          msg('正在检查 '+fmt(t)+' / '+fmt(duration)+' · 首次使用需载入模型');
          await seek(t,v);if(v!==version)return;await inspect(v,video.currentTime);
        }
      } else {
        do {
          msg('正在检查当前帧 · 首次使用需载入模型');await inspect(v,null);
          if(kind==='camera' && v===version)await new Promise(resolve=>setTimeout(resolve,700));
        }while(kind==='camera' && v===version);
      }
      if(v===version)msg('分析完成 · '+count+' 帧');
    }catch(e){if(v===version){clearResult();msg('未取得本帧结果 · '+e.message);}}
    finally{if(v===version){running=false;controller=null;draw();buttons();}}
  }
  function point(e) {
    const bounds=overlay.getBoundingClientRect(),r=rect();
    return [(e.clientX-bounds.left-r.x)/r.w,(e.clientY-bounds.top-r.y)/r.h];
  }
  let origin=null;
  el('selectBox').onclick=()=>{if(kind==='video')video.pause();picking=!picking;drag=null;origin=null;el('roiInfo').textContent=picking?'请在图像内拖框，包含完整斗沿和物料。':'默认自动定位。';buttons();draw();};
  overlay.onpointerdown=e=>{
    if(!picking)return;const p=point(e);if(p.some(x=>x<0||x>1))return;
    origin=p;drag=[...p,...p];overlay.setPointerCapture(e.pointerId);draw();
  };
  overlay.onpointermove=e=>{
    if(!origin)return;const p=point(e).map(n=>Math.max(0,Math.min(1,n)));
    drag=[Math.min(p[0],origin[0]),Math.min(p[1],origin[1]),Math.max(p[0],origin[0]),Math.max(p[1],origin[1])];draw();
  };
  overlay.onpointerup=()=>{
    if(!origin)return;origin=null;
    if(drag && (drag[2]-drag[0])>.015 && (drag[3]-drag[1])>.015){
      roi=drag;picking=false;clearResult();clearLog();el('roiInfo').textContent='当前使用固定画面选区。目标移动后可恢复自动定位。';
    }drag=null;draw();buttons();
  };
  overlay.onpointercancel=()=>{origin=null;drag=null;draw();};
  el('clearBox').onclick=()=>{roi=null;drag=null;picking=false;clearLog();clearResult();el('roiInfo').textContent='已恢复自动定位。';};
  async function checkVisit(){
    linked=false;if(!visit){buttons();return;}
    try {
      const r=await fetch(base()+'/fleet/visits/'+visit);if(!r.ok)throw Error();
      const v=await r.json();linked=['arrived','working','finished'].includes(v.phase);
      el('loadGateLink').href='fleet.html?visit='+visit+'#fleet';
      el('loadVisit').textContent=v.plate+' · '+v.vehicle_kind+' · '+(v.bay||'未分配作业位')+(linked?'。可登记本地文件或摄像头的实测帧。':'。该车次当前不在场。');
    }catch{el('loadVisit').textContent='无法读取关联车次。';}buttons();
  }
  el('saveLoad').onclick=async()=>{
    if(!last?.ticket||!linked||running)return;
    const ticket=last.ticket;el('saveLoad').disabled=true;
    try{
      const res=await fetch(base()+'/payload/visits/'+visit+'/confirm',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket})});
      const d=await res.json();if(!res.ok)throw Error(d.detail||'登记失败');
      if(last?.ticket===ticket)last.ticket=null;msg('这帧结果已登记至门岗车次');
    }catch(e){msg(e.message);}buttons();
  };
  document.querySelectorAll('[data-src]').forEach(b=>b.onclick=()=>{
    if(mode===b.dataset.src)return;reset();mode=b.dataset.src;
    document.querySelectorAll('[data-src]').forEach(x=>x.classList.toggle('active',x===b));
    el('loadFiles').hidden=mode!=='file';el('loadCamera').hidden=mode!=='camera';
  });
  el('browseLoad').onclick=()=>el('loadFile').click();el('loadFile').onchange=e=>openFile(e.target.files[0]);
  el('connectLoad').onclick=connect;el('stopLoadCamera').onclick=reset;el('inspectLoad').onclick=start;
  el('loadTarget').onchange=()=>{stop();roi=null;clearLog();clearResult();};
  el('loadBase').onchange=()=>{reset();checkVisit();};
  video.addEventListener('seeking',()=>{if(!running&&ready)clearResult();});
  video.addEventListener('play',()=>{if(kind==='video'&&!running&&ready)clearResult();});
  for(const m of [video,img])m.addEventListener('error',()=>{if(kind){stop();ready=false;clearResult();msg('浏览器无法读取该媒体文件。');}});
  window.addEventListener('resize',draw);window.addEventListener('pagehide',reset);checkVisit();
})();

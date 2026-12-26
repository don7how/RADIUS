const gateEl = id => document.getElementById(id);
const gateVideo = gateEl('gateVideo'), gateImage = gateEl('gateImage');
let gateSource = 'upload', gateFile = null, gateURL = '', gateStream = null;
let gateRevision = 0, gateTimer = null, gateRequest = null, gateCount = 0, openingGate = false;

function showToast(message) {
  gateEl('toast').textContent = message;
  gateEl('toast').classList.remove('hidden');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(()=>gateEl('toast').classList.add('hidden'),3000);
}
function drawGateOverlay() {
  const canvas=gateEl('gateCanvas'), stage=gateEl('gateStage');
  const w=stage.clientWidth, h=stage.clientHeight;
  canvas.width=w*devicePixelRatio; canvas.height=h*devicePixelRatio;
  canvas.style.width=w+'px'; canvas.style.height=h+'px';
  const ctx=canvas.getContext('2d');
  const iw=gateImage.classList.contains('hidden') ? gateVideo.videoWidth : gateImage.naturalWidth;
  const ih=gateImage.classList.contains('hidden') ? gateVideo.videoHeight : gateImage.naturalHeight;
  if (!iw || !ih) return;
  const scale=Math.min(w/iw,h/ih);
  ctx.scale(devicePixelRatio,devicePixelRatio);
  FleetConsole.overlay(ctx,{scale,width:iw*scale,height:ih*scale,left:(w-iw*scale)/2,top:(h-ih*scale)/2});
}
function gatePreview(kind) {
  gateImage.classList.toggle('hidden',kind!=='image');
  gateVideo.classList.toggle('hidden',kind!=='video');
  gateEl('gateEmpty').classList.toggle('hidden',Boolean(kind));
  drawGateOverlay();
}
function stopGateFrames() {
  gateRevision++;
  clearInterval(gateTimer); gateTimer=null;
  gateRequest?.abort(); gateRequest=null;
  gateVideo.pause();
  gateEl('gateAnalyze').textContent='开始读牌';
}
function clearGate() {
  stopGateFrames();
  gateStream?.getTracks().forEach(t=>t.stop()); gateStream=null;
  gateVideo.srcObject=null; gateVideo.removeAttribute('src'); gateVideo.load();
  gateImage.removeAttribute('src');
  if(gateURL) URL.revokeObjectURL(gateURL);
  gateURL=''; gateFile=null; gateCount=0;
  gateEl('gateFile').value=''; gateEl('gateChip').classList.add('hidden');
  gateEl('gateAnalyze').disabled=true; gateEl('gateAuto').checked=false;
  gateEl('gateStart').hidden=false; gateEl('gateStop').hidden=true;
  gateEl('gateLast').textContent=''; gateEl('gateFrame').textContent='等待输入';
  FleetConsole.resetReader(); gatePreview(null);
}
function gateUpload(file) {
  if(!file) return;
  if(!/^(image|video)\//.test(file.type)) return showToast('请选择门岗图片或视频。');
  clearGate(); gateFile=file; gateURL=URL.createObjectURL(file);
  const rev=gateRevision;
  gateEl('gateName').textContent=file.name; gateEl('gateChip').classList.remove('hidden');
  const image=file.type.startsWith('image/');
  const ready=()=>{
    if(rev!==gateRevision) return;
    gatePreview(image?'image':'video'); gateEl('gateAnalyze').disabled=false;
    gateEl('gateFrame').textContent='就绪 · '+(image?'图片':'视频');
  };
  if(image) {gateImage.onload=ready;gateImage.src=gateURL;}
  else {gateVideo.onloadeddata=ready;gateVideo.controls=true;gateVideo.src=gateURL;gateVideo.load();}
}
async function gateFrame() {
  if(gateRequest || (!gateFile && !gateStream)) return;
  const live=Boolean(gateStream), image=gateFile?.type.startsWith('image/');
  if(!image && (gateVideo.readyState<2 || gateVideo.paused)) return;
  const rev=gateRevision, controller=new AbortController(); gateRequest=controller;
  const form=new FormData(), token=FleetConsole.prepare(form,live?'camera':'media');
  try {
    let blob=gateFile;
    if(!image) {
      const frame=document.createElement('canvas');
      frame.width=gateVideo.videoWidth; frame.height=gateVideo.videoHeight;
      frame.getContext('2d').drawImage(gateVideo,0,0);
      blob=await new Promise(resolve=>frame.toBlob(resolve,'image/jpeg',.85));
    }
    if(rev!==gateRevision || !blob) return;
    form.set('image',blob,'frame.jpg');
    const base=gateEl('gateBase').value.trim().replace(/\/$/,'');
    if(!base) throw Error('请填写门岗服务地址');
    const auth=gateEl('gateToken').value;
    const res=await fetch(base+'/fleet/plates/'+(live?'camera/frame':'media'),{
      method:'POST',body:form,headers:auth?{Authorization:'Bearer '+auth}:{},signal:controller.signal
    });
    if(!res.ok) throw Error('HTTP '+res.status);
    const payload=await res.json();
    if(rev!==gateRevision) return;
    FleetConsole.receive(payload,token); drawGateOverlay();
    gateEl('gateFrame').textContent=(live?'入口摄像头':image?'图片':'录像')+' · 已识别 '+(++gateCount)+' 帧';
  } catch(e) {
    if(rev===gateRevision) {
      FleetConsole.receive(null,token); drawGateOverlay();
      gateEl('gateFrame').textContent='读牌失败 · '+e.message;
    }
  } finally {if(gateRequest===controller) gateRequest=null;}
}
function gateLoop() {clearInterval(gateTimer); gateTimer=setInterval(gateFrame,500); gateFrame();}
async function gateAnalyse() {
  if(!gateFile) return;
  if(gateFile.type.startsWith('image/')) {
    const rev=gateRevision;
    gateEl('gateAnalyze').disabled=true;
    try {await gateFrame();} finally {if(rev===gateRevision) gateEl('gateAnalyze').disabled=false;}
  } else if(gateTimer) {
    stopGateFrames();
  } else {
    const rev=gateRevision;
    try {await gateVideo.play();} catch(e) {showToast('无法播放门岗视频：'+e.message);return;}
    if(rev!==gateRevision) return;
    gateEl('gateAnalyze').textContent='停止读牌';gateLoop();
  }
}
const gateDevice=stationCamera(gateEl('gateDevice'),'gate',clearGate);
async function openGateCamera() {
  if(openingGate || gateStream) return;
  const rev=gateRevision; openingGate=true; gateEl('gateStart').disabled=true;
  try {
    const stream=await gateDevice.open();
    if(rev!==gateRevision || gateSource!=='camera') {stream.getTracks().forEach(t=>t.stop());return;}
    gateStream=stream; gateVideo.onloadeddata=null; gateVideo.controls=false;gateVideo.srcObject=stream;
    await gateVideo.play();
    if(rev!==gateRevision) return;
    gateDevice.list();gatePreview('video');gateEl('gateStart').hidden=true;gateEl('gateStop').hidden=false;gateLoop();
  } catch(e) {if(rev===gateRevision){clearGate();showToast('无法开启入口摄像头：'+e.message);}}
  finally {openingGate=false;gateEl('gateStart').disabled=false;}
}
document.querySelectorAll('[data-gate-source]').forEach(tab=>tab.addEventListener('click',()=>{
  const source=tab.dataset.gateSource;
  if(source===gateSource) return;
  clearGate();gateSource=source;
  document.querySelectorAll('[data-gate-source]').forEach(t=>{
    t.classList.toggle('active',t===tab); t.setAttribute('aria-pressed',String(t===tab));
  });
  gateEl('gateUpload').classList.toggle('hidden',source!=='upload');
  gateEl('gateCamera').classList.toggle('hidden',source!=='camera');
  gateEl('gateAnalyze').hidden=source!=='upload';
}));
gateEl('gateBrowse').onclick=()=>gateEl('gateFile').click();
gateEl('gateFile').onchange=e=>gateUpload(e.target.files[0]);
const drop=gateEl('gateDrop');
drop.ondragover=e=>{e.preventDefault();drop.classList.add('dragover');};
drop.ondragleave=()=>drop.classList.remove('dragover');
drop.ondrop=e=>{e.preventDefault();drop.classList.remove('dragover');gateUpload(e.dataTransfer.files[0]);};
gateEl('gateClear').onclick=clearGate; gateEl('gateAnalyze').onclick=gateAnalyse;
gateEl('gateStart').onclick=openGateCamera;gateEl('gateStop').onclick=clearGate;
gateEl('gateBase').addEventListener('change',clearGate);
gateVideo.addEventListener('ended',()=>{if(!gateStream)stopGateFrames();});
gateVideo.addEventListener('seeking',()=>{if(gateFile){gateRevision++;gateRequest?.abort();gateRequest=null;FleetConsole.resetReader();drawGateOverlay();}});
gateVideo.addEventListener('error',()=>{if(gateFile)showToast('浏览器无法读取这个门岗视频。');});
gateImage.addEventListener('error',()=>{if(gateFile)showToast('无法读取这张门岗图片。');});
window.addEventListener('resize',drawGateOverlay);
window.addEventListener('pagehide',clearGate);

// RADIUS source edition, modified 2026-12-26. SPDX-License-Identifier: AGPL-3.0-only
const CIS_CLASSES = ['PC', 'PC-truck', 'dozer', 'dump-truck', 'excavator', 'mixer', 'people-helmet', 'people-no-helmet', 'roller', 'wheel-loader'];
const INFERENCE_INTERVAL_MS = 500;
const CLASS_LABELS = { PC: '预制构件', 'PC-truck': '预制构件运输车', dozer: '推土机', 'dump-truck': '自卸卡车', excavator: '挖掘机', mixer: '混凝土搅拌车', 'people-helmet': '佩戴安全帽人员', 'people-no-helmet': '未佩戴安全帽人员', roller: '压路机', 'wheel-loader': '装载机' };
const PEOPLE = new Set([6, 7]);
let plane = null;
let draft = null;
let mediaRevision = 0;
let pose = null, poseRequest = null, poseAttempted = false, poseMessage = '';
let cameraHeightKey = null, previousScene = null, retryPoseAt = Infinity;

const state = { file: null, source: 'upload', stream: null, timer: null, videoRunning: false, inferenceBusy: false, detections: [], lastResult: null, frame: 0, objectUrl: null, sourceSize: { width: 1280, height: 720 } };
const $ = (id) => document.getElementById(id);
const els = { fileInput: $('fileInput'), dropzone: $('dropzone'), browseButton: $('browseButton'), fileChip: $('fileChip'), fileName: $('fileName'), fileMeta: $('fileMeta'), clearFile: $('clearFile'), image: $('imagePreview'), video: $('videoPreview'), stageEmpty: $('stageEmpty'), canvas: $('overlayCanvas'), stage: $('stage'), analyze: $('analyzeButton'), uploadSource: $('uploadSource'), cameraSource: $('cameraSource'), startCamera: $('startCamera'), stopCamera: $('stopCamera'), liveLabel: $('liveLabel'), scanLine: $('scanLine'), stageMeta: $('stageMeta'), frameLabel: $('frameLabel'), latencyLabel: $('latencyLabel'), realInference: $('realInference'), apiBase: $('apiBase'), apiStatus: $('apiStatus'), modelId: $('modelId'), confidence: $('confidence'), confidenceValue: $('confidenceValue'), advancedToggle: $('advancedToggle'), advancedOptions: $('advancedOptions'), modeBadge: $('modeBadge'), detectionList: $('detectionList'), riskScore: $('riskScore'), scoreRing: $('scoreRing'), summaryStatus: $('summaryStatus'), summaryTitle: $('summaryTitle'), summaryText: $('summaryText'), timestamp: $('timestamp'), objectCounts: $('objectCounts'), exportButton: $('exportButton'), radiusRange: $('radiusRange'), radiusValue: $('radiusValue'), toast: $('toast') };

function showToast(message) { els.toast.textContent = message; els.toast.classList.remove('hidden'); els.toast.classList.add('show'); clearTimeout(showToast.timer); showToast.timer = setTimeout(() => els.toast.classList.add('hidden'), 3000); }
function formatBytes(bytes) { if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`; return `${(bytes / 1024 / 1024).toFixed(1)} MB`; }
function setSource(source) { const changed = state.source !== source; state.source = source; document.querySelectorAll('.source-tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.source === source)); els.uploadSource.classList.toggle('hidden', source !== 'upload'); els.cameraSource.classList.toggle('hidden', source !== 'camera'); if (changed) { stopCamera(); clearMedia(); $('cameraHeight').value=''; } }
function setMediaVisible(kind) { $('pickGround').disabled = false; $('autoGround').disabled = !els.realInference.checked; els.stageEmpty.classList.add('hidden'); els.image.classList.toggle('hidden', kind !== 'image'); els.video.classList.toggle('hidden', kind !== 'video'); els.stageMeta.classList.remove('hidden'); }
function clearMedia() { stopVideoAnalysis(); invalidateGroundSource(); els.video.onloadeddata=null; els.video.onended=null; els.image.onload=null; els.image.removeAttribute('src'); els.video.removeAttribute('src'); els.video.load(); state.file = null; state.detections = []; if (state.objectUrl) URL.revokeObjectURL(state.objectUrl); state.objectUrl = null; els.fileInput.value = ''; els.fileChip.classList.add('hidden'); els.image.classList.add('hidden'); els.video.classList.add('hidden'); els.stageMeta.classList.add('hidden'); els.stageEmpty.classList.remove('hidden'); els.analyze.disabled = true; clearOverlay(); resetSummary(); }
function acceptFile(file) {
  if(!file) return;
  if(!/^(image|video)\//.test(file.type) || file.size>200*1024*1024) {showToast('请选择 200 MB 以内的图片或视频。');return;}
  clearMedia(); state.file=file; state.objectUrl=URL.createObjectURL(file);
  const isImage=file.type.startsWith('image/'), url=state.objectUrl;
  els.fileName.textContent=file.name; els.fileMeta.textContent=(isImage?'图片':'视频')+' · '+formatBytes(file.size);
  els.fileChip.classList.remove('hidden');
  const ready=()=>{
    if(state.objectUrl!==url) return;
    state.sourceSize=isImage?{width:els.image.naturalWidth,height:els.image.naturalHeight}:{width:els.video.videoWidth,height:els.video.videoHeight};
    setMediaVisible(isImage?'image':'video'); els.analyze.disabled=false; renderOverlay();
  };
  if(isImage) {els.image.onload=ready; els.image.src=url;}
  else {els.video.onloadeddata=ready;els.video.onended=stopVideoAnalysis;els.video.src=url;els.video.controls=true;els.video.load();}
}
function clearOverlay() { const ctx = els.canvas.getContext('2d'); ctx.clearRect(0, 0, els.canvas.width, els.canvas.height); }
function getSourceRect() { const sw = state.sourceSize.width || 1280; const sh = state.sourceSize.height || 720; const cw = els.stage.clientWidth; const ch = els.stage.clientHeight; const scale = Math.min(cw / sw, ch / sh); return { left: (cw - sw * scale) / 2, top: (ch - sh * scale) / 2, width: sw * scale, height: sh * scale, scale }; }
function resizeCanvas() { els.canvas.width = els.stage.clientWidth * devicePixelRatio; els.canvas.height = els.stage.clientHeight * devicePixelRatio; els.canvas.style.width = `${els.stage.clientWidth}px`; els.canvas.style.height = `${els.stage.clientHeight}px`; }
function drawLabel(ctx, x, y, label, color, confidence, alert) { const text = `${label}  ${Math.round(confidence * 100)}%`; ctx.font = '600 11px Manrope, sans-serif'; const w = ctx.measureText(text).width + 14; ctx.fillStyle = alert ? '#f26e5e' : color; ctx.beginPath(); ctx.roundRect(x, Math.max(8, y - 24), w, 21, 5); ctx.fill(); ctx.fillStyle = '#16201d'; ctx.fillText(text, x + 7, Math.max(8, y - 10)); }
function currentDistances() {
  return GroundRadius.evaluate(state.detections, state.sourceSize, plane, Number(els.radiusRange.value));
}

function renderOverlay() {
  resizeCanvas();
  const ctx = els.canvas.getContext('2d');
  const rect = getSourceRect();
  const screen = ([x,y]) => [rect.left+x*rect.width, rect.top+y*rect.height];
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.left, rect.top, rect.width, rect.height);
  ctx.clip();
  function path(points, closed) {
    ctx.beginPath();
    points.forEach((p,i) => i ? ctx.lineTo(...screen(p)) : ctx.moveTo(...screen(p)));
    if (closed) ctx.closePath();
  }
  const frame = currentDistances();
  if (plane) {
    for (const m of frame.equipment) {
      if (!m.ground) continue;
      path(GroundRadius.zone(plane, m.ground, Number(els.radiusRange.value)), true);
      ctx.fillStyle = m.inside ? 'rgba(255,78,65,.24)' : 'rgba(255,183,60,.14)';
      ctx.strokeStyle = m.inside ? '#ff695c' : '#ffc75f';
      ctx.lineWidth = 2;
      ctx.fill(); ctx.stroke();
    }
  }
  const tracked = new Map([...frame.people, ...frame.equipment].map(item => [item.index,item]));
  state.detections.forEach((det,i) => {
    const entry = tracked.get(i);
    const alert = entry?.inside || det.classId === 7;
    const color = alert ? '#f26e5e' : PEOPLE.has(det.classId) ? '#f5b74f' : '#8cc9ef';
    const x = rect.left + det.x1*rect.scale, y = rect.top + det.y1*rect.scale;
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.strokeRect(x,y,(det.x2-det.x1)*rect.scale,(det.y2-det.y1)*rect.scale);
    if (entry) {
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(...screen(entry.anchor), 3, 0, 2*Math.PI); ctx.fill();
    }
    const distance = entry?.nearest;
    const label = (CLASS_LABELS[det.name] || det.name) + (distance != null ? ' · '+ distance.toFixed(1)+' m' : '');
    drawLabel(ctx, x, y, label, color, det.confidence, alert);
  });
  const points = draft?.points || plane?.points || [];
  if (points.length) {
    ctx.setLineDash([5,4]);
    ctx.strokeStyle = '#b9ef6d';
    path(points, points.length === 4); ctx.stroke(); ctx.setLineDash([]);
    points.forEach((p,i) => {
      const [x,y] = screen(p);
      ctx.fillStyle = '#b9ef6d';
      ctx.beginPath(); ctx.arc(x,y,5,0,2*Math.PI); ctx.fill();
      ctx.font = 'bold 15px sans-serif';
      ctx.strokeStyle = '#17201a'; ctx.lineWidth = 3;
      ctx.strokeText('ABCD'[i],x+7,y-4); ctx.fillText('ABCD'[i],x+7,y-4);
    });
  }
  ctx.restore();
}
function mockDetections() { const sw = state.sourceSize.width || 1280; const sh = state.sourceSize.height || 720; const base = [{ name: 'dump-truck', classId: 3, x1: sw * .47, y1: sh * .32, x2: sw * .88, y2: sh * .84, confidence: .94, alert: false }, { name: 'excavator', classId: 4, x1: sw * .06, y1: sh * .30, x2: sw * .38, y2: sh * .82, confidence: .91, alert: false }, { name: 'people-helmet', classId: 6, x1: sw * .20, y1: sh * .58, x2: sw * .25, y2: sh * .82, confidence: .88, alert: false }]; if (state.frame % 3 === 0 || state.source === 'upload') base.push({ name: 'people-no-helmet', classId: 7, x1: sw * .61, y1: sh * .59, x2: sw * .67, y2: sh * .83, confidence: .82, alert: true }); return base; }
function detectionsFromResult(real) { return real !== null ? real : (els.realInference.checked ? [] : mockDetections()); }
function normaliseDetections(raw) { const rows = Array.isArray(raw) ? raw : raw?.overlay_objects || raw?.detections || raw?.objects || []; return rows.map((row) => { if (!Array.isArray(row) && row.bbox) { const bbox = row.bbox; const width = state.sourceSize.width || 1280; const height = state.sourceSize.height || 720; const code = row.code || row.label || ''; const classId = CIS_CLASSES.findIndex(name => name.toLowerCase().replaceAll('-', '_') === String(code).toLowerCase().replaceAll('-', '_') || name === row.display_name); const x = Number(bbox.x || 0) * width; const y = Number(bbox.y || 0) * height; const w = Number(bbox.w || 0) * width; const h = Number(bbox.h || 0) * height; return { x1: x, y1: y, x2: x + w, y2: y + h, confidence: Number(row.confidence || 0), classId, name: CIS_CLASSES[classId] || code || 'unknown', alert: Boolean(row.is_flagged) || classId === 7 }; } const classId = Number(row[5] ?? row.class_id ?? row.classId); return { x1: Number(row[0] ?? row.x1), y1: Number(row[1] ?? row.y1), x2: Number(row[2] ?? row.x2), y2: Number(row[3] ?? row.y2), confidence: Number(row[4] ?? row.confidence ?? 0), classId, name: CIS_CLASSES[classId] || `class-${classId}`, alert: classId === 7 }; }).filter((item) => CIS_CLASSES[item.classId] && [item.x1,item.y1,item.x2,item.y2].every(Number.isFinite) && item.x2 > item.x1 && item.y2 > item.y1 && item.confidence >= Number(els.confidence.value)); }
async function callInference(blob, revision) {
  if (!blob || revision !== mediaRevision || !els.realInference.checked) return null;
  const base = els.apiBase.value.trim().replace(/\/$/, '');
  if (!base) return null;
  const continuous = state.stream || state.file?.type.startsWith('video/');
  if (!draft && !poseRequest && plane?.method!=='manual' &&
      (!poseAttempted || (continuous && !pose && performance.now()>=retryPoseAt))) requestPerspective(blob);
  const form = new FormData();
  form.set('model',els.modelId.value.trim() || 'yolo26n');
  form.set('image',blob,'frame.jpg');
  const live = state.source==='camera' && Boolean(state.stream);
  try {
    const headers = $('apiToken').value ? {Authorization:'Bearer '+$('apiToken').value} : {};
    const response = await fetch(base+'/safety/'+(live?'camera/frame':'media'), {method:'POST',body:form,headers});
    if (!response.ok) throw new Error('HTTP '+response.status);
    const payload = await response.json();
    if (revision !== mediaRevision) return null;
    els.apiStatus.classList.add('active');
    return normaliseDetections(payload);
  } catch (error) {
    if (revision === mediaRevision) {
      els.apiStatus.classList.remove('active');
      showToast('作业区识别失败（'+error.message+'）');
    }
    return null;
  }
}
function mediaBlob() { return new Promise((resolve) => { if (state.file?.type.startsWith('image/')) return resolve(state.file); if (state.file?.type.startsWith('video/')) return resolve(snapshotVideo()); els.canvas.toBlob(resolve, 'image/jpeg', .86); }); }
// Compare a sparse background sample to catch hard cuts in uploaded footage.
function inspectScene(canvas) {
  if (!state.stream && !state.file?.type.startsWith('video/')) return;
  const small=document.createElement('canvas'); small.width=24; small.height=12;
  const ctx=small.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(canvas,0,0,canvas.width,canvas.height*.65,0,0,24,12);
  const pixels=ctx.getImageData(0,0,24,12).data;
  const values=new Uint8Array(24*12);
  for (let i=0;i<values.length;i++) values[i]=(pixels[4*i]+2*pixels[4*i+1]+pixels[4*i+2])/4;
  if (previousScene) {
    let changed=0;
    values.forEach((v,i)=>{if(Math.abs(v-previousScene[i])>55) changed++;});
    if (changed>values.length*.65) {
      resetProjection('画面明显变化，正在重新估算透视。');
      if(!state.stream) $('cameraHeight').value='';
      updateCalibrationControls();
    }
  }
  previousScene=values;
}
function snapshotVideo() {
  const w=els.video.videoWidth, h=els.video.videoHeight;
  if (!w || !h) return Promise.resolve(null);
  if(w!==state.sourceSize.width || h!==state.sourceSize.height) {
    resetProjection('画面尺寸已改变，正在重新估算。');
    state.sourceSize={width:w,height:h};
  }
  const canvas=document.createElement('canvas'); canvas.width=w; canvas.height=h;
  canvas.getContext('2d').drawImage(els.video,0,0,w,h);
  inspectScene(canvas);
  return new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.85));
}
async function runVideoFrameInference() { if (state.inferenceBusy || els.video.readyState < 2) return; state.inferenceBusy = true; const revision = mediaRevision; const started = performance.now(); try { const real = await callInference(await snapshotVideo(), revision); if (revision !== mediaRevision) return; state.detections = detectionsFromResult(real); state.frame += 1; els.frameLabel.textContent = `FRAME ${String(state.frame).padStart(4, '0')}`; els.latencyLabel.textContent = `${Math.round(performance.now() - started)} ms`; renderOverlay(); updateSummary(); } finally { state.inferenceBusy = false; } }
async function startVideoAnalysis() {
  if (state.videoRunning) return;
  const revision = mediaRevision;
  try { await els.video.play(); }
  catch (error) { showToast('视频无法播放：'+error.message); return; }
  if (revision !== mediaRevision) return;
  state.videoRunning = true;
  state.frame = 0;
  els.liveLabel.classList.remove('hidden');
  els.scanLine.classList.remove('hidden');
  els.analyze.innerHTML = '<span>■</span> 停止识别';
  els.modeBadge.textContent = els.realInference.checked ? '真实 API' : '演示模式';
  state.timer = setInterval(() => {
    if (els.video.ended) stopVideoAnalysis();
    else if (!els.video.paused) runVideoFrameInference();
  }, INFERENCE_INTERVAL_MS);
  await runVideoFrameInference();
}
function stopVideoAnalysis() { if (state.timer && state.videoRunning) clearInterval(state.timer); if (state.videoRunning) { mediaRevision++; if (draft) draft.resume = false; els.video.pause(); } state.timer = state.videoRunning ? null : state.timer; state.videoRunning = false; els.liveLabel.classList.add('hidden'); els.scanLine.classList.add('hidden'); els.analyze.innerHTML = '<span>✦</span> 开始识别'; els.analyze.disabled = !state.file; }
async function analyse() { if (!state.file) return; if (state.file.type.startsWith('video/')) { if (state.videoRunning) stopVideoAnalysis(); else await startVideoAnalysis(); return; } els.analyze.disabled = true; els.scanLine.classList.remove('hidden'); els.modeBadge.textContent = els.realInference.checked ? '真实 API' : '演示模式'; const revision = mediaRevision; const started = performance.now(); const real = await callInference(await mediaBlob(), revision); if (revision !== mediaRevision) return; state.detections = detectionsFromResult(real); state.frame += 1; els.frameLabel.textContent = `FRAME ${String(state.frame).padStart(4, '0')}`; els.latencyLabel.textContent = `${Math.round(performance.now() - started)} ms`; renderOverlay(); updateSummary(); els.scanLine.classList.add('hidden'); els.analyze.disabled = false; }
async function detectLiveFrame() { if (!state.stream || draft || els.video.paused) return; await runVideoFrameInference(); }
async function startCamera() {
  const revision = mediaRevision;
  els.startCamera.disabled = true;
  try {
    const stream = await safetyDevice.open();
    if (revision !== mediaRevision || state.source !== 'camera') {stream.getTracks().forEach(t=>t.stop()); return;}
    state.stream = stream;
    safetyDevice.list();
    const deviceId = stream.getVideoTracks()[0]?.getSettings().deviceId;
    cameraHeightKey = deviceId ? 'radius.safety.height.'+deviceId : null;
    try {
      const saved = cameraHeightKey && localStorage.getItem(cameraHeightKey);
      if (!$('cameraHeight').value && saved) $('cameraHeight').value=saved;
      if (cameraHeightKey && measuredHeight()) localStorage.setItem(cameraHeightKey,String(measuredHeight()));
    } catch {}
    els.video.srcObject = stream; els.video.controls = false;
    await els.video.play();
    if (revision !== mediaRevision || state.stream !== stream) return;
    state.sourceSize = {width:els.video.videoWidth, height:els.video.videoHeight};
    setMediaVisible('video'); els.liveLabel.classList.remove('hidden'); els.scanLine.classList.remove('hidden');
    els.startCamera.classList.add('hidden'); els.stopCamera.classList.remove('hidden');
    els.modeBadge.textContent = els.realInference.checked ? '真实 API' : '演示模式';
    state.frame = 0; detectLiveFrame(); state.timer = setInterval(detectLiveFrame, INFERENCE_INTERVAL_MS);
    showToast('摄像头已接入，正在持续识别');
  } catch (error) {
    if (revision === mediaRevision) { stopCamera(); showToast('无法打开摄像头：'+error.message); }
  } finally {els.startCamera.disabled = false;}
}
function stopCamera() { if (state.timer) clearInterval(state.timer); state.timer = null; if (state.stream) { state.stream.getTracks().forEach(track => track.stop()); invalidateGroundSource(); resetSummary(); } state.stream = null; els.video.srcObject = null; els.liveLabel.classList.add('hidden'); els.scanLine.classList.add('hidden'); els.startCamera.classList.remove('hidden'); els.stopCamera.classList.add('hidden'); }
function updateSummary() {
  const {people, equipment, pairs, incomplete} = currentDistances();
  const intruders = people.filter(person => person.inside).length;
  const noHelmet = state.detections.filter(det => det.classId === 7).length;
  const assessed = pairs.length > 0;
  const alerts = people.filter(person => person.inside || state.detections[person.index].classId === 7).length;
  const count = assessed ? String(intruders) + (incomplete ? '+' : '') : '—';
  $('metricEquipment').textContent = equipment.length;
  $('metricInside').textContent = els.riskScore.textContent = count;
  els.scoreRing.style.background = intruders ? '#f26e5e' : '#e9eee9';
  const message = intruders ? intruders+' 人进入设备禁入区' :
    !state.detections.length ? '当前画面未检测到目标' : !plane ? '地面距离待评估' :
    incomplete ? '部分接地点超出测量范围' : !assessed ? '当前无人车配对' : (plane.method==='auto' ? '已测人员估计在半径外' : '已测人员均在半径外');
  els.summaryTitle.textContent = message;
  els.summaryStatus.textContent = alerts ? '有告警' : assessed && !incomplete ? '已测距' : '待评估';
  els.summaryStatus.className = 'status-tag '+(alerts ? 'risk-copy alert' : 'neutral');
  const notes = [];
  if (assessed) notes.push('最近人车地面距离约 '+Math.min(...pairs.map(pair=>pair.distance)).toFixed(1)+' m，当前阈值 '+els.radiusRange.value+' m。');
  if (incomplete && plane) notes.push('画面边缘截断、超出标定范围或接近地平线的接地点无法测距。');
  if (!plane) notes.push($('calStatus').textContent+'。');
  if (plane?.method==='auto') notes.push('自动透视估算，适用于同一水平地面。');
  if (noHelmet) notes.push(noHelmet+' 人未戴安全帽。');
  els.summaryText.textContent = notes.join(' ');
  els.timestamp.textContent = new Date().toLocaleTimeString('zh-CN', {hour12:false});
  const entries = [people.length, equipment.length, alerts, els.latencyLabel.textContent];
  els.objectCounts.innerHTML = entries.map((v,i)=>'<div><b>'+v+'</b><small>'+['人员','设备','告警人数','耗时'][i]+'</small></div>').join('');
  const tracked = new Map([...people,...equipment].map(item=>[item.index,item]));
  els.detectionList.innerHTML = state.detections.map((det,i) => {
    const entry = tracked.get(i);
    const status = [entry?.inside ? '半径内' : '',det.classId===7 ? '未戴安全帽' : ''].filter(Boolean).join(' · ') || (plane && entry && !entry.ground ? '接地点不可测' : '已识别');
    return '<div class="detection-row"><span class="indicator '+(PEOPLE.has(det.classId)?'person':'machine')+'"></span><div><b>#'+(i+1)+' '+CLASS_LABELS[det.name]+'</b><small>'+det.name+([1,2,3,4,5,8,9].includes(det.classId)?' · <a href="fleet.html?cis='+encodeURIComponent(det.name)+'#assets" title="按识别类型查看档案">同类设备档案</a>':'')+'</small></div><span class="confidence">'+Math.round(det.confidence*100)+'%</span><span class="risk-copy '+(det.classId===7 || entry?.inside?'alert':'')+'">'+status+'</span></div>';
  }).join('') || '<div class="list-empty">暂无检测目标</div>';
  $('distanceList').textContent = pairs.sort((a,b)=>a.distance-b.distance).map(pair =>
    '人员 #'+(pair.person+1)+' ↔ '+CLASS_LABELS[state.detections[pair.equipment].name]+' #'+(pair.equipment+1)+'　约 '+pair.distance.toFixed(1)+' m　'+(pair.inside?'半径内':'半径外')
  ).join('\n') || (plane ? '本帧没有可测量的人车配对。' : '待地面标定。');
}
function measuredHeight() {
  const field=$('cameraHeight');
  return field.validity.valid && Number.isFinite(field.valueAsNumber) ? field.valueAsNumber : null;
}
function cancelPoseRequest() {
  if (poseRequest) poseAttempted=false;
  poseRequest?.abort();
  poseRequest=null;
}
function resetProjection(note='') {
  cancelPoseRequest();
  pose=null; plane=null; draft=null; poseAttempted=false; poseMessage=note; previousScene=null; retryPoseAt=Infinity;
}
function applyPerspective() {
  if (plane?.method==='manual' || !pose) return;
  plane=null;
  if (measuredHeight()) {
    try {plane=GroundRadius.perspective(pose,measuredHeight()); poseMessage='';}
    catch(error) {poseMessage=error.message; pose=null;}
  }
}
async function requestPerspective(blob) {
  if (!blob || !els.realInference.checked || draft) return;
  cancelPoseRequest();
  const request=new AbortController();
  pose=null; plane=null; poseAttempted=true; poseRequest=request; poseMessage='';
  updateCalibrationControls(); redrawGround();
  try {
    const form=new FormData(); form.set('image',blob,'scene.jpg');
    const base=els.apiBase.value.trim().replace(/\/$/,'');
    if (!base) throw Error('请填写安全识别服务地址。');
    const headers=$('apiToken').value?{Authorization:'Bearer '+$('apiToken').value}:{};
    const res=await fetch(base+'/safety/perspective',{method:'POST',body:form,headers,signal:request.signal});
    const data=await res.json();
    if(res.status===404) throw Error('当前服务未提供自动透视，可使用四点标定。');
    if(!res.ok) throw Error(typeof data.detail==='string'?data.detail:'未能估算透视。');
    if(request!==poseRequest) return;
    if(data.method!=='geocalib-pinhole' || data.width!==state.sourceSize.width || data.height!==state.sourceSize.height)
      throw Error('透视结果与当前画面的尺寸不一致。');
    // Check visibility even when the operator has not supplied a metric scale.
    GroundRadius.perspective(data,1);
    pose=data; applyPerspective();
  } catch(error) {
    if(request!==poseRequest) return;
    pose=null; plane=null; poseMessage=error.message; retryPoseAt=performance.now()+5000;
  } finally {
    if(request===poseRequest) {poseRequest=null;updateCalibrationControls();redrawGround();}
  }
}
function updateCalibrationControls(note) {
  const manual=plane?.method==='manual', automatic=plane?.method==='auto', picking=Boolean(draft);
  const status=picking?'取点中':manual?'四点标定':automatic?'自动估算':poseRequest?'估算中':pose?'待填机高':poseMessage?'待复核':'待估算';
  $('groundState').textContent=status;
  $('calStatus').textContent=note || (picking?'请点击 '+['近左 A','近右 B','远右 C','远左 D'][draft.points.length]:
    manual?'已标定 · '+plane.width+' × '+plane.depth+' m':automatic?'自动透视 · 镜头离地 '+plane.height+' m':
    poseRequest?'正在估算画面透视…':pose?'透视已就绪，待填实测机高':poseMessage?'本帧暂无可用测距':'等待作业区识别');
  $('autoNote').textContent=poseMessage || (automatic?'当前按水平地面估算，地平线附近及接地点被截断的目标不参与测距。':
    pose?'只需填写机高，无需在图上取点。':'');
  $('cancelGround').hidden=!picking;
  $('clearGround').hidden=!(plane || pose || poseRequest) || picking;
  $('pickGround').hidden=picking;
  $('pickGround').textContent=manual?'重新取点':'在画面取点';
  $('groundWidth').readOnly=$('groundDepth').readOnly=picking || manual;
  $('autoGround').disabled=picking || Boolean(poseRequest) || $('pickGround').disabled || !els.realInference.checked;
  els.stage.classList.toggle('picking-ground',picking);
}
$('autoGround').addEventListener('click',async ()=>{
  const rev=mediaRevision;
  const blob=state.file?.type.startsWith('image/')?state.file:els.video.readyState>=2?await snapshotVideo():null;
  if (blob && rev===mediaRevision) requestPerspective(blob);
});
$('cameraHeight').addEventListener('input',()=>{
  if (cameraHeightKey) {
    try {if(measuredHeight()) localStorage.setItem(cameraHeightKey,String(measuredHeight()));else localStorage.removeItem(cameraHeightKey);} catch {}
  }
  applyPerspective(); updateCalibrationControls(); redrawGround();
});
function invalidateGroundSource() {
  mediaRevision++;
  if (state.file || state.stream) $('cameraHeight').value='';
  cameraHeightKey=null;
  resetProjection();
  state.frame = 0;
  state.detections = [];
  $('groundWidth').value = $('groundDepth').value = '';
  $('pickGround').disabled = true;
  $('metricInside').textContent = $('metricEquipment').textContent = '—';
  $('distanceList').textContent = '待地面标定。';
  updateCalibrationControls();
}
function redrawGround() {
  renderOverlay();
  if (state.frame) updateSummary();
}
function finishPicking() {
  const resume = draft?.resume;
  draft = null;
  updateCalibrationControls();
  redrawGround();
  if (resume && !els.video.ended) els.video.play().catch(()=>showToast('请点击播放继续。'));
}
$('pickGround').addEventListener('click', () => {
  const width = $('groundWidth').valueAsNumber, depth = $('groundDepth').valueAsNumber;
  if (![width,depth].every(n => Number.isFinite(n) && n > 0)) {
    $('calStatus').textContent = '请先填写 AB 和 BC 的实测长度。';
    return;
  }
  const resume = !els.video.paused && !els.video.ended;
  cancelPoseRequest();
  draft = {width, depth, points:[], resume};
  if (resume) els.video.pause();
  updateCalibrationControls();
  els.stage.scrollIntoView({block:'center'});
  renderOverlay();
});
$('cancelGround').addEventListener('click', finishPicking);
$('clearGround').addEventListener('click', () => {
  resetProjection('标定已清除，可重新估算当前画面。');
  poseAttempted=true;
  updateCalibrationControls();
  redrawGround();
});
els.canvas.addEventListener('click', event => {
  if (!draft) return;
  const rect = getSourceRect(), bounds = els.canvas.getBoundingClientRect();
  const point = [(event.clientX-bounds.left-rect.left)/rect.width,(event.clientY-bounds.top-rect.top)/rect.height];
  if (point.some(v => v < 0 || v > 1)) {
    showToast('请选择画面中的地面角点。');
    return;
  }
  draft.points.push(point);
  if (draft.points.length === 4) {
    try {
      plane = GroundRadius.calibrate(draft.points,draft.width,draft.depth);
      finishPicking();
      return;
    } catch (error) {
      draft.points = [];
      showToast(error.message);
    }
  }
  updateCalibrationControls();
  renderOverlay();
});
els.radiusRange.addEventListener('input', () => {
  $('ruleRadius').textContent = $('metricRadius').textContent = els.radiusRange.value;
  els.radiusValue.textContent = '当前 '+els.radiusRange.value+' m';
  redrawGround();
});

function resetSummary() { els.riskScore.textContent = '—'; els.scoreRing.style.background = 'conic-gradient(#b9ef6d 0deg, #e9eee9 0deg)'; els.summaryStatus.className = 'status-tag neutral'; els.summaryStatus.textContent = '尚未识别'; els.summaryTitle.textContent = '把一帧现场画面交给 RADIUS'; els.summaryText.textContent = '系统会识别 10 类 CIS 目标，并判断人员是否进入车辆或设备的危险半径。'; els.timestamp.textContent = '等待任务'; els.objectCounts.innerHTML = ['人员', '设备', '告警', '耗时'].map((label) => `<div><b>—</b><small>${label}</small></div>`).join(''); els.detectionList.innerHTML = '<div class="list-empty">识别后将在这里列出目标、置信度和安全状态。</div>'; clearOverlay(); }
function exportResult() { if (!state.detections.length) return showToast('请先完成一次识别'); const distances = currentDistances(); const payload = { generatedAt: new Date().toISOString(), model: els.modelId.value || 'demo-cis-10', classes: CIS_CLASSES, radiusMeters: Number(els.radiusRange.value), calibration: plane && (plane.method==='auto'?{method:'geocalib',heightMeters:plane.height,camera:plane.camera}:{method:'manual',points:plane.points,widthMeters:plane.width,depthMeters:plane.depth}), pairs:distances.pairs, detections:state.detections.map((d,i)=>({...d,alert:d.classId===7 || distances.pairs.some(p=>p.inside && (p.person===i || p.equipment===i))})) }; const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `radius-result-${Date.now()}.json`; link.click(); URL.revokeObjectURL(link.href); }

document.querySelectorAll('.source-tab').forEach((tab) => tab.addEventListener('click', () => setSource(tab.dataset.source))); els.browseButton.addEventListener('click', () => els.fileInput.click()); els.dropzone.addEventListener('click', (event) => { if (event.target.closest('button')) return; els.fileInput.click(); }); els.dropzone.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') els.fileInput.click(); }); els.fileInput.addEventListener('change', () => acceptFile(els.fileInput.files[0])); ['dragenter', 'dragover'].forEach((name) => els.dropzone.addEventListener(name, (event) => { event.preventDefault(); els.dropzone.classList.add('dragover'); })); ['dragleave', 'drop'].forEach((name) => els.dropzone.addEventListener(name, (event) => { event.preventDefault(); els.dropzone.classList.remove('dragover'); })); els.dropzone.addEventListener('drop', (event) => acceptFile(event.dataTransfer.files[0])); els.clearFile.addEventListener('click', clearMedia); els.analyze.addEventListener('click', analyse); els.startCamera.addEventListener('click', startCamera); els.stopCamera.addEventListener('click', stopCamera); els.advancedToggle.addEventListener('click', () => els.advancedOptions.classList.toggle('hidden')); els.confidence.addEventListener('input', () => { els.confidenceValue.textContent = Number(els.confidence.value).toFixed(2); }); els.realInference.addEventListener('change', () => { els.modeBadge.textContent = els.realInference.checked ? '真实 API' : '演示模式'; }); els.apiBase.addEventListener('input', () => els.apiStatus.classList.remove('active')); els.exportButton.addEventListener('click', exportResult); $('fullscreenButton').addEventListener('click', () => els.stage.requestFullscreen?.()); window.addEventListener('resize', renderOverlay); window.addEventListener('pagehide',()=>{stopCamera();stopVideoAnalysis();cancelPoseRequest();}); resetSummary();

const safetyDevice=stationCamera($('safetyDevice'),'safety',()=>{
  stopCamera(); clearMedia(); $('cameraHeight').value='';
});
function clearSafetyResults() {
  mediaRevision++;
  state.detections=[]; state.frame=0; resetProjection(); resetSummary(); updateCalibrationControls();
  els.scanLine.classList.toggle('hidden',!state.stream && !state.videoRunning);
  els.analyze.disabled=!state.file;
}
els.realInference.addEventListener('change',clearSafetyResults);
els.apiBase.addEventListener('change',clearSafetyResults);
els.video.addEventListener('seeking',()=>{
  if(state.file?.type.startsWith('video/')) {
    mediaRevision++; state.detections=[];
    const beforeSeek=previousScene; resetProjection(); previousScene=beforeSeek;
    updateCalibrationControls(); redrawGround();
  }
});

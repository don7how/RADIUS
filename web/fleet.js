/* Local Chinese plate reader and vehicle ledger. The CIS class list stays independent. */
const FleetConsole = (() => {
  const el = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const phaseNames = {planned:'待到场', arrived:'已到场', working:'作业中', finished:'待离场', departed:'已离场', cancelled:'已取消'};
  const active = v => ['arrived','working','finished'].includes(v.phase);
  const late = v => ['迟到','逾期未到'].includes(v.timing);
  const review = v => ['污损','遮挡'].includes(v.cleanliness) || (v.quality === 'review' && v.cleanliness === '未检查');
  let kinds = ['未分类','小客车','轻型货车','自卸车','重型货车','搅拌车','其他'];
  const jobs = ['待分配','装货','卸货','场内作业','通行'];
  const dialog = el('fleetDialog'), body = el('fleetDialogBody');
  const clock = new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const dayOf = ms => new Date(ms + 8*3600000).toISOString().slice(0,10);
  const minuteOf = ms => new Date(ms + 8*3600000).toISOString().slice(0,16);
  const hm = t => t == null ? '—' : clock.format(t*1000);
  const stamp = t => t == null ? '—' : dayOf(t*1000).slice(5)+' '+hm(t);
  const inputEpoch = input => Math.floor(Date.parse(input+':00+08:00')/1000);
  const options = (items,selected) => items.map(v=>'<option'+(v===selected?' selected':'')+'>'+esc(v)+'</option>').join('');
  const badge = (label,flag) => '<span class="fleet-badge'+(flag?' flag':'')+'">'+esc(label)+'</span>';
  const thumb = jpeg => jpeg && /^[A-Za-z0-9+/]+=*$/.test(jpeg) ? '<img alt="实拍车牌裁图" src="data:image/jpeg;base64,'+jpeg+'">' : '';
  const reading = p => p.readability === 'review' ? '待复核 · '+(p.reasons || []).join('、') : '字符清晰';
  const plateSource = () => '选择门岗文件或开启入口摄像头后开始读牌。';
  let plates = [], visits = [], available = false, requestVersion = 0, dialogVersion = 0, readerVersion = 0, session = null;
  el('fleetDay').value = dayOf(Date.now());

  async function api(path, data) {
    const base = el('gateBase').value.trim().replace(/\/$/, '');
    if (!base) throw new Error('请先填写推理服务地址');
    const headers = {};
    if (el('gateToken').value) headers.Authorization = 'Bearer '+el('gateToken').value;
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(base+'/fleet'+path, {method:data === undefined ? 'GET':'POST', headers, body:data === undefined ? undefined : JSON.stringify(data), cache:'no-store'});
    if (!res.ok) {
      const msg = (await res.json().catch(()=>({}))).detail;
      if (Array.isArray(msg)) throw new Error(msg.map(e=>String(e.msg).replace(/^Value error, /,'')).join('；'));
      throw new Error(typeof msg === 'string' ? msg : '服务返回 '+res.status);
    }
    return res.json();
  }

  function drawPlateList(message) {
    el('plateStatus').textContent = message;
    el('plateList').innerHTML = plates.map((p,i) => '<article class="plate-read">'+thumb(p.crop_jpeg)+'<div><strong>'+esc(p.number || '号码待辨认')+'</strong><small>'+esc(p.color)+' · '+esc(p.layout)+' · '+Math.round(p.confidence*100)+'%</small><small>'+esc(reading(p))+'</small><button type="button" class="text-button" data-read="'+i+'">核对并登记到场</button></div></article>').join('');
  }
  function resetReader() {
    readerVersion++;
    session = null;
    plates = [];
    drawPlateList(plateSource());
  }
  function prepare(form, kind) {
    if (kind === 'camera' && el('gateAuto').checked) {
      session ||= crypto.randomUUID();
      form.set('gate_session',session);
    }
    return readerVersion;
  }
  function receive(payload, token) {
    if (token !== readerVersion) return;
    const ok = payload?.plate_status === 'ok';
    plates = ok && Array.isArray(payload.plates) ? payload.plates : [];
    const events = payload?.gate_events || [];
    const message = !ok ? (payload === null ? '本帧请求失败，未取得车牌结果。' : '此服务的车牌识别不可用，请检查车牌模型和推理服务地址。') :
      plates.length ? '本帧读到 '+plates.length+' 面车牌。请核对裁图；图像质量提示供人工验牌参考。' : '本帧未读到车牌。';
    drawPlateList(payload?.gate_note ? message+' '+payload.gate_note : message);
    if (events.length) {
      const note = events.map(e=>e.plate+' · '+e.outcome).join('，');
      showToast(note);
      el('gateLast').textContent = '最近一次入口读牌　'+clock.format(Date.now())+' · '+note;
      refresh();
    }
  }
  function overlay(ctx, rect) {
    for (const p of plates) {
      if (!Array.isArray(p.bbox) || p.bbox.length!==4 || !p.bbox.every(Number.isFinite)) continue;
      const [x1,y1,x2,y2] = p.bbox;
      const x=rect.left+x1*rect.scale, y=rect.top+y1*rect.scale;
      ctx.lineWidth=2; ctx.strokeStyle=p.readability==='review'?'#ffc766':'#85f4c8';
      ctx.strokeRect(x,y,(x2-x1)*rect.scale,(y2-y1)*rect.scale);
      ctx.font='bold 12px "Microsoft YaHei", sans-serif';
      const label=p.number || '待核对', width=ctx.measureText(label).width+8;
      const tx=Math.max(rect.left,Math.min(x,rect.left+rect.width-width)), ty=Math.max(rect.top, y-19);
      ctx.fillStyle='#172b25'; ctx.fillRect(tx,ty,width,18);
      ctx.fillStyle=ctx.strokeStyle; ctx.fillText(label,tx+4,ty+13);
    }
  }

  function renderTable() {
    const term=el('fleetSearch').value.trim().toUpperCase(), filter=el('fleetFilter').value;
    const filters={all:()=>true, onsite:active, late, unbooked:v=>v.timing==='无预约', over:v=>active(v)&&v.overstayed, review};
    const shown=visits.filter(v=>(filters[filter] ? filters[filter](v) : v.phase===filter) &&
      [v.plate,v.cargo,v.bay,v.carrier].some(s=>String(s).toUpperCase().includes(term)));
    for(const [id,fn] of [['fleetDue',v=>v.phase==='planned'],['fleetOnSite',active],['fleetLate',late],['fleetOver',v=>active(v)&&v.overstayed]])
      el(id).textContent=available ? visits.filter(fn).length : '—';
    el('fleetRows').innerHTML=shown.map(v=>'<tr><td><b class="plate-number">'+esc(v.plate)+'</b><small>'+esc(v.vehicle_kind)+'</small></td><td>'+esc(v.task)+' · '+esc(v.bay || '未指定')+'<small>'+esc(v.cargo || v.carrier || '—')+'</small></td><td>'+esc(v.planned_from ? stamp(v.planned_from)+' – '+(dayOf(v.planned_to*1000)===dayOf(v.planned_from*1000)?hm(v.planned_to):stamp(v.planned_to)):'无预约')+'<small>'+esc(v.arrived_at ? '到场 '+stamp(v.arrived_at)+' · '+v.timing : v.timing)+'</small></td><td>'+badge(phaseNames[v.phase],late(v))+'</td><td>'+esc(v.stay_minutes == null ? '—' : v.stay_minutes+' 分钟'+(v.overstayed?' · 超时':''))+'<small>'+esc(v.cleanliness)+(v.quality==='review'?' · 读牌待复核':'')+'</small></td><td><button class="text-button" type="button" data-detail="'+Number(v.id)+'">查看 / 办理</button></td></tr>').join('') ||
      '<tr><td class="fleet-empty" colspan="6">'+(!available?'台账尚未连接':visits.length?'没有匹配的车次':'当天暂无车次，可新建预约或登记临时到场。')+'</td></tr>';
    if(available) el('fleetStatus').textContent='共 '+visits.length+' 笔，当前显示 '+shown.length+' 笔。';
  }
  async function refresh() {
    const day=el('fleetDay').value, version=++requestVersion;
    if(!day) {visits=[]; available=false; renderTable(); el('fleetStatus').textContent='请选择业务日期。'; return;}
    try {
      const result=await api('/visits?day='+encodeURIComponent(day));
      if(version!==requestVersion) return;
      if(!Array.isArray(result)) throw new Error('台账接口未启用');
      visits=result; available=true; renderTable();
    } catch(e) {
      if(version!==requestVersion) return;
      visits=[]; available=false; renderTable(); el('fleetStatus').textContent='读取台账失败 · '+e.message;
    }
  }

  function open(title, html) {
    dialogVersion++;
    el('fleetError').textContent='';
    el('fleetDialogTitle').textContent=title;
    body.innerHTML=html;
    if(!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
    return dialogVersion;
  }
  function close() {dialogVersion++; dialog.close();}
  function description(p) {
    if(!p) return '';
    return '<div class="evidence">'+thumb(p.crop_jpeg)+'<div><b>识别原文　'+esc(p.number || '无法读全')+'</b><small>'+esc(reading(p))+'</small></div></div>';
  }
  function assignmentFields(v={}) {
    return '<label>车型<select name="vehicle_kind">'+options(kinds,v.vehicle_kind || '未分类')+'</select></label><label>本次任务<select name="task">'+options(jobs,v.task || '待分配')+'</select></label>'+
      '<label>货物<input name="cargo" maxlength="80" placeholder="如：砂石" value="'+esc(v.cargo)+'"></label><label>作业位<input name="bay" maxlength="80" placeholder="如：北区 3 号卸料位" value="'+esc(v.bay)+'"></label>'+
      '<label>承运方<input name="carrier" maxlength="80" value="'+esc(v.carrier)+'"></label><label>停留提醒（分钟）<input name="stay_limit" type="number" min="1" max="1440" required value="'+esc(v.stay_limit ?? 90)+'"></label>';
  }
  function assignment(form) {
    const data=Object.fromEntries(new FormData(form));
    return {vehicle_kind:data.vehicle_kind,task:data.task,cargo:data.cargo.trim(),bay:data.bay.trim(),carrier:data.carrier.trim(),stay_limit:Number(data.stay_limit)};
  }
  async function submit(form, callback) {
    const buttons=[...form.querySelectorAll('button')], version=dialogVersion;
    el('fleetError').textContent='';
    buttons.forEach(b=>b.disabled=true);
    try {await callback(version);}
    catch(e) {if(version===dialogVersion) el('fleetError').textContent=e.message;}
    finally {buttons.forEach(b=>b.disabled=false);}
  }
  function visitForm(mode, evidence=null, current={}) {
    const booking=mode==='book', editing=mode==='assign';
    const now=Date.now(), day=el('fleetDay').value || dayOf(now);
    const start=day===dayOf(now) ? minuteOf(now) : day+'T08:00';
    const end=minuteOf(inputEpoch(start)*1000+3600000);
    const title=booking?'新建车辆预约':editing?'变更作业安排':'确认车辆现在到场';
    open(title,description(evidence)+'<p class="fleet-help">'+(booking?'填写允许到达的时段，用于计算提前、准点或迟到。':editing?'车牌 '+esc(current.plate)+'，可调整车型、货物、作业位和停留提醒。':'本次签到使用当前时间。仅在车辆确实到达现场时提交，可更正识别号码，无牌机械可用 EQ- 编号。遇到已有预约会优先匹配预约。')+'</p><form id="visitForm" class="fleet-form">'+
      (editing?'':'<label class="fleet-wide">车牌或设备编号<input name="plate" required minlength="5" maxlength="20" placeholder="京A12345 或 EQ-EX05" value="'+esc(evidence?.number || current.plate)+'"></label>')+
      (booking?'<label>预约开始（北京时间）<input type="datetime-local" name="start" value="'+start+'" required></label><label>预约结束（北京时间）<input type="datetime-local" name="end" value="'+end+'" required></label>':'')+
      (booking || editing ? assignmentFields(current) : '<details class="fleet-wide walk-options"><summary>无预约车辆的作业安排（可选）</summary><p class="fleet-help">匹配到预约时沿用该预约的安排。需要修改时可在车次详情中办理。</p><div class="fleet-form">'+assignmentFields(current)+'</div></details>')+
      '<div class="dialog-actions"><button type="submit" class="primary-button">'+(booking?'保存预约':editing?'保存安排':'确认到场')+'</button></div></form>');
    const form=el('visitForm');
    form.addEventListener('submit',event=>{
      event.preventDefault();
      submit(form,async version=>{
        const data=assignment(form), fields=new FormData(form);
        if(!editing) data.plate=fields.get('plate').trim();
        let result;
        if(booking) {
          data.planned_from=inputEpoch(fields.get('start'));
          const lastMinute=inputEpoch(fields.get('end'));
          if(!Number.isFinite(lastMinute) || lastMinute<=data.planned_from) throw new Error('预约结束时间须晚于开始时间。');
          data.planned_to=lastMinute+59;
          result=await api('/book',data);
        } else if(editing) {
          result=await api('/visits/'+current.id+'/actions',{action:'assign',assignment:data});
        } else {
          if(evidence) data.evidence={number:evidence.number,readability:evidence.readability,reasons:evidence.reasons,crop_jpeg:evidence.crop_jpeg};
          result=await api('/arrivals',data);
        }
        if(version!==dialogVersion) {refresh();return;}
        el('fleetDay').value=booking?dayOf(data.planned_from*1000):editing?day:dayOf(Date.now());
        refresh();
        const note=booking?'预约已保存':editing?'安排已保存':result.outcome;
        await showDetail(result.id, note);
      });
    });
  }

  function record(v,note) {
    const items=[['车型 / 任务',v.vehicle_kind+' · '+v.task],['作业位 / 货物',[v.bay,v.cargo].filter(Boolean).join(' / ')||'—'],['承运方',v.carrier||'—'],['到达情况',v.timing],['预约时段',v.planned_from?stamp(v.planned_from)+' 至 '+stamp(v.planned_to):'无预约'],['实际到场',stamp(v.arrived_at)],['装卸开始 / 完成',stamp(v.started_at)+' / '+stamp(v.finished_at)],['离场',stamp(v.departed_at)],['停留 / 提醒',v.stay_minutes==null?'提醒阈值 '+v.stay_limit+' 分钟':v.stay_minutes+' / '+v.stay_limit+' 分钟'+(v.overstayed?' · 超时':'')],[v.plate.startsWith('EQ-')?'设备标识检查':'车牌现场检查',v.cleanliness]];
    items.push(['排队 / 装卸用时',[v.queue_minutes,v.work_minutes].map(m=>m==null?'—':m+' 分钟').join(' / ')]);
    if(v.asset) items.push(['GPS 终端',v.asset.terminal]);
    const buttons=[];
    if(v.phase==='planned') buttons.push(['arrive','确认现在到场'],['cancel','取消预约']);
    if(['planned','arrived'].includes(v.phase)) buttons.push(['assign','变更作业安排']);
    if(v.phase==='arrived'&&['装货','卸货','场内作业'].includes(v.task)) buttons.push(['start','开始'+v.task]);
    if(v.phase==='working') buttons.push(['finish','确认'+v.task+'完成']);
    if(v.phase==='finished'||(v.phase==='arrived'&&v.task==='通行')) buttons.push(['depart','确认离场']);
    open(v.plate+' · '+phaseNames[v.phase],(note?'<p class="fleet-help" role="status">'+esc(note)+'</p>':'')+
      description(v.quality?{number:v.ocr_number,readability:v.quality,reasons:v.reasons,crop_jpeg:v.crop_jpeg}:null)+
      '<p class="asset-actions">'+(v.asset?'<a href="tracking.html?device='+encodeURIComponent(v.asset.terminal)+'#live">查看真实 GPS 位置</a>':'<button type="button" class="text-button" id="bindVisit">绑定这辆设备的 GPS 终端</button>')+
      (active(v)?' <a href="payload.html?visit='+Number(v.id)+'">检查本车次装载状态</a>':'')+'</p>'+
      '<dl class="fleet-detail-grid">'+items.map(([k,val])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(val)+'</dd></div>').join('')+'</dl>'+
      (v.phase==='arrived'&&v.task==='待分配'?'<p class="fleet-help">先分配装货、卸货或通行任务，再办理后续步骤。</p>':'')+
      '<form class="fleet-form" id="recordActions">'+(active(v)?'<label>现场验牌<select name="cleanliness"><option value="">请选择检查结果</option>'+options(['清洁','污损','遮挡'],v.cleanliness)+'</select></label><label>值守备注<input name="note" maxlength="240" placeholder="如：泥点遮住后两位"></label>':'')+
      '<div class="dialog-actions">'+(active(v)?'<button class="outline-button" type="submit" value="inspect">记录验牌</button>':'')+
      buttons.map(([action,label])=>'<button class="'+(['arrive','start','finish','depart'].includes(action)?'primary-button':'outline-button')+'" type="submit" value="'+action+'">'+label+'</button>').join('')+'</div></form>'+
      '<h3>车次时间线</h3><ol class="fleet-timeline">'+v.events.map(e=>'<li><time>'+esc(stamp(e.at))+'</time><b>'+esc(e.label)+'</b>'+(e.note?'<small>'+esc(e.note)+'</small>':'')+'</li>').join('')+'</ol>');
    el('bindVisit')?.addEventListener('click',()=>{close();FleetAssets.bind({identifier:v.plate,vehicle_kind:v.vehicle_kind});});
    const form=el('recordActions');
    form.addEventListener('submit',event=>{
      event.preventDefault();
      const action=event.submitter?.value;
      if(!action) return;
      if(action==='assign') {visitForm('assign',null,v);return;}
      submit(form,async version=>{
        const fields=new FormData(form), change={action,note:fields.get('note')||''};
        if(action==='inspect') {
          change.cleanliness=fields.get('cleanliness');
          if(!change.cleanliness) throw new Error('请先选择现场检查结果。');
        }
        const updated=await api('/visits/'+v.id+'/actions',change);
        if(version===dialogVersion) record(updated,'办理成功');
        refresh();
      });
    });
  }
  async function showDetail(id, note='') {
    const version=open('车次详情','<p class="fleet-help">正在读取记录…</p>');
    try {
      const v=await api('/visits/'+id);
      if(version===dialogVersion) record(v,note);
    } catch(e) {if(version===dialogVersion) el('fleetError').textContent=e.message;}
  }

  el('newBooking').addEventListener('click',()=>visitForm('book'));
  el('walkIn').addEventListener('click',()=>visitForm('arrive'));
  el('fleetClose').addEventListener('click',close);
  dialog.addEventListener('cancel',()=>{dialogVersion++;});
  el('plateList').addEventListener('click',e=>{
    const b=e.target.closest('[data-read]'); if(b && plates[b.dataset.read]) visitForm('arrive',plates[b.dataset.read]);
  });
  el('fleetRows').addEventListener('click',e=>{
    const b=e.target.closest('[data-detail]'); if(b) showDetail(b.dataset.detail);
  });
  el('fleetRefresh').addEventListener('click',refresh);
  el('fleetDay').addEventListener('change',refresh);
  el('fleetFilter').addEventListener('change',renderTable);
  el('fleetSearch').addEventListener('input',renderTable);
  el('gateBase').addEventListener('change',()=>{if(dialog.open)close();refresh();});
  el('gateAuto').addEventListener('change',()=>{ resetReader(); drawGateOverlay(); });
  setInterval(()=>{if(!document.hidden) refresh();},10000);
  resetReader();
  refresh();
  return {prepare,receive,overlay,resetReader, current:()=>plates, showDetail, visitForm, open, close,
    setKinds:values=>{kinds=values;}, refresh};
})();

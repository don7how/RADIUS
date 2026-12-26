const FleetAssets=(()=>{
  'use strict';
  const el=id=>document.getElementById(id);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const phase={planned:'已预约',arrived:'已到场',working:'作业中',finished:'待离场',departed:'已离场'};
  const query=new URLSearchParams(location.search);
  let mode=query.get('source')==='demo'?'demo':'live', catalog={},rows=[],version=0,first=true;
  const clock=t=>new Date(t*1000).toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false});
  async function api(path,body) {
    const base=el('gateBase').value.trim().replace(/\/$/,'');
    const headers=body?{'Content-Type':'application/json'}:{};
    if(el('gateToken').value) headers.Authorization='Bearer '+el('gateToken').value;
    const response=await fetch(base+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,cache:'no-store'});
    const obj=await response.json();
    if(!response.ok) throw Error(Array.isArray(obj.detail)?obj.detail.map(e=>e.msg).join('；'):obj.detail||'无法读取档案');
    return obj;
  }
  function render() {
    el('bindAsset').hidden=mode==='demo';
    el('formalAssets').setAttribute('aria-pressed',mode==='live');el('demoAssets').setAttribute('aria-pressed',mode==='demo');
    const kind=el('assetKind').value;
    const picked=rows.filter(a=>!kind || (kind.startsWith('cis:')?a.cis_class===kind.slice(4):a.vehicle_kind===kind));
    el('assetList').innerHTML=picked.map(a=>{
      const i=rows.indexOf(a),v=a.visit;
      return '<article class="asset-card"><b>'+esc(a.identifier)+'</b><span>'+esc(a.vehicle_kind)+' · '+esc(a.id_kind)+'</span>'+
        '<small>GPS '+esc(a.terminal)+' · '+(v?esc(phase[v.phase]):'无当前车次')+'</small><div class="asset-actions">'+
        '<a href="tracking.html?device='+encodeURIComponent(a.terminal)+'#'+mode+'">地图定位</a>'+
        (v?'<button type="button" data-row="'+i+'" data-act="trip">门岗车次</button>':mode==='live'?'<button type="button" data-row="'+i+'" data-act="book">新建预约</button>':'')+
        (mode==='live'?'<button type="button" data-row="'+i+'" data-act="bind">编辑绑定</button>':'')+'</div></article>';
    }).join('');
    el('assetStatus').textContent=(mode==='demo'?'演练数据，仅供查看。':'真实档案。')+(picked.length?' 当前显示 '+picked.length+' 台。':' 暂无匹配设备。');
  }
  function demoTrip(a) {
    const v=a.visit;
    FleetConsole.open(a.identifier+' · 模拟门岗车次','<p class="fleet-help">围栏演练 · 只读</p><dl class="fleet-detail-grid">'+
      [['设备类型',a.vehicle_kind],['GPS 终端',a.terminal],['演练车次',v.visit_id],['到场时间',clock(v.arrived_at)],['预约时段',clock(v.planned_from)+' – '+clock(v.planned_to)],['到达情况','按时到达'],['门岗阶段',phase[v.phase]],['任务 / 作业位',v.cargo+' / '+v.bay]].map(([k,val])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(val)+'</dd></div>').join('')+'</dl>'+
      '<p class="asset-actions"><a href="tracking.html?device='+encodeURIComponent(a.terminal)+'#demo">返回这台设备的地图位置</a></p><h3>演练时间线</h3><ol class="fleet-timeline">'+
      [{at:v.arrived_at,label:'门岗签到'},...v.events].map(e=>'<li><time>'+clock(e.at)+'</time><b>'+esc(e.label)+'</b></li>').join('')+'</ol>');
  }
  function bind(asset={}) {
    if(!Object.keys(catalog).length) {el('assetStatus').textContent='设备类型尚未加载，请检查门岗服务。';return;}
    FleetConsole.open('绑定设备与 GPS 终端','<p class="fleet-help">有牌车辆使用真实车牌。无牌机械使用场内唯一编号，如 EQ-EX05。终端号与 Traccar 的 uniqueId 一致。</p><form id="assetBindForm" class="fleet-form">'+
      '<label>车牌或场内设备编号<input name="plate" required maxlength="20" value="'+esc(asset.identifier)+'" '+(asset.previous?'readonly':'')+'></label>'+
      '<label>设备类型<select name="vehicle_kind">'+Object.keys(catalog).map(k=>'<option'+(k===asset.vehicle_kind?' selected':'')+'>'+esc(k)+'</option>').join('')+'</select></label>'+
      '<label class="fleet-wide">GPS 终端号<input name="terminal" required maxlength="128" value="'+esc(asset.terminal)+'"></label>'+
      '<div class="dialog-actions">'+(asset.previous?'<button type="button" id="releaseDevice" class="outline-button">解除当前绑定</button>':'')+'<button class="primary-button">保存绑定</button></div></form>');
    const form=el('assetBindForm');
    const release=el('releaseDevice');
    if(release)release.onclick=async()=>{
      if(release.dataset.ready!=='yes'){release.dataset.ready='yes';release.textContent='确认解除 '+asset.previous;return;}
      try{await api('/fleet/assets/unbind',{plate:asset.identifier,terminal:asset.previous});FleetConsole.close();await refresh();showToast('已解除绑定，历史车次仍可在台账查看');}
      catch(error){el('fleetError').textContent=error.message;}
    };
    form.onsubmit=async e=>{
      e.preventDefault();const button=form.querySelector('.primary-button');button.disabled=true;
      const data=Object.fromEntries(new FormData(form));data.terminal=data.terminal.trim();data.previous=asset.previous||null;
      try {await api('/fleet/assets/bind',data);FleetConsole.close();mode='live';await refresh();showToast('设备与终端已绑定');}
      catch(error){el('fleetError').textContent=error.message;}finally{button.disabled=false;}
    };
  }
  async function refresh() {
    const id=++version;
    try {
      const [profiles,sim]=await Promise.all([api('/fleet/assets'),mode==='demo'?api('/gps/demo'):Promise.resolve(null)]);
      if(id!==version)return;
      const changed=!Object.keys(catalog).length;
      catalog=profiles.kinds;FleetConsole.setKinds(Object.keys(catalog));
      if(changed){
        const select=el('assetKind');
        for(const k of Object.keys(catalog))select.add(new Option(k,k));
        const cis=query.get('cis');
        if(cis && Object.values(catalog).includes(cis)){select.add(new Option('安全识别 · '+Object.keys(catalog).find(k=>catalog[k]===cis),'cis:'+cis));select.value='cis:'+cis;}
      }
      rows=sim?sim.vehicles.map(v=>v.asset).filter(Boolean):profiles.assets;
      render();
      if(first){
        first=false;
        if(query.get('visit')?.match(/^\d+$/))FleetConsole.showDetail(Number(query.get('visit')));
        else if(mode==='demo' && query.has('device')){const a=rows.find(r=>r.terminal===query.get('device'));if(a)demoTrip(a);}
        else if(mode==='live' && query.has('terminal'))bind({terminal:query.get('terminal')});
        else if(mode==='live' && query.has('asset')){const a=rows.find(r=>r.identifier===query.get('asset'));if(a)bind({...a,previous:a.terminal});}
      }
    } catch(error) {if(id===version){rows=[];render();el('assetStatus').textContent='设备档案读取失败 · '+error.message;}}
  }
  el('assetList').onclick=e=>{
    const b=e.target.closest('[data-act]');if(!b)return;const a=rows[Number(b.dataset.row)];
    if(!a)return;
    if(b.dataset.act==='trip')mode==='demo'?demoTrip(a):FleetConsole.showDetail(a.visit.visit_id);
    if(b.dataset.act==='bind')bind({...a,previous:a.terminal});
    if(b.dataset.act==='book')FleetConsole.visitForm('book',null,{plate:a.identifier,vehicle_kind:a.vehicle_kind});
  };
  el('bindAsset').onclick=()=>bind();
  el('assetKind').onchange=render;
  for(const [key,value] of [['formalAssets','live'],['demoAssets','demo']]) el(key).onclick=()=>{mode=value;rows=[];render();refresh();};
  el('gateBase').addEventListener('change',refresh);
  setInterval(()=>{if(!document.hidden && !el('fleetDialog').open)refresh();},8000);
  refresh();
  return {bind};
})();

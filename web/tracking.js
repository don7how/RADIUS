// RADIUS source edition, modified 2026-12-26. SPDX-License-Identifier: AGPL-3.0-only
(() => {
  'use strict';
  const el = id => document.getElementById(id);
  let api = new URL(location.href);
  api.port='8000'; api.pathname='/gps/'; api.hash=''; api.search='';
  let labels={};
  const eventVerb=e=>e.phase==='open'?'触发':e.phase==='changed'?'切换':'恢复';
  if(el('gpsEndpoint').value)api=new URL('/gps/',el('gpsEndpoint').value);
  el('gpsEndpoint').value=api.origin;
  const clock=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const full=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const markers=new Map(), cards=new Map();
  let mode=!window.radiusDemo && location.hash==='#live'?'live':'demo', version=0, fetching=false;
  let map, site, extent, imageBounds, accuracyLayer, snapshot=null, selected=null, lastEvents='';
  const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
  const position=v=>[v.lat,v.lon];
  const entryUrl=new URL(location.href);
  let requestedDevice=entryUrl.searchParams.get('device');
  const symbols={'dump-truck':'矿','PC-truck':'运','mixer':'拌','excavator':'挖','wheel-loader':'装','roller':'压','dozer':'推'};
  const gatePhases={planned:'已预约',arrived:'已到场',working:'作业中',finished:'待离场',departed:'已离场'};
  const format=(time,fmt=clock)=>fmt.format(time*1000);
  const stale=v=>snapshot.now-v.time>snapshot.offlineAfter;
  const running=v=>!stale(v) && v.quality==='ok' && v.kmh>=2;
  const displayState=v=>[stale(v)?'定位已过期':'',v.alarm?labels[v.alarm]:'',v.activity].filter(Boolean).join(' · ');
  async function request(path, options={}) {
    const response=await fetch(new URL(path,api),{cache:'no-store',signal:AbortSignal.timeout(10000),...options});
    if(!response.ok) throw Error('HTTP '+response.status);
    return response.json();
  }
  function initMap(data) {
    if(map) return;
    site=data;labels=data.rules;
    map=L.map('gpsMap',{zoomSnap:.25,zoomDelta:.5,preferCanvas:true,zoomControl:false,minZoom:2,maxZoom:19,scrollWheelZoom:false});
    L.control.zoom({zoomInTitle:'放大地图',zoomOutTitle:'缩小地图'}).addTo(map);
    imageBounds = null;
    if (data.image && data.imageBounds) {
      imageBounds = L.latLngBounds(data.imageBounds);
      L.imageOverlay(data.image, imageBounds, {
        alt: data.name + ' 作业区底图', interactive: false,
        attribution: data.attribution || ''
      }).addTo(map);
    }
    L.control.scale({imperial:false,position:'bottomleft',maxWidth:110}).addTo(map);
    L.polygon(data.fence,{color:'#d1f58b',fill:false,dashArray:'8 5',weight:3,interactive:false}).addTo(map);
    L.polygon(data.roadEnvelope,{color:'#8de6ed',weight:1,fillColor:'#46d1db',fillOpacity:.32,interactive:false}).addTo(map);
    L.polyline(data.road,{color:'#b5fcff',weight:2,dashArray:'4 6',interactive:false}).addTo(map);
    L.polygon(data.closed,{color:'#ff9583',weight:2,fillColor:'#de4c3a',fillOpacity:.48}).addTo(map)
      .bindTooltip('封闭检修区',{permanent:true,direction:'center',className:'gps-zone-label'});
    for(const pad of data.pads) {
      L.circle(pad.at,{radius:data.padRadius,color:'#ffdb77',weight:2,fillColor:'#e5b839',fillOpacity:.4}).addTo(map)
        .bindTooltip(node('span',pad.name),{permanent:true,direction:'top',className:'gps-zone-label'});
    }
    extent=L.latLngBounds(data.fence);
    home();
    const currentMap=map;
    const observer=new ResizeObserver(()=>currentMap.invalidateSize({pan:false}));
    observer.observe(el('gpsMap'));currentMap.once('unload',()=>observer.disconnect());
    el('siteTitle').textContent=data.region+' · '+data.name+'　|　作业道路与围栏为演示规划';
    el('mapCredit').textContent = data.attribution || '示意图 · WGS84 · 演示坐标';
    el('ruleInfo').textContent='示范路线长约 '+(data.roadLength/1000).toFixed(1)+' 公里，中心线两侧各 '+data.roadRadius+
      ' 米为允许道路，装卸区半径 '+data.padRadius+' 米。定位误差超过 60 米时暂缓判定。';
  }
  function home() {
    if(!map) return;
    selected=null; map.closePopup(); map.fitBounds(extent,{padding:[26,24],animate:false});
    if(snapshot) renderVehicles();
  }
  function pick(id, center=true) {
    const v=snapshot?.vehicles.find(x=>x.id===id);
    if(!v) return;
    selected=id;
    if(center) map.setView(position(v),Math.max(map.getZoom(),15),{animate:false});
    renderVehicles();
  }
  function newMarker(v) {
    const pin=node('div',null,'gps-pin');
    const arrow=node('i','▲');arrow.setAttribute('aria-hidden','true');
    const label=node('span',mode==='demo'?(symbols[v.asset?.cis_class]||'车')+v.id.slice(-2):'GPS');pin.append(arrow,label);
    const icon=L.divIcon({className:'gps-unit-icon',html:pin,iconSize:[39,25],iconAnchor:[19,12]});
    const marker=L.marker(position(v),{icon,title:v.name,alt:v.name,keyboard:true}).addTo(map);
    marker.on('click',()=>pick(v.id,false));
    marker.bindTooltip(node('span',v.name),{direction:'top',offset:[0,-10]});
    const trail=L.polyline([],{color:'#d8ece4',opacity:.48,weight:2,interactive:false}).addTo(map);
    return {marker,trail,pin,arrow,label};
  }
  function newCard(id) {
    const button=node('button',null,'vehicle-row');button.type='button';
    const dot=node('i');dot.setAttribute('aria-hidden','true');
    const group=node('span'),name=node('strong'),state=node('small'),speed=node('span');
    group.append(name,state);button.append(dot,group,speed);
    button.addEventListener('click',()=>pick(id));el('vehicleList').append(button);
    return {button,name,state,speed};
  }
  function clearMoving() {
    for(const {marker,trail} of markers.values()){marker.remove();trail.remove();}
    markers.clear();cards.clear();el('vehicleList').replaceChildren();el('gpsAlert').hidden=true;el('gateLinkLine').hidden=true;
    if(accuracyLayer) {accuracyLayer.remove();accuracyLayer=null;}
    map?.closePopup();selected=null;
  }
  function renderVehicles() {
    const items=snapshot.vehicles, ids=new Set(items.map(v=>v.id));
    for(const [id,m] of markers) if(!ids.has(id)) {
      m.marker.remove();m.trail.remove();markers.delete(id);cards.get(id)?.button.remove();cards.delete(id);
    }
    if(!items.length) {
      el('vehicleList').replaceChildren(node('p',mode==='live'?'等待车载终端上报第一笔有效定位。':'等待模拟定位。','gps-empty'));
    } else {
      el('vehicleList').querySelector('.gps-empty')?.remove();
    }
    for(const v of items) {
      if(!markers.has(v.id)) markers.set(v.id,newMarker(v));
      if(!cards.has(v.id)) cards.set(v.id,newCard(v.id));
      const m=markers.get(v.id), row=cards.get(v.id), chosen=v.id===selected;
      const bound=v.asset && !v.before_binding;
      const icon=bound?(symbols[v.asset.cis_class]||'车'):'GPS';
      m.label.textContent=mode==='demo'?icon+v.id.slice(-2):icon;
      m.marker.setLatLng(position(v));m.marker.setZIndexOffset(chosen?900:v.alarm?300:0);
      m.arrow.style.transform='rotate('+Number(v.heading)+'deg)';
      m.pin.className='gps-pin'+(v.alarm?' alarm':'')+(stale(v)||v.quality!=='ok'?' off':'')+(chosen?' chosen':'');
      m.trail.setLatLngs(v.trail);m.trail.setStyle({color:chosen?'#fff7ad':v.alarm?'#ffac91':'#c4e4db',weight:chosen?4:2,opacity:chosen ? .95 : .55});
      row.name.textContent=bound?v.asset.identifier+' · '+v.asset.vehicle_kind:v.name;
      row.state.textContent=(v.before_binding?'绑定前终端旧定位':displayState(v))+(bound&&v.asset.visit?' · 门岗'+gatePhases[v.asset.visit.phase]:'');
      row.speed.textContent=v.kmh.toFixed(1)+' km/h';
      row.button.className='vehicle-row'+(v.alarm?' alert':'')+(stale(v)?' off':'');
      row.button.setAttribute('aria-pressed',String(chosen));
    }
    el('gpsTotal').textContent=items.length;
    el('gpsMoving').textContent=items.filter(running).length;
    el('gpsWorking').textContent=items.filter(v=>!stale(v) && v.quality==='ok' && ['装载中','卸料中','采装区停留','卸料区停留'].includes(v.activity)).length;
    const flagged=items.filter(v=>v.alarm), alarms=flagged.length;
    el('gpsAlert').hidden=!alarms;
    const alarmText=alarms?flagged[0].name+' · '+labels[flagged[0].alarm]+(alarms>1?'（共 '+alarms+' 辆）':''):'';
    if(el('alarmText').textContent!==alarmText)el('alarmText').textContent=alarmText;
    el('gpsAlarms').textContent=alarms;el('gpsAlarms').dataset.alarm=alarms?'yes':'no';
    if(accuracyLayer){accuracyLayer.remove();accuracyLayer=null;}
    const v=items.find(v=>v.id===selected);
    el('gateLinkLine').hidden=!v;
    if(v) {
      const asset=v.asset, visit=!v.before_binding && asset?.visit;
      el('linkedGate').textContent=(mode==='demo'?'模拟门岗':'真实门岗')+' · '+(asset?asset.identifier+' · '+asset.vehicle_kind:'终端尚未绑定')+
        (v.before_binding?' · 等待绑定后的新定位':visit?' · '+gatePhases[visit.phase]+' · '+visit.task+' · '+(visit.bay||'未指定作业位'):asset?' · 无关联的当前车次':'');
      const link=el('linkedGateOpen');
      link.href=mode==='demo'?'fleet.html?source=demo&device='+encodeURIComponent(v.id)+'#assets':
        visit?'fleet.html?visit='+Number(visit.visit_id)+'#fleet':asset?'fleet.html?asset='+encodeURIComponent(asset.identifier)+'#assets':
        'fleet.html?terminal='+encodeURIComponent(v.id)+'#assets';
      link.textContent=visit?'打开门岗车次':asset?'打开设备档案':'在门岗绑定终端';
      el('trackDetail').textContent=v.name+' · '+v.id+'　'+'纬度 '+v.lat.toFixed(6)+' / 经度 '+v.lon.toFixed(6)+'　'+
        '距路线 '+v.distanceToRoad+' m　定位精度 '+(v.accuracy?'±'+Math.round(v.accuracy)+' m':'未报')+
        '　定位时间 '+format(v.time,full)+(v.trips!=null?'　已完成卸料 '+v.trips+' 次':'')+
        (!imageBounds || imageBounds.contains(position(v))?'':'　已超出本地底图覆盖范围');
      if(v.accuracy>0 && v.accuracy<1500) accuracyLayer=L.circle(position(v),{radius:v.accuracy,interactive:false,color:'#fff9b0',weight:1}).addTo(map);
    } else el('trackDetail').textContent=mode==='live'&&requestedDevice?'终端 '+requestedDevice+' 尚未上报有效定位。':'选择车辆可查看经纬度、定位精度和最近轨迹。';
  }
  function renderEvents() {
    const key=mode+':'+(snapshot.events[0]?.seq || 0)+':'+snapshot.events.length;
    if(key===lastEvents) return;
    lastEvents=key;
    const list=el('eventList');list.replaceChildren();
    if(!snapshot.events.length) {
      list.append(node('div',mode==='live'?'尚无真实终端围栏告警。':'演练运行中，车辆实际越过围栏后在此记录。','gps-empty'));return;
    }
    for(const e of snapshot.events) {
      const b=node('button',null,'gps-event');b.type='button';
      const stamp=node('time',format(e.time));stamp.title=format(e.time,full);
      b.append(stamp,node('span',eventVerb(e),'gps-flag'+(e.phase==='resolved'?' clear':e.phase==='changed'?' changed':'')),node('strong',e.name),node('span',labels[e.rule]+(e.to?' → '+labels[e.to]:'')));
      b.addEventListener('click',()=>{
        const vehicle=snapshot.vehicles.find(v=>v.id===e.vehicle);
        selected=vehicle?.asset && e.time>=vehicle.asset.bound_at?vehicle.id:null;
        renderVehicles();map.setView([e.lat,e.lon],Math.max(map.getZoom(),15),{animate:false});
        L.popup().setLatLng([e.lat,e.lon]).setContent(node('div',e.name+' · '+labels[e.rule]+' · '+eventVerb(e)+'　'+format(e.time,full),'gps-popup')).openOn(map);
      });
      list.append(b);
    }
  }
  async function refresh() {
    if(fetching) return;
    const generation=version; fetching=true;
    try {
      if(!site) {
        const data=await request('site');
        if(generation!==version) return;
        initMap(data);
      }
      const state=await request(mode);
      if(generation!==version || mode!==state.source) return;
      snapshot=state;renderVehicles();renderEvents();
      if(requestedDevice && state.vehicles.some(v=>v.id===requestedDevice)){pick(requestedDevice);requestedDevice=null;}
      el('gpsClock').textContent=(mode==='demo'?'演练 '+state.rate+'×':'北京时间')+' · '+format(state.now);
      el('gpsStatus').textContent=mode==='demo'?'演练含运输车辆和场内机械。点选设备可查看同一设备的门岗车次。':
        state.vehicles.length?'仅展示实接数据，超过 2 分钟未更新标为过期。当前范围为演示规划。':'实接接口就绪 · 当前没有真实终端数据。';
      el('drillButton').disabled=false;
    } catch(e) {
      if(generation!==version) return;
      el('gpsClock').textContent='接口连接中断';el('gpsStatus').textContent=(snapshot?'显示最后一次收到的定位。':'未取得定位数据。')+' '+e.message;
      el('drillButton').disabled=true;
    } finally {if(generation===version)fetching=false;}
  }
  function changeMode(next) {
    mode=next;version++;fetching=false;snapshot=null;lastEvents='';clearMoving();
    el('sourceBadge').textContent=mode==='demo'?'模拟调度':'真实 GPS';
    el('demoMode').setAttribute('aria-pressed',String(mode==='demo'));el('liveMode').setAttribute('aria-pressed',String(mode==='live'));
    el('drillButton').hidden=mode!=='demo';el('drillButton').disabled=true;
    for(const id of ['gpsTotal','gpsMoving','gpsWorking','gpsAlarms'])el(id).textContent='—';
    el('eventList').replaceChildren();el('gpsClock').textContent='连接中…';el('gpsStatus').textContent='';el('drillNote').textContent='';
    el('trackDetail').textContent='等待定位数据…';if(map)home();
    history.replaceState(null,'','#'+mode);refresh();
  }
  el('demoMode').onclick=()=>{if(mode!=='demo')changeMode('demo');};el('liveMode').onclick=()=>{if(mode!=='live')changeMode('live');};
  el('gpsEndpointForm').addEventListener('submit',event=>{
    event.preventDefault();
    const input=el('gpsEndpoint');
    try {
      const origin=new URL(input.value);
      if(!['http:','https:'].includes(origin.protocol) || origin.username || origin.password) throw Error();
      api=new URL('/gps/',origin);input.value=api.origin;
      clearMoving();
      if(map){map.remove();map=null;}
      site=null;
      changeMode(mode);
    } catch {input.setCustomValidity('请填写 http 或 https 服务地址。');input.reportValidity();}
  });
  el('gpsEndpoint').oninput=()=>el('gpsEndpoint').setCustomValidity('');
  el('mapHome').onclick=home;
  el('focusAlarm').onclick=()=>{const v=snapshot?.vehicles.find(item=>item.alarm);if(v)pick(v.id);};
  el('drillButton').onclick=async()=>{
    const generation=version;el('drillButton').disabled=true;
    try {
      const res=await request('demo/drill',{method:'POST'});
      if(generation===version) {
        const msg=res.scheduled?'已安排随机绕行，车辆到达边界后将产生告警。':'已有车辆在绕行，当前演练结束后可再安排。';
        el('drillNote').textContent=msg;
      }
    } catch(e) {if(generation===version)el('drillNote').textContent='安排失败 · '+e.message;}
    finally {if(generation===version)el('drillButton').disabled=false;}
  };
  window.addEventListener('hashchange',()=>{const next=!window.radiusDemo && location.hash==='#live'?'live':'demo';if(next!==mode)changeMode(next);});
  setInterval(()=>{if(!document.hidden)refresh();},1000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  changeMode(mode);
})();

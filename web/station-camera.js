// Each workstation stores its own camera choice. Streams belong to the page that opens them.
function stationCamera(select, station, onChange) {
  const key = 'radius.' + station + '.camera';
  let preferred = '';
  try {preferred = localStorage.getItem(key) || '';} catch {}
  let version = 0;
  async function list() {
    const call = ++version;
    const devices = await navigator.mediaDevices?.enumerateDevices().catch(()=>[]) || [];
    if(call !== version) return;
    const options = [new Option('系统默认摄像头','')];
    devices.filter(d=>d.kind === 'videoinput' && d.deviceId).forEach((d,i)=>{
      options.push(new Option(d.label || ('摄像头 '+(i+1)),d.deviceId));
    });
    if (preferred && !options.some(o=>o.value===preferred)) options.push(new Option('上次选择的摄像头',preferred));
    select.replaceChildren(...options);
    select.value = preferred;
  }
  select.addEventListener('change',()=>{
    preferred=select.value;
    try {localStorage.setItem(key,preferred);} catch {}
    onChange();
  });
  navigator.mediaDevices?.addEventListener('devicechange',list);
  list();
  return {
    list,
    open: () => navigator.mediaDevices.getUserMedia({
      video: { ...(preferred ? {deviceId:{exact:preferred}} : {facingMode:'environment'}),
               width:{ideal:1280}, height:{ideal:720} }, audio:false
    })
  };
}

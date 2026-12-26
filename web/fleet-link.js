// Carry an operator-selected data service through a same-tab record link. Never transfer credentials.
(() => {
  const fields={'fleet.html':'gateBase','tracking.html':'gpsEndpoint','payload.html':'loadBase'};
  const input=document.getElementById(fields[location.pathname.split('/').pop()]);
  if(!input)return;
  const key='radius.fleet.navigation';
  try {
    const saved=JSON.parse(sessionStorage.getItem(key)||'null');
    sessionStorage.removeItem(key);
    if(saved && saved.target===location.pathname+location.search && Date.now()-saved.at<120000)input.value=saved.base;
  } catch {}
  document.addEventListener('click',event=>{
    const a=event.target.closest('a[href]');if(!a)return;
    const dest=new URL(a.href);
    if(dest.origin!==location.origin || !dest.search || !fields[dest.pathname.split('/').pop()])return;
    try{
      const service=new URL(input.value);
      if(service.username||service.password||!['http:','https:'].includes(service.protocol))return;
      sessionStorage.setItem(key,JSON.stringify({base:service.origin,target:dest.pathname+dest.search,at:Date.now()}));
    }catch{}
  },true);
})();

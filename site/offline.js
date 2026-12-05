// Avoid stale service-worker assets during local development. Hosted versions
// cache only application assets, and notify users when a new release is ready.
if('serviceWorker' in navigator){
 const local=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
 if(local){
   navigator.serviceWorker.getRegistration().then(async r=>{
     if(r&&new URL(r.scope).pathname===new URL('./',import.meta.url).pathname){await r.unregister();if(navigator.serviceWorker.controller)location.reload();}
   }).catch(()=>{});
 }else if(location.protocol==='https:'){
   const hadController=!!navigator.serviceWorker.controller;
   navigator.serviceWorker.addEventListener('controllerchange',()=>{
     if(!hadController||document.getElementById('update-notice'))return;
     const note=document.createElement('div');note.id='update-notice';note.className='note';note.textContent='A new FileFlow version is ready. Finish your current work before refreshing. ';
     const b=document.createElement('button');b.textContent='Refresh';b.onclick=()=>location.reload();note.append(b);document.querySelector('main')?.prepend(note);
   });
   navigator.serviceWorker.register(new URL('./sw.js',import.meta.url),{updateViaCache:'none'}).then(r=>r.update()).catch(()=>{});
 }
}

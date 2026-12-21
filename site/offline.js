if('serviceWorker' in navigator&&(location.protocol==='https:'||['localhost','127.0.0.1','[::1]'].includes(location.hostname))){
 const hadController=!!navigator.serviceWorker.controller;
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!hadController||document.getElementById('update-notice'))return;const note=document.createElement('div');note.id='update-notice';note.className='note';note.textContent='An updated FileFlow is ready. Finish your work before refreshing. ';const b=document.createElement('button');b.textContent='Refresh';b.onclick=()=>location.reload();note.append(b);document.querySelector('main')?.prepend(note);});
 navigator.serviceWorker.register(new URL('./sw.js',import.meta.url),{updateViaCache:'none'}).then(r=>r.update()).catch(()=>{});
 const state=document.getElementById('offline-state');if(state){function ready(){state.textContent='Ready for offline use';}if(navigator.serviceWorker.controller)ready();else{state.textContent='Preparing offline cache…';navigator.serviceWorker.ready.then(ready).catch(()=>{state.textContent='Offline cache unavailable';});}}
}

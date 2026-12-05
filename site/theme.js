// Apply before the page paints; preferences persist across every tool page.
(()=>{
 const key='fileflow-theme',media=matchMedia('(prefers-color-scheme: dark)');
 let preference='system';try{const saved=localStorage.getItem(key);if(['light','dark','system'].includes(saved))preference=saved;}catch{}
 function apply(){document.documentElement.dataset.theme=preference==='system'?(media.matches?'dark':'light'):preference;const control=document.getElementById('theme');if(control)control.value=preference;}
 apply();media.addEventListener('change',()=>{if(preference==='system')apply();});
 function init(){const control=document.getElementById('theme');if(!control)return;control.value=preference;control.addEventListener('change',()=>{preference=control.value;try{localStorage.setItem(key,preference);}catch{}apply();});}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();

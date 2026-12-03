"use strict";
/* Over-the-air game updates (since 1.7).
   In the iPhone and Android apps, the game checks the website for a newer
   version of the game files (ota/latest.json). If there is one, it downloads
   only the files that changed, and the new version starts the next time the
   app is opened. If a new version ever fails to start, the app goes back to
   the last version that worked. Native parts (plugins, permissions, Game
   Center setup) still come through the App Store and Google Play.
   Published with tools/ota/publish.py. Nothing is sent anywhere; the game
   only downloads. */
(function(){
const C=window.Capacitor;
if(!(C&&C.isNativePlatform&&C.isNativePlatform()))return;
const U=C.Plugins&&C.Plugins.CapacitorUpdater; if(!U)return;
const BASE='https://accessible-backrooms.leonardomachado39137.workers.dev/';
const num=v=>String(v||'0').split(/[^0-9]+/).filter(Boolean).map(Number);
const cmp=(a,b)=>{a=num(a);b=num(b);for(let i=0;i<Math.max(a.length,b.length);i++){const d=(a[i]||0)-(b[i]||0);if(d)return d<0?-1:1;}return 0;};
// this version started fine: keep it
U.notifyAppReady().catch(()=>{});
async function check(){
  try{
    const r=await fetch(BASE+'ota/latest.json?t='+Date.now(),{cache:'no-store'}); if(!r.ok)return;
    const L=await r.json(); if(!L||!L.version||!Array.isArray(L.manifest))return;
    const cur=await U.current();
    if(L.minNative&&cmp(cur.native,L.minNative)<0)return;          // needs a newer app from the store
    const have=(cur.bundle&&cur.bundle.version&&cur.bundle.version!=='builtin')?cur.bundle.version:(typeof VERSION!=='undefined'?VERSION:'0');
    if(cmp(L.version,have)<=0)return;                               // already up to date
    const list=await U.list().catch(()=>({bundles:[]}));
    let b=(list.bundles||[]).find(x=>x.version===L.version&&x.status!=='error');
    if(!b)b=await U.download({url:BASE+'ota/latest.json',version:L.version,
      manifest:L.manifest.map(f=>({file_name:f.f,file_hash:f.h,download_url:BASE+f.f.split('/').map(encodeURIComponent).join('/')}))});
    console.log('[ota] downloaded '+L.version+' ('+b.id+'), starts next time');
    await U.next({id:b.id});                                        // starts next time the app opens
  }catch(e){try{console.log('[ota] failed: '+((e&&e.message)||e));}catch(x){}}
}
setTimeout(check,8000);
})();

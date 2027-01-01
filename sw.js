'use strict';
importScripts('./share-inbox.js');
const CACHE = 'reels-maker-shell-v3';
const SHELL = ['./index.html', './manifest.json', './icon-192.png', './icon-512.png', './share.js', './share-inbox.js'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('reels-maker-shell-') && key !== CACHE).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if(event.request.method === 'POST' && url.href === new URL('./share-inbox',self.registration.scope).href){
    event.respondWith((async()=>{
      try{
        const form=await event.request.formData();
        const image=form.get('image');
        const id=crypto.randomUUID();
        await ReelsInbox.save(id,{
          title:String(form.get('title')||'').slice(0,4000),
          text:String(form.get('text')||'').slice(0,20000),
          url:String(form.get('url')||'').slice(0,8000),
          image:image instanceof Blob && image.type.startsWith('image/') && image.size<=15*1024*1024 ? image : null
        });
        return Response.redirect(new URL('./index.html?share_id='+encodeURIComponent(id),self.registration.scope),303);
      }catch{
        return Response.redirect(new URL('./index.html?share_error=1',self.registration.scope),303);
      }
    })());
    return;
  }
  if (event.request.method !== 'GET') return;
  if (event.request.mode === 'navigate') event.respondWith(fetch(event.request).catch(() => caches.match('./index.html')));
  else if (SHELL.some(path => new URL(path, self.registration.scope).href === url.href)) event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
});

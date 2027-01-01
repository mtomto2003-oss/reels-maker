(function(global){
  'use strict';
  const dbName='reels-maker-share-inbox';
  function open(){
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open(dbName,1);
      req.onupgradeneeded=()=>req.result.createObjectStore('shares');
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  }
  async function save(id,data){
    const db=await open();
    try { await new Promise((resolve,reject)=>{
      const tx=db.transaction('shares','readwrite');
      const store=tx.objectStore('shares');
      // Remove abandoned shares after 24 hours; nothing goes to a remote server.
      const cursor=store.openCursor();
      cursor.onsuccess=()=>{const item=cursor.result;if(item){if(Date.now()-(item.value.createdAt||0)>86400000)item.delete();item.continue();}};
      store.put({...data,createdAt:Date.now()},id);
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
    }); } finally {db.close();}
  }
  async function take(id){
    const db=await open();
    try { return await new Promise((resolve,reject)=>{
      const tx=db.transaction('shares','readwrite');
      const store=tx.objectStore('shares');
      const req=store.get(id);let result;
      req.onsuccess=()=>{result=req.result;store.delete(id);};
      tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
    }); } finally {db.close();}
  }
  global.ReelsInbox={save,take};
})(self);

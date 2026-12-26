// Store only explicitly saved snapshots in this browser profile.
async function transact(mode,operation){
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('prscope-history',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('reviews',{keyPath:'id',autoIncrement:true});
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>resolve(request.result);
  });
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('reviews',mode);
      const request=operation(tx.objectStore('reviews'));
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close()}
}
export const saveReview=input=>transact('readwrite',store=>store.add({date:Date.now(),input}));
export const listReviews=()=>transact('readonly',store=>store.getAll()).then(rows=>rows.reverse());
export const removeReview=id=>transact('readwrite',store=>store.delete(id));

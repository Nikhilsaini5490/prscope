import {review} from './engine.js';
self.onmessage=({data})=>{
  try{ self.postMessage(review(data)); }
  catch(e){self.postMessage({error:e.message||"Could not parse this change."})}
};

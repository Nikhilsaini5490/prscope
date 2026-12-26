import {review,suggestChecks} from './engine.js';
self.onmessage=({data})=>{
  try{ self.postMessage(data.suggest?{rows:suggestChecks(data)}:review(data)); }
  catch(e){self.postMessage({error:e.message||"Could not parse this change."})}
};

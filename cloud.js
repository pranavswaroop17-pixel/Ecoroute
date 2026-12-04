import { config } from './config.js';
let pending;
async function session(){
 if(!pending)pending=(async()=>{
 const key='ecoroute-cloud:'+config.cloudUrl;
 const saved=JSON.parse(localStorage.getItem(key)||'null');
 if(saved&&saved.expires_at*1000>Date.now()+60000)return saved;
 const refresh=Boolean(saved?.refresh_token);
 const response=await fetch(config.cloudUrl+(refresh?'/auth/v1/token?grant_type=refresh_token':'/auth/v1/signup'),{method:'POST',headers:{apikey:config.anon,'Content-Type':'application/json'},body:JSON.stringify(refresh?{refresh_token:saved.refresh_token}:{data:{}})});
 if(!response.ok)throw Error('Cloud session unavailable. Check anonymous sign-in configuration.');
 const auth=await response.json();if(!auth.access_token)throw Error('Cloud sign-in failed.');
 localStorage.setItem(key,JSON.stringify(auth));return auth;
 })().finally(()=>{pending=null});
 return pending;
}
export const enabled=Boolean(config.cloudUrl&&config.anon);
export async function cloud(path,options={}){
 const auth=await session();
 const r=await fetch(config.cloudUrl+'/rest/v1/dispatches'+path,{...options,headers:{apikey:config.anon,Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json'}});
 if(!r.ok)throw Error('Cloud dispatch storage unavailable. Check your database migration.');
 return options.method==='POST'?null:r.json();
}

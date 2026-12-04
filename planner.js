import {enabled,cloud} from './cloud.js';
import {optimize} from './optimizer.js';
import {config} from './config.js';
const $=id=>document.getElementById(id), message=s=>$('message').textContent=s;
let blocks=[],blockedMatrix=null,points=[],current=null,busy=false,markers=[],lines=[],map,googleMode=false,db;
const palette=['#08665b','#973c28','#62469c','#3764a0','#815621','#b24170','#32662e','#7e573e'];
function clearLayers(layers){while(layers.length){const layer=layers.pop();googleMode?layer.setMap(null):layer.remove()}}
function invalidate(){stopMotion();sessionStorage.removeItem('activeTrip');current=null;clearLayers(lines);$('reportlink').hidden=true}
function addPoint(lat,lng){
 if(busy)return;
 if(lat<12.65||lat>13.32||lng<77.25||lng>77.92)return message('Place a stop in the Bengaluru metropolitan area.');
 if($('tool').value==='block'){
  if(blocks.length>=8)return message('Maximum eight closures per dispatch.');
  invalidate();blocks.push([lat,lng]);renderPins();message('Closure marked. Optimize to route around the affected road.');return;
 }
 if(points.length>=25)return message('Maximum 24 deliveries per dispatch.');
 invalidate();points.push([lat,lng]);renderPins();message('');
}
function renderPins(){
 clearLayers(markers);
 for(const [lat,lng] of blocks)markers.push(googleMode?new google.maps.Marker({map,position:{lat,lng},label:'×'}):L.marker([lat,lng],{icon:L.divIcon({className:'pin',html:'×',iconSize:[24,24]})}).addTo(map));
 $('stops').replaceChildren();
 points.forEach(([lat,lng],i)=>{
  const label=i?String(i):'D';
  markers.push(googleMode?new google.maps.Marker({map,position:{lat,lng},label}):L.marker([lat,lng],{icon:L.divIcon({className:'pin',html:label,iconSize:[24,24]})}).addTo(map));
  const li=document.createElement('li');li.textContent=(i?'Stop '+i:'Depot')+' · '+lat.toFixed(4)+', '+lng.toFixed(4);
  const remove=document.createElement('button');remove.textContent='Remove';remove.onclick=()=>{if(busy)return;invalidate();points.splice(i,1);renderPins()};li.append(remove);$('stops').append(li);
 });
}
async function initMap(){
 if(config.googleKey){
  await new Promise((resolve,reject)=>{window.mapsReady=resolve;const script=document.createElement('script');script.src='https://maps.googleapis.com/maps/api/js?loading=async&callback=mapsReady&key='+encodeURIComponent(config.googleKey);script.onerror=()=>reject(Error('Google Maps failed to load. Check the map key and network.'));document.head.append(script)});
  googleMode=true;map=new google.maps.Map($('citymap'),{center:{lat:12.975,lng:77.60},zoom:11,mapTypeControl:false});map.addListener('click',e=>addPoint(e.latLng.lat(),e.latLng.lng()));
 }else{
  map=L.map('citymap').setView([12.975,77.60],11);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(map);
  map.on('click',e=>addPoint(e.latlng.lat,e.latlng.lng));
 }
}
async function road(service,coords,params){
 if(blocks.length){
  const locations=coords.map(([lat,lon])=>({lat,lon}));
  if(service==='table'){
   const query={sources:locations,targets:locations,costing:'auto',units:'kilometers',exclude_locations:blocks.map(([lat,lon])=>({lat,lon})),shape_format:'geojson'};
   const response=await fetch(config.closureRouter+'/sources_to_targets?json='+encodeURIComponent(JSON.stringify(query)),{signal:AbortSignal.timeout(45000)});
   if(!response.ok)throw Error('Closure-aware routing failed. Check the pins or try again.');
   blockedMatrix=(await response.json()).sources_to_targets;
   return {durations:blockedMatrix.map(row=>row.map(leg=>leg.time))};
  }
  const order=coords.map(p=>points.indexOf(p));
  const geometry=[];let distance=0,duration=0;
  for(let i=1;i<order.length;i++){
   const leg=blockedMatrix[order[i-1]][order[i]];
   if(!leg.shape?.coordinates)throw Error('Unable to trace a road around these closures.');
   geometry.push(...leg.shape.coordinates);distance+=leg.distance*1000;duration+=leg.time;
  }
  return {routes:[{distance,duration,geometry:{coordinates:geometry}}]};
 }
 const url=config.router+'/'+service+'/v1/driving/'+coords.map(([lat,lng])=>lng.toFixed(6)+','+lat.toFixed(6)).join(';')+'?'+params;
 const res=await fetch(url,{signal:AbortSignal.timeout(30000)});
 if(!res.ok)throw Error('Routing service unavailable ('+res.status+'). Try again.');
 const data=await res.json();if(data.code!=='Ok')throw Error(data.message||data.code);return data;
}
function showLines(){
 clearLayers(lines);
 for(const type of ['standard','best'])current[type].forEach((leg,i)=>{
  const path=leg.coords.map(([lng,lat])=>[lat,lng]),base=type==='standard',color=base?'#5b5453':palette[i];
  if(googleMode){const line=new google.maps.Polyline({map,path:path.map(([lat,lng])=>({lat,lng})),strokeColor:color,strokeOpacity:base?0:.85,strokeWeight:4,icons:base?[{icon:{path:'M 0,-1 0,1',strokeOpacity:1,scale:2},repeat:'12px'}]:[]});lines.push(line)}
  else lines.push(L.polyline(path,{color,weight:base?6:3,dashArray:base?'5 7':null}).addTo(map));
 });
 $('reportlink').hidden=false;stopMotion();$('movement').textContent='Ready to replay · each numbered marker is a vehicle.';try{sessionStorage.setItem('activeTrip',JSON.stringify(current))}catch{};navigate();
}
$('clearblocks').onclick=()=>{if(busy)return;blocks=[];invalidate();renderPins();message('Closures cleared.')};
function store(mode,action){
 return new Promise((resolve,reject)=>{const tx=db.transaction('runs',mode);const req=action(tx.objectStore('runs'));tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error||Error('Database write failed'));tx.onerror=()=>reject(tx.error)});
}
async function historyList(){
 const rows=enabled?await cloud('?select=id,plan&order=id.asc').then(rows=>rows.map(r=>r.plan)):await store('readonly',s=>s.getAll());$('history').replaceChildren(new Option('Choose a saved trip',''));
 for(const row of rows.reverse())$('history').add(new Option(new Date(row.id).toLocaleString()+' · '+(row.points.length-1)+' stops',row.id));
}
$('settings').onsubmit=async event=>{
 event.preventDefault();if(busy)return;
 if(points.length<2)return message('Place a depot and at least one delivery.');
 busy=true;for(const el of $('settings').elements)el.disabled=true;invalidate();
 try{
  message('Finding driving times between stops…');
  const table=await road('table',points,'annotations=duration'),v=+$('vehicles').value;
  const solution=optimize(table.durations,v),cache=new Map();
  const result={id:new Date().toISOString(),points:structuredClone(points),blocks:structuredClone(blocks),v,eff:+$('efficiency').value,price:+$('price').value};
  for(const type of ['standard','best']){
   result[type]=[];
   for(const order of solution[type].routes){
    message('Tracing '+type+' route for vehicle '+(result[type].length+1)+'…');
    const key=order.join(',');
    if(!cache.has(key)){
     const {routes}=await road('route',order.map(i=>points[i]),'overview=full&geometries=geojson');
     cache.set(key,{order,coords:routes[0].geometry.coordinates,km:routes[0].distance/1000,min:routes[0].duration/60});
    }
    result[type].push(cache.get(key));
   }
  }
  current=result;showLines();message('Routes ready.');
  if(enabled){await cloud('',{method:'POST',body:JSON.stringify({id:result.id,plan:result})});await historyList();message('Dispatch saved to your private cloud history.')}else if(db){await store('readwrite',s=>s.put(result));await historyList();message('Dispatch saved on this device.')}else message('Routes ready. This browser could not save your dispatch.');
 }catch(e){message(e.message)}finally{busy=false;for(const el of $('settings').elements)el.disabled=false}
};
function metrics(){
 const sums=type=>{const legs=current[type],km=legs.reduce((s,l)=>s+l.km,0),fuel=km/current.eff;return [km,legs.reduce((s,l)=>s+l.min,0),fuel,fuel*current.price,fuel*2.68]};
 const a=sums('standard'),b=sums('best');return ['Distance (km)','Drive time (min)','Diesel (L)','Fuel cost (INR)','CO2 (kg)'].map((n,i)=>[n,a[i].toFixed(2),b[i].toFixed(2),(a[i]-b[i]).toFixed(2)]);
}
function navigate(){
 const page=['manifest','impact'].includes(location.hash.slice(1))?location.hash.slice(1):'dispatch';
 for(const id of ['dispatch','manifest','impact'])$(id).hidden=id!==page;
 document.querySelectorAll('nav a').forEach(a=>a.hash==='#'+page?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
 if(page!=='dispatch')stopMotion();
 $('csv').disabled=$('manifestcsv').disabled=!current;
 if(!current&&page!=='dispatch'){ $(page==='impact'?'results':'manifestout').innerHTML='<p>Optimize your stops or load the completed Bengaluru example to see this output.</p><a href="#dispatch">Open command center</a>';return}
 if(page==='manifest'){$('manifestout').innerHTML=current.best.map((r,i)=>'<h2>Vehicle '+(i+1)+'</h2><p>'+r.km.toFixed(1)+' km · '+Math.round(r.min)+' minutes driving</p><ol>'+r.order.map(n=>'<li><strong>'+(n?'Stop '+n:'Depot')+'</strong> · '+current.points[n].map(x=>x.toFixed(5)).join(', ')+'</li>').join('')+'</ol>').join('')}
 if(page==='impact'){
 $('results').innerHTML='<table><thead><tr><th>Fleet total</th><th>Booking order</th><th>Optimized</th><th>Saved</th></tr></thead><tbody>'+metrics().map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+current.best.map((r,i)=>'<p>Van '+(i+1)+' · '+r.order.map(n=>n||'Depot').join(' → ')+'</p>').join('');
 }else if(map&&!googleMode)map.invalidateSize();
}
window.addEventListener('hashchange',navigate);
$('csv').onclick=()=>{const url=URL.createObjectURL(new Blob([['Metric,Standard,Optimized,Saved',...metrics().map(r=>r.join(','))].join('\n')],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download='ecoroute-impact.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
$('fresh').onclick=()=>{invalidate();points=[];blocks=[];renderPins();message('Place your next depot.');$('history').value=''};
for(const id of ['vehicles','efficiency','price'])$(id).oninput=invalidate;
$('history').onchange=async()=>{if(!$('history').value)return;try{current=enabled?(await cloud('?select=plan&id=eq.'+encodeURIComponent($('history').value)))[0].plan:await store('readonly',s=>s.get($('history').value));points=structuredClone(current.points);blocks=current.blocks||[];$('vehicles').value=current.v;$('efficiency').value=current.eff;$('price').value=current.price;renderPins();showLines();if(googleMode){const b=new google.maps.LatLngBounds();points.forEach(([lat,lng])=>b.extend({lat,lng}));map.fitBounds(b)}else map.fitBounds(points,{padding:[25,25]});message('Saved dispatch restored.')}catch(e){message(e.message)}};
let animation=0,vehiclesOnMap=[],example;
function stopMotion(){cancelAnimationFrame(animation);animation=0;clearLayers(vehiclesOnMap);$('replay').textContent='Play vehicle routes';$('movement').textContent=current?'Ready to replay.':'Optimize to preview movement.'}
function fit(){if(googleMode){const b=new google.maps.LatLngBounds();points.forEach(([lat,lng])=>b.extend({lat,lng}));map.fitBounds(b)}else map.fitBounds(points,{padding:[32,32],maxZoom:15})}
async function loadExample(initial=false){
 if(busy)return;
 const saved=initial&&sessionStorage.getItem('activeTrip');
 if(!saved&&!example){const res=await fetch('sample.json');if(!res.ok)throw Error('Example trip unavailable.');example=await res.json()}
 current=saved?JSON.parse(saved):structuredClone(example);
 points=structuredClone(current.points);blocks=current.blocks||[];$('vehicles').value=current.v;$('efficiency').value=current.eff;$('price').value=current.price;
 renderPins();showLines();fit();message(saved?'Current dispatch restored.':'Bengaluru example loaded · explore the route, manifest and impact report.');
}
$('sample').onclick=()=>loadExample().catch(e=>message(e.message));
$('upload').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file||busy)return;
 try{
 if(file.size>65536)throw Error('Choose a CSV under 64 KB.');
 const rows=(await file.text()).trim().split(/\r?\n/).map(line=>line.split(',').map(s=>s.trim().replace(/^"|"$/g,'')));
 const header=rows.shift().map(v=>v.toLowerCase()),lat=header.indexOf('latitude'),lng=header.indexOf('longitude');
 if(lat<0||lng<0||rows.length<2||rows.length>25)throw Error('Use the example CSV format with one depot and 1–24 deliveries.');
 const incoming=rows.map((r,i)=>{const a=Number(r[lat]),b=Number(r[lng]);if(!(a>=12.65&&a<=13.32&&b>=77.25&&b<=77.92))throw Error('Check Bengaluru coordinates on row '+(i+2));return [a,b]});
 invalidate();points=incoming;blocks=[];renderPins();fit();message(file.name+' loaded. Select Optimize routes to generate your outputs.');
 }catch(err){message(err.message)}
};
$('manifestcsv').onclick=()=>{
 const rows=['vehicle,sequence,stop,latitude,longitude'];current.best.forEach((r,i)=>r.order.forEach((n,j)=>rows.push([i+1,j,n||'Depot',...points[n]].join(','))));
 const url=URL.createObjectURL(new Blob([rows.join('\r\n')],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download='delivery-manifest.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('replay').onclick=()=>{
 if(animation){stopMotion();return}if(!current)return message('Optimize a trip before playing its routes.');
 const paths=current.best.map(r=>{let sum=0;const dist=[0];r.coords.slice(1).forEach(([x,y],i)=>{sum+=Math.hypot((x-r.coords[i][0])*.975,y-r.coords[i][1]);dist.push(sum)});return {coords:r.coords,dist,sum}});
 paths.forEach((p,i)=>{const [lng,lat]=p.coords[0];vehiclesOnMap.push(googleMode?new google.maps.Marker({map,position:{lat,lng},label:'V'+(i+1)}):L.marker([lat,lng],{icon:L.divIcon({className:'van',html:'V'+(i+1),iconSize:[30,24]}),zIndexOffset:1000}).addTo(map))});
 const start=performance.now();$('replay').textContent='Stop replay';
 function tick(now){const f=Math.min(1,(now-start)/16000);paths.forEach(({coords,dist,sum},i)=>{let j=1;while(j<dist.length-1&&dist[j]<sum*f)j++;const u=(sum*f-dist[j-1])/(dist[j]-dist[j-1]||1),lng=coords[j-1][0]+u*(coords[j][0]-coords[j-1][0]),lat=coords[j-1][1]+u*(coords[j][1]-coords[j-1][1]);if(googleMode)vehiclesOnMap[i].setPosition({lat,lng});else vehiclesOnMap[i].setLatLng([lat,lng])});
 $('movement').textContent='Accelerated route replay · '+Math.round(f*100)+'%';
 if(f<1)animation=requestAnimationFrame(tick);else{stopMotion();$('movement').textContent='Route complete · vehicles returned to depot.'}}
 animation=requestAnimationFrame(tick);
};
try{await initMap();await loadExample(true);const request=indexedDB.open('ecoroute-dispatch',1);request.onupgradeneeded=()=>request.result.createObjectStore('runs',{keyPath:'id'});request.onsuccess=()=>{db=request.result;historyList().catch(e=>message(e.message))};request.onerror=()=>message('Browser storage unavailable.');navigate()}catch(e){message(e.message)}

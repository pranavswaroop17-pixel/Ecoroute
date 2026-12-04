import {cp,mkdir,writeFile} from 'node:fs/promises';
await mkdir('dist/vendor',{recursive:true});
await cp('public','dist',{recursive:true});
await cp('node_modules/leaflet/dist','dist/vendor',{recursive:true});
await cp('node_modules/leaflet/LICENSE','dist/vendor/LICENSE');
const config={closureRouter:process.env.CLOSURE_ROUTING_URL||'https://valhalla1.openstreetmap.de',googleKey:process.env.GOOGLE_MAPS_BROWSER_KEY||'',router:(process.env.ROUTING_BASE_URL||'https://router.project-osrm.org').replace(/\/+$/,''),cloudUrl:process.env.SUPABASE_URL||'',anon:process.env.SUPABASE_PUBLISHABLE_KEY||''};
await writeFile('dist/config.js','export const config='+JSON.stringify(config)+';');

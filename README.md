# ECOROUTE · Dispatch Press

A Bengaluru delivery planner with a citywide pannable street map, numbered delivery pins, fleet route optimization, trip history and a CSV impact report.

## Run locally
Use Node.js 22 or later. From the project directory run:
```sh
npm ci
npm test
npm run build
npx serve dist
```
Open the local URL printed by serve. The map and routing services require internet access.

## Deploy on Vercel
Push these files (including package.json at the repository root) to GitHub. Import the repository on Vercel. The included vercel.json sets the build command and dist output directory. Alternatively run npx vercel --prod from this directory after signing in.

## Choose a map and routing service
By default Leaflet displays OpenStreetMap. To display the actual Google Maps basemap, enable Maps JavaScript API in your Google Cloud project, configure billing, and set GOOGLE_MAPS_BROWSER_KEY in Vercel before deploying. Restrict the browser key to the Maps JavaScript API and your site origins. This is a public browser key. Driving routes use OSRM road data with either map.

ROUTING_BASE_URL can point to your own HTTPS OSRM driving service with CORS enabled. The unconfigured default uses the shared public OSRM service, which has no production availability guarantee. Provision your own routing service and a suitable tile provider for sustained commercial volume.

## Database
The application creates an IndexedDB database with a runs object store on first use. Completed dispatches include coordinates, vehicle assignments, geometries, pricing assumptions and calculated totals. They can be restored on the same device.

For managed PostgreSQL storage, create a Supabase project, run database.sql once in the SQL editor, enable anonymous sign-ins and configure SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in Vercel. Redeploy. Each anonymous browser session can access only its own trips under row-level security. Clearing browser data loses access to that anonymous account. Do not use a service-role key.

## Route model
The depot is the first pin. Add up to 24 stops and choose up to eight vehicles. Both baseline and colony plans distribute comparable numbers of deliveries per vehicle. Each tour returns to the depot. The colony tests 1,440 candidate permutations against an asymmetric road-time matrix, retaining booking order if no improvement is found. No labelled training data or model weights are required.

Distance and drive time are returned by the routing provider. Fuel cost and tailpipe emissions are estimates, and faster trips may use more fuel. The planner does not ingest live congestion, delivery windows, vehicle capacities or road-closure feeds. Stop coordinates are sent to the configured routing service when optimizing.

Use the map-click selector to mark road closures, then optimize again. Closure-aware trips use Valhalla's matrix service with excluded road locations. Set CLOSURE_ROUTING_URL to a managed or self-hosted Valhalla endpoint for production. Closure pins are stored with each dispatch.

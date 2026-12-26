# Travel map video

Turn a trip with any number of stops into an animated map video. Videos are made in the visitor's browser, so the server does no rendering.

## Run it

Needs Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. For production, use `npm run build` and `npm start`, or import the repository into Vercel. No settings are required.

## Where things are

| Path | What it does |
| --- | --- |
| `app/api/route/route.ts` | Looks up road routes and caches them |
| `app/api/places/route.ts` | Finds villages and landmarks, and names pins |
| `app/api/tiles/` | Passes on satellite and topographic map images |
| `components/MapPicker.tsx` | The map for pinning a place |
| `components/` | The editor: route list, settings, player, export |
| `hooks/useTrip.ts` | The trip, undo, and saving in the browser |
| `hooks/useRoads.ts` | Fetches road routes, at most one a second |
| `lib/basemap.ts` | Map styles. Add a look here |
| `lib/tiles.ts` | Loads online map images |
| `lib/scene.ts` | Timeline, camera and drawing. Preview and export both use it |
| `lib/vehicles.ts` | Vehicle drawings. Add a mode here and in `lib/types.ts` |
| `lib/export.ts` | Encodes the video with WebCodecs |
| `lib/geo.ts` | Map data, projection and route shapes |
| `public/data/` | Map and city data |

## Before you go live

- **Map services.** Road routes, wider search, street, satellite and topographic maps come from free community services meant for light use. Set `MAP_USER_AGENT` first. For a busy or commercial site, move to paid or self-hosted ones in `.env.local` (see `.env.example`).
- **Street maps in videos.** OpenStreetMap's [tile policy](https://operations.osmfoundation.org/policies/tiles/) bans bulk downloading. Making a video loads the images for every frame, so use a commercial tile provider if people will export many of them.
- **Wider search.** The [default service](https://operations.osmfoundation.org/policies/nominatim/) allows one request a second and no search-as-you-type. The app keeps to that on one server; many server instances each keep their own count.
- **Location.** "My location" needs HTTPS or localhost.
- **Borders.** Natural Earth shows disputed borders by who controls the land, Kashmir included. Check this against the rules where you publish.
- **HTTPS.** Browsers only allow video encoding on HTTPS or localhost.
- **Browsers.** Needs WebCodecs: current Chrome, Edge or Safari. The file is MP4 where the browser can encode H.264, otherwise WebM.

## Data credits

Natural Earth (public domain), Sentinel-2 cloudless 2016 by EOX (CC BY 4.0), OpenTopoMap (CC BY-SA), GeoNames (CC BY 4.0), OpenStreetMap contributors (ODbL). Keep the credits shown in the app and on videos with road routes.
# travel-map

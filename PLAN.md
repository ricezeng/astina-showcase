# Build plan: 1997 Mazda 323 Astina showcase

Status: approved 20 Dec 2026. Build steps 1 (shell), 2 (3D viewer), 3 (Step inside) and 4 (Drive) are done. Next, when you want it: the drift game.

Changed 21 Dec 2026: a detailed 3D model of the car replaces the scan and the low-poly stand-in. A drift game with the same car comes later.

"Measured" numbers come from the real build where it exists, and otherwise from a small throwaway test on this Mac.

## 1. Page structure

One scrolling page. The 3D car, Inside and Drive open full-screen from it.

| # | Section | What visitors see | Until the missing footage arrives |
|---|---|---|---|
| 1 | Hero | Full-screen drone loop, "Sea Cliff Bridge, NSW" tag, small LIVE badge, car name | Ready now |
| 2 | 3D viewer | Orbit, zoom and pan the car. Numbered hotspots open info cards and fly the camera to the part | Ready now |
| 3 | Step inside | Look around 360° from the driver's seat | The cabin of the 3D car |
| 4 | Drive | Coastal road and bridge, chase and driver's-eye cameras, keyboard and touch | Generated engine sound |
| 5 | Story and gallery | Build timeline, then a photo grid with a full-screen viewer | Only dated events are shown |

**Hero.** `DJI_0202` 0:02–0:18 with a one-second crossfade so it loops. Phones get their own portrait cut from the 4K original, which is sharper and smaller than cropping the wide video. A still image shows first. Visitors who have reduced motion or data saver turned on keep the still.

**3D viewer.** The page shows a still of the car and the list of parts. Nothing 3D downloads until someone opens it or is about to, so scrolling on a phone never gets trapped. Hotspots:

| Hotspot | Status | Card text |
|---|---|---|
| Steering wheel | Fitted | NRG RST-006BK with SAAS horn button and boss kit |
| Engine | Fitted | 1.8-litre DOHC 16-valve four-cylinder, plus the figures listed for the car when new |
| Exhaust | Coming soon | Planned: a deeper tone. HKS, Magnaflow or custom mandrel-bent |
| Spoiler | Coming soon | Tall hatch wing and roof spoiler now. Planned: a roof or hatch lip |
| Paint (extra) | Fitted | Repainted to match the factory colour, with light green flecks |

**Step inside.** Drag to look around the modelled cabin from the driver's seat, and pinch or scroll to zoom. Four hotspots turn your head to the steering wheel, gauges, gear lever and seats, with photos of the real ones. A button steps out to the whole car and back in. A 360° photo can replace the modelled cabin with one line in `content.json`; this is tested with a render of the cabin.

**Drive.** A loop of 2.1 km: a cliff road above the sea, a 520 m bridge over the water in the style of Sea Cliff Bridge, and a road back through the bush. All of it is made in the browser, so only the code and a lighter copy of the car (1 MB) are downloaded.
- Keyboard: arrows or WASD, Space for the handbrake, C for the camera, M for sound, R to get back on the road. Touch: slide to steer on the left, pedals on the right.
- Chase camera, or the driver's seat, where the needles move on the car's own gauges: tacho to 8,000 with red from 7,000, speedo to 240, white needles as in your photo.
- Simple arcade handling with an automatic gearbox, so no physics library is needed. From the car's figures: 0–100 km/h in about 11 s, 206 km/h flat out.
- Engine, tyre and wind sounds made in the browser. A recording of the real engine can replace the engine sound.

**Look.** Dark and minimal, with colours from the car: the deep navy of the paint in shade for the background, pale green for anything clickable (after the flecks), tail-light red for the LIVE badge only. One self-hosted font.

## 2. Tech

| Choice | Why |
|---|---|
| **Vite 8**, plain JavaScript, no framework | Small and fast. Other cars only need `content.json` changed |
| **Three.js 0.187** | One 3D engine shared by viewer, interior and drive |
| **GSAP 3.15** with ScrollTrigger | Scroll animation and camera moves |
| **Scripts in `scripts/model/`** | Build the detailed Astina from measurements in your photos. One command rebuilds it when a part of the car changes |
| **sharp** and **ffmpeg-static** | Image and video processing, installed inside the project only |

**One model, several jobs.** The detailed Astina is in the viewer now, and its cabin is for Step inside. A lighter version, about a fifth of the triangles and 1 MB, is for Drive and the drift game. Wheels and steering wheel are separate parts, so they can turn.

## 3. content.json

All text, media, colours and hotspots live in one file. Shortened example:

```json
{
  "site": { "title": "1997 Mazda 323 Astina" },
  "theme": { "background": "#070f1c", "text": "#e8edf3", "accent": "#b9e6b0", "live": "#d0142c" },
  "hero": { "title": ["1997 Mazda", "323 Astina"], "tag": "Sea Cliff Bridge, NSW", "badge": "LIVE", "video": "hero/bridge" },
  "viewer": {
    "model": "models/astina.glb",
    "paint": { "colour": "#0b1a31", "flecks": "#d3ecca" },
    "hotspots": [
      {
        "id": "exhaust",
        "title": "Exhaust",
        "status": "coming-soon",
        "text": "A deeper tone is next: HKS, Magnaflow or a custom mandrel-bent system.",
        "image": "viewer/exhaust",
        "position": [0.36, 0.265, -2.0],
        "facing": [0, 0.1, -1],
        "camera": [1.15, 0.55, -3.75],
        "target": [0.25, 0.38, -1.95]
      }
    ]
  },
  "interior": { "panorama": null },
  "drive": { "model": "models/astina-game.glb", "car": { "power": 92, "torque": 160, "gears": [3.307, 1.833, 1.31, 1.03, 0.795] }, "engineSound": null },
  "story": { "title": "Build story", "events": [{ "date": "1997-11", "title": "Built in Japan" }] },
  "gallery": { "title": "Gallery", "photos": [{ "image": "gallery/wing", "alt": "Close rear view of the hatch wing" }] }
}
```

- **Placing hotspots:** open the site with `?edit`, click the car, and copy the lines it shows.
- **Checking:** the build stops with a clear message if text is missing or a file doesn't exist.
- **Another car:** copy the project, then replace `content.json`, the media and the car model.

## 4. File layout

```
car-showcase/
├─ content.json             all text, media, colours, hotspots
├─ content.schema.json      editor hints and checking rules
├─ index.html
├─ vite.config.js
├─ PLAN.md   README.md
├─ references/              your originals. Read only, never committed (except INVENTORY.md)
├─ scripts/
│  ├─ media.mjs             originals → public/media
│  ├─ media.config.json     which file, cut, crop, rotation, mask
│  ├─ check-content.mjs
│  └─ model/                builds the 3D car
├─ public/
│  ├─ media/                hero, gallery, story, viewer, then interior, audio
│  └─ models/               astina.glb, and astina-game.glb for Drive
└─ src/
   ├─ page.js               builds the HTML from content.json at build time
   ├─ main.js               starts each section's behaviour
   ├─ lib/  styles/  fonts/
   ├─ sections/             one folder each: hero, viewer (with Step inside), story, gallery, then drive
   └─ three/                shared 3D code, downloaded only when a 3D part is opened
      └─ world/             the coast road, land, bridge, sea and sky for Drive
```

## 5. Media rules

- Originals are only ever read. All output goes to `public/media/`.
- GPS, drone serial number and all other metadata are removed from every output file.
- The VIN is masked wherever it shows. `DJI_0195` 2:37–2:41 (family with a small child) is not used.
- Your number plate stays visible. The red Mazda's is blurred because it belongs to someone else.
- iPhone colours are converted so they look right in every browser, and sideways clips are straightened.

## 6. Speed targets

| Item | Target | Measured |
|---|---|---|
| Code on first load | Under 80 KB | 67 KB |
| Hero, wide | Under 8 MB | 4.3 MB WebM, 6.6 MB MP4 |
| Hero, phone | Under 3 MB | 2.0 MB WebM, 2.7 MB MP4 |
| Gallery photo, 1600 px wide | Under 250 KB | Most are under. Two busy ones are up to 400 KB |
| 3D code, when a 3D part opens | Under 150 KB | 183 KB for the 3D car, 194 KB for Drive. Over target: the detailed model needs a loader and an unpacker |
| 3D car | Under 5 MB | 2.7 MB for 360,000 triangles. Drive's lighter copy: 1 MB for 79,000 |
| 360° photo, 4096 px | Under 900 KB | Not taken yet. A render of the cabin: 180 KB |
| Frame rate | 60 fps on this Mac and an iPhone 16 | 60 fps outside and in the seat on this Mac: in a full desktop window at retina resolution, and in a phone-size window with the processor slowed four times. Driving: 60 fps behind the car and in the seat, at desk and retina sizes. Not yet tested on a real phone |

It lowers its resolution by itself on devices that can't keep up.

## 7. Build order

Each step ends with a git commit and a local preview, including an address to open on your iPhone over the same Wi-Fi. I wait for your OK before the next step.

1. **Shell:** project setup, media processing, hero, timeline, gallery
2. **3D viewer:** detailed Astina, hotspots, info cards, edit mode
3. **Step inside:** the modelled cabin, 360° photo support
4. **Drive:** road and bridge, handling, cameras, controls, sound
5. **Later: drift game** with the same car. Not planned in detail yet

## 8. Optional later: a scan

The viewer no longer needs one. If you still want a scan of the real car, for example next to the model:

1. Film the car using the steps in `references/INVENTORY.md`.
2. Work out the camera positions from the frames. This already works on this Mac: 110 drone frames took under two minutes.
3. Train the splat with [Brush](https://github.com/ArthurBrussee/brush), a free open-source app for Apple Silicon. Not tried here, and 8 GB of memory may be a limit. The [Scaniverse](https://apps.apple.com/us/app/id1541433223) iPhone app is the other route.
4. Show it with Spark, which works with current Three.js. It adds about 1 MB of code.

Dark glossy paint scans badly: only 4% of the test points landed on the car.

## 9. Still needed from you

None of this holds up the build.

- Timeline dates: when you bought the car, when it was repainted, when the steering wheel went in. Undated events stay hidden.
- 360° interior photo, an engine recording (Drive uses a made-up sound until then) and exhaust close-up. The 360° photo also shows what's outside the windows, so take it somewhere with nothing private in view.
- A check of the engine figures. They come from listings for the 1.8-litre car. Drive also uses the gear ratios and weight, which are close estimates: change them under `drive.car` if you know the real ones.
- Free disk space: under 5 GB is left on this Mac.

## 10. Risks

| Risk | Plan |
|---|---|
| The 3D car is heavy for older phones | It lowers its resolution automatically. A lighter version of the model is one command away |
| The car changes (exhaust, lip, wheels) | Change that part in `scripts/model/` and rebuild |

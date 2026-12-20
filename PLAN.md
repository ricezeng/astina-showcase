# Build plan: 1997 Mazda 323 Astina showcase

Status: approved 20 Dec 2026. Build step 1 (shell) is done. Next: step 2, the 3D viewer.

"Measured" numbers come from the real build where it exists, and otherwise from a small throwaway test on this Mac.

## 1. Page structure

One scrolling page. Inside and Drive open full-screen from it.

| # | Section | What visitors see | Until the missing footage arrives |
|---|---|---|---|
| 1 | Hero | Full-screen drone loop, "Sea Cliff Bridge, NSW" tag, small LIVE badge, car name | Ready now |
| 2 | 3D viewer | Orbit, zoom and pan the car. Numbered hotspots open info cards and fly the camera to the part | Low-poly Astina instead of the scan |
| 3 | Step inside | Look around 360° from the driver's seat | Low-poly cabin with your real interior photos pinned in place |
| 4 | Drive | Coastal road and bridge, chase and driver's-eye cameras, keyboard and touch | Generated engine sound |
| 5 | Story and gallery | Build timeline, then a photo grid with a full-screen viewer | Only dated events are shown |

**Hero.** `DJI_0202` 0:02–0:18 with a one-second crossfade so it loops. Phones get their own portrait cut from the 4K original, which is sharper and smaller than cropping the wide video. A still image shows first. Visitors who have reduced motion or data saver turned on keep the still.

**3D viewer.** Nothing 3D downloads until someone taps "Explore in 3D", so scrolling on a phone never gets trapped. Hotspots:

| Hotspot | Status | Card text |
|---|---|---|
| Steering wheel | Fitted | NRG RST-006BK with SAAS horn button and boss kit |
| Engine | Fitted | DOHC 16-valve four-cylinder, 5-speed manual, plus listed factory figures |
| Exhaust | Coming soon | Planned: a deeper tone. HKS, Magnaflow or custom mandrel-bent |
| Spoiler | Coming soon | Tall hatch wing and roof spoiler now. Planned: a roof or hatch lip |
| Paint (extra) | Fitted | Repainted to match the factory colour, with light green flecks |

**Step inside.** Drag to look around. When the 360° photo exists, it replaces the low-poly cabin with one line in `content.json`.

**Drive.** A loop of about 2 km: cliff road, then an S-bend bridge over the water based on Sea Cliff Bridge.
- Keyboard: arrows or WASD, C for camera, M for mute. Touch: steer on the left, pedals on the right.
- The dash copies your real gauges: tacho to 8,000, speedo to 240.
- Simple arcade handling with automatic shifting, so no physics library is needed.

**Look.** Dark and minimal, with colours from the car: the deep navy of the paint in shade for the background, pale green for anything clickable (after the flecks), tail-light red for the LIVE badge only. One self-hosted font.

## 2. Tech

| Choice | Why |
|---|---|
| **Vite 8**, plain JavaScript, no framework | Small and fast. Other cars only need `content.json` changed |
| **Three.js 0.187** | One 3D engine shared by viewer, interior and drive |
| **Spark 2.4** for the splat | Last release October 2026, works with current Three.js, reads PLY, SPZ and SOG, and mixes splats with normal 3D objects. gsplat.js has had no release since July 2025 |
| **GSAP 3.15** with ScrollTrigger | Scroll animation and camera moves |
| **Blender** (already installed) | Builds the low-poly Astina from your photos and its real size, by script |
| **sharp** and **ffmpeg-static** | Image and video processing, installed inside the project only |

**One model, four jobs.** The low-poly Astina is the viewer placeholder, the Drive car and the cabin. Once the scan arrives it stays in the viewer, invisible, to catch clicks and hide hotspots that are behind the car. Spark's own click detection is slow on large scans.

## 3. content.json

All text, media, colours and hotspots live in one file. Shortened example:

```json
{
  "site": { "title": "1997 Mazda 323 Astina" },
  "theme": { "background": "#070f1c", "text": "#e8edf3", "accent": "#b9e6b0", "live": "#d0142c" },
  "hero": { "title": ["1997 Mazda", "323 Astina"], "tag": "Sea Cliff Bridge, NSW", "badge": "LIVE", "video": "hero/bridge" },
  "viewer": {
    "model": "models/astina.glb",
    "splat": null,
    "hotspots": [
      {
        "id": "exhaust",
        "title": "Exhaust",
        "status": "coming-soon",
        "text": "Planned: a deeper tone. HKS, Magnaflow or custom mandrel-bent.",
        "image": "hotspots/exhaust",
        "position": [-0.5, 0.25, -2.1],
        "camera": [-1.8, 0.8, -4.0]
      }
    ]
  },
  "interior": { "panorama": null },
  "drive": { "scene": "coastal-bridge", "sounds": null },
  "story": { "title": "Build story", "events": [{ "date": "1997-11", "title": "Built in Japan" }] },
  "gallery": { "title": "Gallery", "photos": [{ "image": "gallery/wing", "alt": "Close rear view of the hatch wing" }] }
}
```

- **Adding the scan:** copy the file to `public/models/`, then set `"splat"` to its path, position, rotation and scale.
- **Placing hotspots:** open the site with `?edit`, click the car, and copy the coordinates it shows. The same mode lines the scan up with the car.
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
│  └─ blender/astina.py     builds the low-poly car and cabin (step 2)
├─ public/
│  ├─ media/                hero, gallery, story, then hotspots, interior, audio
│  └─ models/               astina.glb (step 2), the scan later
└─ src/
   ├─ page.js               builds the HTML from content.json at build time
   ├─ main.js               starts each section's behaviour
   ├─ lib/  styles/  fonts/
   ├─ sections/             one folder each: hero, story, gallery, then viewer, interior, drive
   └─ three/                shared 3D code, downloaded only when a 3D part is opened (step 2)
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
| Code on first load | Under 80 KB | 57 KB |
| Hero, wide | Under 8 MB | 4.3 MB WebM, 6.6 MB MP4 |
| Hero, phone | Under 3 MB | 2.0 MB WebM, 2.7 MB MP4 |
| Gallery photo, 1600 px wide | Under 250 KB | Most are under. Two busy ones are up to 400 KB |
| Three.js, when a 3D part opens | Under 150 KB | 137 KB |
| Spark, only when there is a real scan | About 1 MB | 954 KB |
| Scan file | Under 15 MB, up to 1 million splats | Not yet known |
| Frame rate | 60 fps on this Mac and an iPhone 16 | 60 fps here with a small 28,000-splat test. Not yet tested on a phone |

## 7. Build order

Each step ends with a git commit and a local preview, including an address to open on your iPhone over the same Wi-Fi. I wait for your OK before the next step.

1. **Shell:** project setup, media processing, hero, timeline, gallery
2. **3D viewer:** low-poly Astina, hotspots, info cards, edit mode, splat loading
3. **Step inside:** cabin with pinned photos, 360° photo support
4. **Drive:** road and bridge, handling, cameras, controls, sound

## 8. From footage to scan

1. Film the car using the steps in `references/INVENTORY.md`.
2. I pull the frames and work out the camera positions. This already works on this Mac: 110 drone frames took under two minutes.
3. Train the splat with [Brush](https://github.com/ArthurBrussee/brush), a free open-source app for Apple Silicon. **Not yet tried on this Mac**, and 8 GB of memory may be a limit.
4. Trim the background, compress, and add it to `content.json`.

Backup route: the [Scaniverse](https://apps.apple.com/us/app/id1541433223) iPhone app makes splats on the phone and exports PLY or SPZ, both of which Spark reads.

**Recommended extra for step 2:** train a rough splat from the Bald Hill drone orbit first. It would prove the whole route before you spend time filming, and show whether this Mac can handle the final scan.

## 9. Still needed from you

None of this holds up the build.

- Timeline dates: when you bought the car, when it was repainted, when the steering wheel went in. Undated events stay hidden.
- Exterior scan video, 360° interior photo, engine sound and exhaust close-up.
- Free disk space: about 8 GB is left, and training a scan will need several.

## 10. Risks

| Risk | Plan |
|---|---|
| Dark glossy paint scans badly. Only 4% of the test points landed on the car | Film under overcast sky, close up, with extra passes. The low-poly car stays as the fallback |
| Large scans slow older phones | Limit the splat count, lower the resolution automatically, keep the low-poly car for weak devices |
| Low-poly model doesn't look like your car | You see it at the step 2 preview, before Drive is built on it |

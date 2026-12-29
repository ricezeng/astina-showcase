# Car showcase

A one-page showcase for a single car, currently a 1997 Mazda 323 Astina. Everything on the page comes from `content.json`, so the same site works for another car.

## Run it

Needs Node 22.12 or newer.

```
npm install
npm run dev      # on this computer, reloads as you edit
npm run phone    # builds the site and also serves it to phones on the same Wi-Fi
npm run build    # final site in dist/, ready for any static web host
```

`npm run phone` prints a "Network" address to open on the phone.

## Change the content

Edit `content.json`. VS Code suggests settings as you type.

- **Story events** with an empty `date` stay off the page until you fill it in. Use `1997`, `1997-11` or `1997-11-25`.
- **Planned changes** use `"status": "coming-soon"` in place of a date. They appear on the dashed road ahead of the car.
- **Colours** are under `theme`.
- `npm run check` lists anything missing or misspelled. The build runs the same check.

**Quick facts.** `facts` is the strip after the opening picture: two to six pairs of a label and a few words.

**The menu.** Every section has a link in the menu, with the text in its `nav`, or its `title` without one. The menu sits at the foot of the first screen, stays at the top from there on, and marks the section being read.

## Add photos and videos

1. Put the original in `references/`. Originals are never changed, and git ignores them.
2. Add a line to `scripts/media.config.json`:

   ```json
   { "out": "gallery/new-photo", "from": "IMG_1234.HEIC" }
   ```

3. Run `npm run media`. HEIC photos need a Mac.
4. Use the name `gallery/new-photo` in `content.json`, with an `alt` text that describes the photo.

Options for images. Boxes are `[left, top, right, bottom]` as fractions of the upright photo, so `[0, 0, 1, 0.5]` is the top half.

| Option | Does |
|---|---|
| `crop` | Keeps only this box |
| `hide` | Blurs out a list of boxes, such as number plates. This can't be undone by a visitor |
| `turn` | Straightens by this many degrees, before cropping and hiding |
| `at` | Takes a still from a video at this second |
| `share` | Also makes the picture shown in link previews |
| `widths` | The widths to make, in pixels, in place of 480, 800, 1200 and 1600 |
| `quality` | How finely the picture is saved, up to 100. 78 if left out |
| `maxKB` | Size limit for the largest width, 250 if left out. Smaller widths get a share by area. To fit, the quality goes down to 60 at the least |

All processed files have their metadata removed, including GPS position.

## The 3D car

Everything about it is under `viewer` in `content.json`: the info cards, the paint (`paint`), the text on the number plates (`plate`) and the names on the side of the tyres (`tyre`).

**Place a hotspot.** Run `npm run dev`, add `?edit` to the address and open the 3D car. Click the spot on the car, turn it to the view you want, and copy the lines into the hotspot.

| Setting | Does |
|---|---|
| `position`, `facing` | Where the pin sits and which way it points. It hides when it faces away |
| `camera`, `target` | Where the camera flies to, and what it looks at |
| `via` | A point to fly through on the way, such as the driver's window |
| `lens` | Angle of view in degrees. Use about 50 in tight places such as the cabin |

**Renew the still.** It shows on the page until the 3D car has loaded. After changing the paint, plate, place, starting view or model, save both stills in `?edit`. They are called `poster-wide.jpg` and `poster-tall.jpg`. Move them to `scripts/model/` and run `npm run media`.

**Use another model.** Put a `.glb` in `public/models/` and set `model`. It needs sizes in metres, the front facing +Z and the road at height 0. Materials with a name from `src/three/materials.js`, such as `paint`, get that finish. All others keep their own look. `phoneModel` is optional: a lighter copy that phones load instead.

**The place.** The car stands in a real place: a 360° photo that is also the only light on it, so what you see behind the car is what shows in its paint and windows. If the sun shines in the photo, it is taken out and becomes a lamp of its own, which casts sharp shadows on the car, on the ground and into the cabin.

| Setting in `place` | Does |
|---|---|
| `image` | One of the `places` in `scripts/media.config.json` |
| `turn` | Turns the place round the car, in degrees. This sets what is behind the car and which side the light comes from |
| `brightness` | How bright the picture is. 1 is as photographed |

**Use another place.**

1. Pick a 360° photo saved as a Radiance `.hdr` file, 4,096 pixels wide or more. [Poly Haven](https://polyhaven.com/hdris) has hundreds that are free for any use. Flat, open ground works best. Sun with a few clouds gives the liveliest paint, and an evenly grey sky the dullest. A normal 360° JPG won't do: it doesn't hold how much brighter the sky is than the ground, and the car would look flat.
2. Add it under `places` in `scripts/media.config.json`. `download` is the web address of the file. For a photo of your own, use `from` and put it in `references/`:

   ```json
   { "out": "place/my-place", "from": "my-place.hdr" }
   ```

3. Run `npm run media`, set `"image": "place/my-place"`, and try values for `turn` and `brightness`.
4. Renew the stills, inside the car too.

These options make it look right up close. Directions are in degrees from the left edge of the photo, heights in degrees above the horizon.

| Option | Does |
|---|---|
| `height` | How high the camera stood, in metres. 1.6 if left out |
| `tidy` | Paints things out, such as a bin or a parked car: the outline (`area`), and how far to the side to copy the filling from (`from`) |
| `edge` | How far the flat ground reaches, how far away the things behind it are, and how high the land has risen there, all the way round |
| `front` | One thing that stands closer than the rest, such as a tree |
| `grain` | A clean spot of ground near the camera. It gives all the ground its detail up close |

`scripts/place.mjs` explains each of them in full, and the place used now is an example of all of them.

**Moving and still.** While the view moves, it is drawn with fewer pixels, so that it stays smooth. Once it stops, it is drawn 24 more times in full size (12 on phones), each shifted by a fraction of a pixel, and the pictures are averaged. That smooths edges, thin lines and the flecks in the paint. The stills saved in `?edit` are made the same way.

How this car was built, and how to change it: `scripts/model/README.md`.

## Step inside

The view from the driver's seat, under `interior` in `content.json`. It uses the cabin of the 3D car, so it needs `viewer` too. Visitors drag to look around and pinch or scroll to zoom. A button on the stage steps in and out of the car.

| Setting | Does |
|---|---|
| `eye` | Where the driver's eyes are |
| `look` | What the driver looks at first |
| `hotspots` | The parts to point out. `position` is where the pin sits, `target` what the driver looks at if that isn't the pin, `lens` the angle of view |
| `panorama` | A 360° photo shown in place of the modelled cabin, or `null` |

**Place a hotspot.** As for the outside: open the cabin with `?edit`, click the part, look at it the way you want, and copy the lines.

**Renew the still.** Save both stills in `?edit` while in the seat. They are called `poster-inside-wide.jpg` and `poster-inside-tall.jpg`. Move them to `scripts/model/` and run `npm run media`.

**Add a 360° photo.**

1. Take it from the driver's seat at head height, with the front of the camera towards the windscreen. Everything outside the windows shows too: take it where that's fine, or blur it with `hide`.
2. Put it in `references/` and add a line to `scripts/media.config.json`. It is large, so it gets its own sizes:

   ```json
   { "out": "interior/seat-360", "from": "seat-360.jpg", "widths": [2048, 4096], "maxKB": 900 }
   ```

3. Run `npm run media` and set `"panorama": { "image": "interior/seat-360" }`.
4. If the middle of the photo isn't straight ahead, add `"turn"`: how many degrees to the right of straight ahead it faces. 90 if it shows the right-hand door, -90 for the left.

The photo must be equirectangular, twice as wide as it is high, as 360° cameras save it. It fades in over the modelled cabin once it has loaded, and the pins stay on it. `?edit` can also save a 360° render of the modelled cabin (`seat-360.jpg`) to try this out.

## The engine in 3D

The 1.8-litre engine and its gearbox on a stand, under `engine` in `content.json`. It opens on a stage of its own, in the same place and light as the car, and works like the 3D car: drag to turn, pinch or scroll to zoom, tap a number or a part in the list.

**Running it.** Start it turns it over on the starter until it runs, with the sound Drive makes for the car. Hold to rev opens the throttle while it is held, with a finger, the mouse, or Space or Enter on the button. The pulleys turn, and the engine rocks on its pads as it revs. The engine itself is worked out in `src/sections/viewer/engine.js`: its idle, the rev limiter, and how it slows down when switched off.

**Inside it.** See inside cuts it open down the middle. What is inside is a model of its own, downloaded only then, with numbered parts of its own. The pistons, rods, crankshaft, camshafts and valves move with the engine, slowed down 25 times, and so do the timing belt, running round its pulleys, and the distributor's rotor, under a clear cap, with a spark at each contact as it passes. The gas in each cylinder shows its four strokes: fresh air and fuel coming in blue and squeezed thicker, the flame spreading from the plug as it fires, 10° before the top as at idle, the burnt gas orange and cooling as it pushes the piston down, then grey as it is pushed out. When it isn't running a motor turns it slowly, as on a show stand, unless the visitor's device asks for less movement.

**Turning it by hand.** Cut open and switched off, a panel beside it has a chart of the four strokes in each cylinder over the two turns of the crankshaft they take, with a line for where it is now and a mark where each plug fires. Dragging along the chart turns the engine, and so does dragging the crankshaft's pulley round. The arrows turn it on a stroke or back, half a turn of the crankshaft, and the middle button lets the motor turn it, or stops it. A numbered tag over each cylinder is the colour of its stroke; tapping one, or a row's number, has the words under the chart follow that cylinder, with what happens in its stroke. The chart is a slider for the keyboard: the arrows turn it 5°, Page Up and Page Down a stroke, and 1 to 4 pick the cylinder to follow. While it runs the chart only follows it. The gas is worked out in `src/sections/viewer/gas.js`, the belt in `belt.js`, and the panel in `hand.js`.

**Taking it apart.** Take it apart, on the whole engine or cut open, switches it off, lifts it off its stand as a crane would, and takes it apart in the order of the workshop manual: 14 steps, from the drive belts to the crankshaft. Then the gearbox comes apart in five more, in the order of its own overhaul manual: the end cover and fifth gear; the gear case; the shafts, shift forks and differential, lifted out of the clutch housing together; the differential; and the shift forks, the reverse idler, and the gears off their shafts. 114 parts in all. The arrows go a step on or back, and All of it takes the rest apart, one step after another. The camera goes round to each step's parts, and they are named on the picture; tapping a name or a part opens a card about it, with sizes and tightening torques from the manual. Put it back puts it all back together, down on its stand. The engine in pieces is a model of its own, downloaded only when it is first taken apart. How each part comes off is in the model, from `scripts/model/engine/parts/pieces.mjs`, which also checks that no part goes through another on the way. When the visitor's device asks for less movement, each step happens at once.

**Any part on its own.** Taken apart, Parts opens a list of its 56 parts by system: the block, crankshaft and pistons; the head, camshafts and valves; the timing belt; intake, fuel and exhaust; ignition; oil; the belts and what they drive; the flywheel, clutch and gearbox; and inside the gearbox, its shafts, gears, synchromesh, bearings, shift forks, reverse idler and differential. Choosing one shows it on its own, without the rest of the engine or its stand, with its card beside it. It can be turned all the way round, and the wheel or a pinch zooms in where the pointer is. The arrows under it go to the part before or after it in the list. A part made of many small things, such as the sixteen valve springs, opens close up on the nearest of them, with the rest going away behind. Back to the engine, or Escape, goes back to the step it was at. Each piece's soft shading, taken apart, is worked out with nothing else round it, so that it looks right on its own.

**The gearbox at work.** One tap on Gearbox, in the list on the page, on its number on the engine, or among the moving parts when it is cut open, shows the clutch, the shafts and gears, the shift forks and the differential put together without their case, and working. It changes up through the five gears by itself, and round again, until someone picks a gear on the panel, or with the keys 1 to 5, R and N. It changes as it does in the car: the clutch lets go, a fork slides one sleeve out, the brass ring brings the next gear to the same speed, the sleeve slides over and locks it, and the clutch takes up again. Reverse waits until the wheels have stopped, then the idler slides in, and the camera goes round to that side. Everything turns at the ratios of its teeth, with the engine at 20 rpm, and the parts the power goes through are lit. Under Clutch, steering and ratio on the panel, Hold the clutch down lifts the pressure plate off the disc, about four times as far as in the car, so that it shows. The slider steers: the outer wheel turns faster and the inner one slower, up to a quarter at full lock, which is more than in the car. The clutch's cover is left off, and the drive shafts are short ends with a hub, to show each wheel turn. When the visitor's device asks for less movement, nothing turns until the play button is pressed, and gears change at once. A numbered part opens it, in place of a card, with `"shows": "gears"` in `content.json`. It is worked out in `src/sections/viewer/gearbox.js`; what each part does is in the model, and the words are under `engine.apart.gearbox` in `content.json`.

**What it is.** The Astina's engine is Mazda's BP: 1,839 cc, four cylinders of 83 mm bore and 85 mm stroke, two camshafts driven by a toothed belt, and 16 valves with hydraulic tappets. In the Astina it makes 92 kW at 6,000 rpm and 160 Nm at 4,000 rpm, with a compression ratio of 9 to 1. This is the plainer BP of the 323 and Lantis, not the MX-5's: a pressed-steel sump, a cast crankshaft and milder camshafts. Sources: [Mazda B engine](https://en.wikipedia.org/wiki/Mazda_B_engine) on Wikipedia, the [1997 Astina on Carsales](https://www.carsales.com.au/research/mazda/323/1997/astina/233f2070-c7ad-4469-8a43-21430bb9b236/), and Mazda's workshop manual for the BP for the sizes and torques on the cards.

| Setting | Does |
|---|---|
| `model`, `phoneModel` | The engine, and its lighter copy for phones |
| `controls` | The words on its buttons: `start`, `stop` and `rev`, `inside` and `outside` to cut it open and close it up, `apart` and `together` to take it apart and put it back, `back`, `next` and `all` for its steps, `parts` to open the list of its parts, `whole` to go back to the engine from a part on its own, and `previousPart` and `nextPart` for the arrows under it |
| `place` | Where it stands, as for the car |
| `view` | Where the camera starts and what it looks at |
| `hotspots` | The parts, with the same settings as the car's |
| `inside` | The engine cut open: its `model` and `phoneModel`, `alt`, the `hint` shown until it is touched, the `slow` note shown while it runs, its `view` and its own `hotspots`. Then `hand`, the words for turning it by hand: the panel's `title`, what the `chart` shows (for screen readers), `how` to turn it, the word `cylinder` before each number, `back` and `on` for the arrows, `motor` for the middle button, `running` (shown instead of how while it runs), and for each of the `strokes`, `intake`, `compression`, `power` and `exhaust`, its `name` and the `text` saying what happens in it. Leave `hand` out for no panel, or `inside` out for an engine without a cutaway. |
| `apart` | The engine taken apart: its `model` and `phoneModel`, `alt`, the `hint` shown until it is touched, `ready` (shown while it is lifted off its stand, still whole), `count` (which step it is, with `{step}` and `{steps}` filled in), a `title` for each of its `steps`, and a card for each of its `parts`: `id` (the piece's name in the model), `title`, `text` and `specs`. Then the list of parts: its heading, `list`; its `systems`, each a `title` and the ids of its `parts`, in the order to show them; and for a part on its own, the `alone` hint and `aloneAlt`, with `{part}` filled in. `npm run check` makes sure that the model has as many steps as there are titles, that every piece in it has a card, and that every part is in one system. Leave it out for no button to take it apart. |

**Place a hotspot** and **renew the still** as for the car: open the engine with `?edit`, then move `poster-wide.jpg` and `poster-tall.jpg` to `scripts/model/engine/` and run `npm run media`.

How the engine was built, and how to change it: the engine section of `scripts/model/README.md`. Leave out `engine` in `content.json` to drop the section.

## Drive

The car on 2.5 × 3 km of made-up coast in the style of the Illawarra, under `drive` in `content.json`: a cliff road and a long bridge in the style of Sea Cliff Bridge, a beach with a gravel car park, a small seaside town of a few streets, a road that zigzags up the escarpment to a lookout, and a forest road along the top, 15 km of road in all. It uses the paint and number plate in `viewer`, so it needs `viewer` too. The shapes of the roads, land, houses, bridge and plants, and all the sounds, are made in the browser. The sky, the surfaces of the rock, bush, grass, sand, gravel, road and concrete, and the leaves of the plants are free photos in `public/media/coast/`, the folder named by `drive.coast`, made by `npm run media`: 3.7 MB on a computer and 0.9 MB on a phone. The sky comes with the car when Drive is opened, and the surfaces and leaves once the car is there, so that driving can start sooner; they fade in as they come. The sun shines from where it is in the photo, turned to stand over the sea. Leave `coast` out and the coast is drawn in plain colours under a plain sky.

| Setting | Does |
|---|---|
| `model` | A lighter copy of the 3D car, for speed: `models/astina-light.glb` |
| `eye` | Where the driver's eyes are, for the view from the seat |
| `keys`, `touch` | How to drive, folded away on the page under `controls` in `labels` |
| `hint` | The same in one short line for each, shown in the drive itself. Leave it out to show `keys` and `touch` there too |
| `places` | The names of the places the map can take the car to: `bridge`, `town`, `beach` and `lookout`. Leave it out for no map. They go on the brown signs to the beach and the lookout too |
| `streets` | The names on the town's street signs, by road: `ring`, `avenue`, `street1`, `street2` and `street3`. Leave a road out and its corners have no name for it |
| `mods` | What can be fitted: see Mods below. Leave it out for none |
| `car` | The handling: `mass` in kg, `power` in kW at `powerRpm`, `torque` in Nm at `torqueRpm`, `redline`, the `gears` ratios and the `final` drive ratio. Any left out are the Astina's |
| `gauges` | The highest marks on the dials on the screen, and where the red starts on the rev counter |
| `engineSound` | A recording of the engine, or `null` for the made-up sound |

**Driving.** Arrow keys or WASD; Space is the handbrake, C changes the camera, M turns the sound on or off, R puts the car back on the nearest road, and N opens the map. Holding the brake at a stop selects reverse. On a phone or tablet, slide a finger sideways on the left half of the screen to steer; the pedals are on the right. In the driver's seat the needles move on the car's own gauges.

**On its springs.** Each wheel follows the ground on its own spring and damper, with a rubber bump stop at the top of its travel, and each tyre is a stiff spring too. So the nose dips under braking and lifts as the car pulls away, the body leans in bends and bumps up kerbs, and over a crest the wheels can leave the ground and the car lands on its springs. Each tyre grips with the weight on it, so a light wheel grips less, and one in the air not at all. How soft the springs and dampers are, the bump stops and how much each wheel weighs are at the top of `src/sections/drive/handling.js`, with the power, gearing and weight in `CAR` below them.

**Off the road.** The car can go anywhere that isn't too steep. Grass, dirt and sand grip less than the road, and trees, houses, poles, barriers and fences stop it. It can't climb the cliffs, and driving into the sea puts it back on the nearest road. Only the land round the car is built: in squares, finer near the car and coarser further off, made in the background by up to two workers, so the frame rate holds as it fills in. The trees and bushes are worked out in 128 m squares the same way, and drawn within 270 m and 140 m of the camera (210 m and 100 m on a phone); the grass and the ferns underfoot in 32 m squares, within 45 m (28 m). The roads are laid out in `src/three/world/network.js`, the shape of the land is in `land.js` and `escarpment.js`, the squares in `tile.js`, `terrain.js`, `builder.js` and `tile-worker.js`, the plants in `growth.js` and `plants.js`, the town in `town.js` and the files it names, the road signs in `signs.js`, and what the car can hit in `obstacles.js`.

**Light and shade.** The sun is low, early in the morning, so everything casts a long shadow. Near the car the shadows are sharp: the sun's own shadow covers 14 m round it. Further off, the cliffs, hills, trees, bridge and houses cast coarser shadows from a second sun, over 600 m (420 m on a phone), mostly ahead of the camera. These are drawn again only as the camera moves on, or when the land or the trees round it change, and are cast by whatever is on `FAR_SHADOW` in `src/three/layers.js`. The haze thickens with distance. The car's paint and glass mirror the coast round it: a camera in the middle of the car looks six ways, one of them each frame, at the land, roads, bridge, houses, sea and sky, which are on `REFLECTED` (the trees are left out, for speed). The far shadows are made in `src/three/world/shade.js` and the mirror in `reflect.js`.

**The ground.** The road is a photo of asphalt, darker and smoother where the wheels run, with its lines painted on and worn. Where the land is gentle, its photos (bush, grass, sand and gravel) are laid on in overlapping hexagons, each shifted by its own random amount and blended where they meet (after Mikkelsen, 2022), so that they show no repeats however far they reach. Where it is steep it is sandstone in layers, laid on from the sides. Near the camera the bush turns to grass. Bare dirt shows where the tyres find it (the same patches as `groundAt` in `land.js`), and the verges and car parks are gravel. The land's surfaces are in `src/three/world/cover.js` and the road's in `roadway.js`.

**The plants.** Tall forest gums with pale trunks and high, open crowns cover the escarpment and the forest on top, and shorter, crooked gums the hills by the sea. Rainforest fills the gullies of the escarpment and runs along its foot, dark and dense, with tree ferns among it and ferns thick on the ground under it. Scrub grows in the gaps, and grass along the roads and in the open. Their leaves are photos: single leaves, fronds and tufts of grass cut from one sheet, which the browser puts together into hanging sprays of gum leaves, glossy rainforest leaves, scrub, fronds and clumps of grass, in a worker so that driving doesn't stop while it does. Until the sheet has come the trees wear drawn leaves, and the ferns and grass wait. The trees bend in gusts of wind and their leaves flutter, and the sun glows through leaves seen against it. Each kind comes in two or three shapes, drawn in full near the camera and in fewer pieces further off and in the far shadows, and they shrink away towards the edge of where they are drawn rather than vanish. The shapes are made in `src/three/world/species.js`, the bark, leaves and wind in `foliage.js`, the sprays in `leaf-art.js` and `leaf-worker.js`, and where each kind grows in `growth.js`. The sheet is made by `scripts/plants.mjs` from the pieces listed under `sprites` in `scripts/media.config.json`.

**The sea.** The swell comes in from the south-east, about a metre high, a wave every 11 seconds. Out at sea its crests are straight. In the shallows it slows, so they bend round to meet the shore and bunch up, and each wave grows until it is about four fifths as high as the water is deep. Then it breaks and rolls in as white water, leaving a lace of foam behind it that thins out. When each crest gets to each place is worked out from the depth of the water, as light's path would be (the fast sweeping method, Zhao 2005), into two maps of the sea bed: a fine one along the coast that can be driven, and a coarse one beyond. They also hold how deep the water is, how far it is to the shore, which way the waves go and where the bottom is rock. The workers make them once the land round the start is built, so they don't hold up the start; until then the sea is calm. Through shallow water the sand shows, turquoise under a metre or two, with the light that the waves focus playing over it; over rock the bottom is dark with weed. Red light goes first in water, then green, so deep water is blue. Each wave runs up the beach as a thin sheet edged with foam and slides back, leaving the sand wet and shining, and splashes higher up the rocks. The sea washes white round the rocks, the foot of the cliffs and the bridge's piers, and what the rocks churn up drifts away in streaks. The surface mirrors the sky, more so at a glancing angle. The breeze's ripples on it come from the mix of wave sizes a light wind raises (after Tessendorf, 2001). The surface itself stays flat: the waves are in its shading only. The sea is in `src/three/world/sea.js`, the maps in `seabed.js` and `swell.js`, and the patterns of its foam and ripples, made in the browser, in `foam.js` and `ripples.js`. The swash on the sand is in `cover.js`.

**The town.** Its streets are laid out in lots about 15 m wide, as deep as the streets round them let them be, each with a house set back behind its front garden and a driveway down one side. The houses are brick, weatherboard, fibro or rendered, of one storey or two, under terracotta or concrete tiles, ribbed steel in Colorbond's colours or old corrugated iron, hipped or gabled, with fascias and gutters, downpipes, chimneys and solar panels on some. The brick ones may have a wing toward the street and a garage, the others a carport; the older weatherboard and fibro ones stand on piers behind lattice, often with a verandah across the front. Windows are set in each storey, with frames, sills and curtains, and each has a front door. The bricks, boards, sheets, tiles and ribs are drawn by the graphics card, thinning out evenly far off rather than shimmering. Each garden has a concrete driveway, or two strips of it at some older houses, a path to the door, a low brick wall, a picket fence or a hedge along the front of some, steel or timber paling fences down the sides and across the back, beds of mulch with shrubs by the house, a tree or two, a letterbox, and out the back a rotary clothes line and at some a shed; the bins are out at a few. The streets have a concrete gutter and a roll-top kerb, a nature strip of grass, a footpath with its joints, a concrete crossing where each driveway comes out, and here and there a drain with its grate and lintel; at a corner, the kerbs, strips and footpaths of the two streets meet on the diagonal. The lawns are mown grass, with dry patches. Timber power poles stand in the nature strips, with cross-arms and insulators, a street light on every other one and a transformer on some, and their lines sag from pole to pole and down to each house. At each corner a give way sign carries the streets' names on blades; stop signs stand where the roads come out onto the coast road, 50 km/h signs on the way into town and 80 on the way out, a warning before each bend in the roads beyond, with how fast to take it, and brown signs to the beach and the lookout. All of it is worked out from the roads, so it follows them if they change, and built a piece at a time while the land round the start is built, so it doesn't hold up the start; the graphics card is set up for it once the drive is showing, as the town is out of sight from the start. The lots are laid out in `src/three/world/lots.js`, the houses drawn in `houses.js`, the gardens in `gardens.js`, the streets' edges in `streets.js`, the poles and lines in `poles.js`, the signs in `signs.js`, and the gardens' plants with the others in `growth.js`. The houses, fences, walls, poles and sign posts stop the car.

**The map.** A small map in the corner turns with the car. Click or tap it, or press N, to see the whole coast, with buttons that take the car to the bridge, the town, the beach or the lookout; Esc closes it. Their names are under `drive.places` in `content.json`, and where they are is `PLACES` in `network.js`. The map is drawn in `src/sections/drive/map.js`.

**Gearbox.** The spanner on the screen, or G, opens a panel with three gearboxes. Automatic shifts by itself. Manual shifts with E and Q, with 1 to 5, or with the + and − buttons; the clutch works by itself. Manual with clutch needs X, or the clutch button, held to change gear and to pull away; let go too soon and the engine stalls. The choice is kept in the browser for the next visit. The engine, clutch and gears are worked out in `drivetrain.js`.

**Mods.** The same panel fits the mods listed under `mods` in `content.json`, each with a `title`, a `text` and an `id`:

| `id` | What it does | Its figure |
|---|---|---|
| `turbo` | More torque once it spools up, with a whistle and a blow-off valve | `torque`: how much it adds, 1 doubles it |
| `twin` | Two wide exhaust tips, a louder and deeper sound, flames when you lift off, and a boost with Shift that recharges | `thrust`: how hard the boost pushes, in m/s² |
| `tyres` | More grip | `grip`: 1 is the car's own |

**The robot.** T, or the Transform button, turns the car into a robot made of its own panels. The first time, it stands up on the coast and stamps, and the coast gives way to a ruined city of metal. WASD runs, the mouse or the arrow keys look round (click once and the page keeps the mouse; Esc lets it go), Shift skates on its wheels, and Space jumps; held, it flies for a moment. T folds it back into the car, even on the move, and back into the robot. Back to the road returns to the coast. On a phone the left thumb runs and the right one looks, with buttons to jump and skate. The city is built in the background once Drive has been open for 6 seconds, unless the browser asks to save data; if T comes first, the page says it's getting ready. The robot is in `src/sections/drive/robot/` and the city in `src/sections/drive/battle/`. Its settings are under `drive.robot` in `content.json`:

| Setting | Does |
|---|---|
| `pictures` | The folder in `public/media/` with the city's sky and surfaces. `npm run media` makes it from the free files listed under `skies` and `surfaces` in `scripts/media.config.json` |
| `hint` | How to move the robot, in one short line for keys and one for touch |
| `wings` | The hints for the car in the city: `hint` for taking off, `flying` for flying, each with a line for keys and one for touch |

**The fight.** Machines hold the city: hovering gun drones (hornets), two-legged walkers with twin cannons (striders), crawlers that run at you in packs and blow up, gunships that circle high with a gun and rockets and come down in flames, and, once you have destroyed 14, a titan: a walker two and a half times as big, with heavy shells. They come from out of sight, keep their distance (all but the crawlers) and fire when they can see you. More come as you destroy them. The robot fires with the left mouse button or F, at the sight in the middle of the screen; the right button holds its arms up and brings the camera in over its shoulder. It has three weapons, changed with the mouse wheel, Q and E, or 1 to 3: a rotary machine gun under each forearm that spins up as it fires; missiles from its shoulders, which lock on to up to four machines near the sight (the bigger ones take more than one) and home in on them; and a grenade launcher. The nuke fills as time passes and machines fall; once it is ready, a tap of fire with the launcher is still a grenade, but holding fire charges the nuke, which climbs over the roofs and comes down at least 90 m away, destroys every machine within 135 m and damages them out to 250 m. On a phone, hold Fire: the thumb on it still turns the view, and a machine close to the sight is aimed at; the button beside it changes weapons. The armour bar comes back after a few seconds without a hit; if it runs out, the robot is out of action for 2.2 seconds while it repairs. The car can be hit too, and runs crawlers down. The display also counts the machines destroyed, and shows the weapon in hand, the missiles' locks and the nuke. The machines are in `battle/foes.js`, with how many there are, how tough and how fast at the top, and their shapes in `battle/shapes.js`; the weapons are in `battle/arsenal.js` and the nuke in `battle/nuke.js`, each with its numbers at the top; the shots are in `battle/shots.js` and the explosions in `battle/blasts.js`.

**The wings.** In the city, as the car, V or the plane button unfolds wings from under the sills: on each side three pieces slide out one after another, with a jet over the wing root, a rotary gun under it, two missiles on pylons, and a winglet that flips up last. Once they are out the car takes off, as fast as it was going. It flies where you look: the mouse or the arrow keys (on a phone, the right thumb) turn it and make it climb or dive, and it banks into its turns. W and S set the speed, A and D turn, Shift boosts and Space rolls. It fires its guns and missiles as the robot does, and the missiles leave the wings and come back as they reload. With the launcher it drops grenades, or the nuke when it is ready (hold fire), and a dashed ring shows where they will come down; the camera turns for a moment to watch the nuke go off. V again glides down to the street, where the car drives on and the wings fold away. Walls and roofs knock it back and damage it, and near the edge of the city it turns back in. T in the air drops the robot out of it, and Back to the road lands at once. The drones and gunships follow it up, and the walkers aim high. In the city the gearbox and mods aren't offered; the wings take their place. The wings are in `battle/wings.js`, with how fast it flies, turns and climbs in `AIR` at the top.

**The lighter car.** Drive uses the same lighter copy as phones: 258,000 triangles in 2.2 MB instead of 403,000 in 3 MB. To make it again after changing the model, see `scripts/model/README.md`.

**The car's shadow.** It is cast by plain copies of the car's shapes, one for the body and one for each part that turns (the wheels, the front brakes, the steering wheel), which only the sun sees (`SUN_ONLY` in `src/three/layers.js`): 9 draws instead of one for each of 170 parts, for the same shadow. Nothing has to be set for another model. A part whose material is cut out by its texture, or that is hidden at times (the stock exhaust, when the twin muffler is on), casts its own shadow. The copies are made by `castShadows` in `src/sections/drive/rig.js`.

**Lamps.** At the back of the car, glass with the material name `red` lights up when you brake, and `revlens` when you reverse, each with a glow round it. Nothing has to be set for another model that uses these names.

**Renew the stills.** Run `npm run dev`, open Drive, and type `driving.saveStills()` in the browser's console. It saves `poster-drive-wide.png` and `poster-drive-tall.png`. Move them to `scripts/model/` and run `npm run media`.

**Sound.** Every sound is worked out in the browser, in `src/sections/drive/sound/`. The engine is modelled on the real thing: each cylinder lets out pulses of gas, which travel through the pipes and boxes of the exhaust. Change the lengths and diameters in `EXHAUSTS` in `synth.js` and it sounds different. The mods have their own sounds, made only when they are fitted. How loud each group of sounds is, from outside and from the seat, is at the top of `player.js`.

The robot and the battle have their own sounds, in `machines.js`, made in the background while the battle is built: steps, jets, wheels and motors, the change of shape, the wings sliding out and in, the flying car's jets, the rotary guns and their barrels, missiles, grenades, the locks, the nuke charging, going off and its shock wave, the machines' guns and cannons, explosions, drones and gunships, and the wind through the ruins. `fight.js` decides what plays and from where. Sound is heard from the camera, so a blast far off comes late (sound covers 343 m a second), quieter and duller, from its side of the screen, and in the city the walls send back an echo. How loud each kind of blast is, and how far off it is still at full strength, is in `BLASTS` at the top of `fight.js`.

**Use a recording of the engine.** Record it running at steady revs, say 3,000 rpm, for a few seconds, and cut a piece that loops without a click. Save it as MP3, which every browser plays, in `public/sounds/`, and set `"engineSound": { "file": "sounds/engine.mp3", "rpm": 3000 }`. It plays faster or slower to follow the revs, in place of the exhaust. The engine bay, tyres, wind and all other sounds stay.

**Change the roads.** They are listed in `PLAN` in `src/three/world/network.js`: the points each passes through and what each stretch is (cliff, bridge, bush, forest or town), with its width and the roads it joins at its ends. Where a road joins another it lies on that road up to its edge, and near it tilts from side to side to meet the edge, so the two meet without a step. The land, bridge, barriers, trees and map follow from them.

## Use it for another car

1. Copy the project and empty `references/` and `public/media/`.
2. Add the new photos and videos, then rewrite `scripts/media.config.json` and `content.json`.
3. Put a 3D model of the car in `public/models/`.
4. Run `npm run media`, then `npm run dev`.

Leave out `facts`, `viewer`, `interior`, `engine`, `drive`, `story` or `gallery` in `content.json` to drop that section. `interior` and `drive` need `viewer`, as they use the same 3D car.

## Where things are

```
content.json            text, media, colours
content.schema.json     the rules content.json is checked against
scripts/                media processing and the content check
scripts/model/          builds the 3D car
scripts/model/engine/   builds the 3D engine
public/media/           processed photos and videos (made by npm run media)
public/models/          the 3D car and engine, and their lighter copies for phones (the car's is also Drive's)
scripts/downloads/      free 360° photos and surfaces, downloaded by npm run media, kept out of git
src/page.js             builds the HTML from content.json
src/sections/           one folder per section: template, behaviour, styles
src/three/              3D code, downloaded only when the 3D car, the engine or Drive is opened
src/three/world/        the coast for Drive: roads, land, town, plants, bridge, sea and sky, built round the car as it goes
src/lib/                shared helpers
references/             originals, kept out of git
```

The font is Archivo, under the SIL Open Font License (`src/fonts/OFL.txt`). The place the car stands in is Derelict Airfield 01 by Alexander Scholten, from Poly Haven, under CC0. The robot's city has the sky Belfast Sunset (Pure Sky) by Greg Zaal, Dimitrios Savva and Jarod Guest, and the surfaces Rusty Metal 04 and Concrete Debris by Amal Kumar and Metal Plate 02 by Rob Tuytel, all from Poly Haven under CC0. The coast in Drive has the sky Table Mountain 1 (Pure Sky) by Greg Zaal and Jarod Guest, and the surfaces Rock Face 03 by Dario Barresi and Rico Cilliers, Rocky Terrain 02 and Rocky Trail by Amal Kumar, and Grass Path 2, Coast Sand 01, Asphalt 02 and Concrete Floor 02 by Rob Tuytel; its leaves, fronds and grass come from Island Tree 01 and Fern 02 by Rob Tuytel and Rico Cilliers, and Shrub 04 and Grass Bermuda 01 by Rico Cilliers; all also from Poly Haven under CC0.

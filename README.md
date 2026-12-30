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

**Quick facts.** `facts` is the strip after the opening picture: two to six pairs of a label and a few words. The digits in them roll up to their number.

**The menu.** Every section has a link in the menu, with the text in its `nav`, or its `title` without one. The menu sits at the foot of the first screen, stays at the top from there on, and marks the section being read.

**What moves.** Headings and words rise into place when they are scrolled to, and photos are dim until a line of light has gone across them (`src/lib/appear.js`). Visitors whose device asks for less movement have everything in place from the start.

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

**The frame on the opening video** stays on the car as it drives, and a tap on it opens the 3D car. `follow` in `media.config.json` is the box round the car in the first picture of the finished video, one for the wide cut and one for the phone's. `npm run media` finds it from there on, all round the loop (`scripts/follow.mjs`), as long as it is darker than what it moves over. `npm run media -- follow` does only that. Without `follow` in both cuts there is no frame.

## The film

The car in a dark studio, drawn live in 3D, under `showreel` in `content.json`. It runs as the visitor scrolls, forwards and back. **Play the film** shows it over the whole window with sound: a tap or Space pauses it, the arrow keys go five seconds back or on, and the line at the bottom goes to any moment. It films the car under `viewer`, so it needs that section.

**Its shots** come one after the other. Each has a `title`, a line of `text`, a length in `seconds`, and a `kind` that says what happens in it:

| `kind` | What happens |
|---|---|
| `scan` | Flecks of the paint gather into the car, and a gate of light turns them into it. With `dial` it counts the triangles the model is made of |
| `lines` | Lamps glide over the bodywork, seen from the side. `measures` draws its sizes, each with a number that counts up |
| `paint` | So close to the paint that its flecks show, while a lamp goes over them |
| `details` | The lamps of the car come on, then the camera goes round its wheels and tail. `labels` names parts of it |
| `xray` | The bodywork turns as clear as glass, with the engine running inside, slowed down 25 times |
| `apart` | The panels lift off, hang in the air and close up again |
| `motion` | It drives, through one change of gear. With `dial` it shows the speed, worked out from the gear ratios under `engine` |
| `end` | The lamps of the studio come on one by one, with a button that opens the 3D car |

| Setting | Does |
|---|---|
| `camera` | Places the camera goes through in one smooth move round the car: `at` how many seconds into the shot, `from` where it is, `to` what it looks at, `lens` its angle of view in degrees, and `tall` how much of the width a phone held upright shows |
| `cut` | The camera starts somewhere new, instead of moving on from the shot before |
| `engine` | The engine for `xray` and `apart`: its models, and `at`, how far to move it from its stand to its place in the car |
| `panels` | How the bodywork comes apart: a `box` in metres round each panel, how far it moves (`to`), how it tilts (`turn`) and when (`time`). One entry does both sides |

**Set a camera.** Open the page with `?edit`: a panel over the film holds it at any moment, and gives the numbers of the camera there to copy.

**Stills.** Visitors whose device asks for less movement, who have data saver on, or whose browser has no 3D see a still of each shot with its words instead, and download no 3D. After changing the car or a shot, save them all in `?edit`, move them to `scripts/model/film/` and run `npm run media`. `stillAt` is the second of the shot at which its still is taken.

**While it loads,** a line of light draws the car where it will come together. That is `drawing`, a picture made from the 3D car. After changing the car or the first shot, press **Save the drawings** in `?edit`, move `drawing-wide.jpg` and `drawing-tall.jpg` to `scripts/model/film/` and run `npm run media`.

**How it is drawn.** The studio is made in code (`src/three/studio.js`): its lamps are thin tubes and wide panels, and what each point of the paint mirrors of them is worked out exactly, so they can move from one frame to the next. The floor mirrors the car. The hologram, the flecks, the gate and the beams are in `ghost.js`, the panels in `panels.js`, and what the camera adds, such as focus, flares and wheels blurred by turning, in `film.js`. What each shot does is in `src/sections/showreel/shots.js`. Every shot is worked out from the time alone, which is why it runs backwards too. On devices that can't keep up it lowers its resolution by itself, and phones get fewer flecks, the lighter models and no blur out of focus.

## The 3D car

Everything about it is under `viewer` in `content.json`: the info cards, the paint (`paint`), the text on the number plates (`plate`) and the names on the side of the tyres (`tyre`).

**Place a hotspot.** Run `npm run dev`, add `?edit` to the address and open the 3D car. Click the spot on the car, turn it to the view you want, and copy the lines into the hotspot.

| Setting | Does |
|---|---|
| `position`, `facing` | Where the pin sits and which way it points. It hides when it faces away |
| `camera`, `target` | Where the camera flies to, and what it looks at |
| `via` | A point to fly through on the way, such as the driver's window |
| `lens` | Angle of view in degrees. Use about 50 in tight places such as the cabin |

**It turns once by itself** after it has opened, all the way round, until someone touches it (`src/sections/viewer/tour.js`). In the driver's seat it looks round the cabin instead. It stands still for visitors who asked for less movement, and in `?edit`.

**Renew the still.** It shows on the page (`poster`), and until the 3D car has loaded. It starts out as a technical drawing of the same view (`drawing`), and a line of light turns one into the other: on the page by itself, and while the 3D loads as far as that has got. After changing the paint, plate, place, starting view or model, save both in both shapes in `?edit`: `poster-wide.jpg`, `drawing-wide.jpg`, `poster-tall.jpg` and `drawing-tall.jpg`. Move them to `scripts/model/` and run `npm run media`. Leave out `drawing` to have only the still, as visitors do who asked for less movement or have data saver on.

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

**Renew the still** and its drawing as for the outside, with `?edit` while in the seat. They are called `poster-inside-wide.jpg`, `drawing-inside-wide.jpg`, `poster-inside-tall.jpg` and `drawing-inside-tall.jpg`.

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

**Running it.** Start it turns it over on the starter until it runs, with a sound worked out in the browser (see Sound, below). Hold to rev opens the throttle while it is held, with a finger, the mouse, or Space or Enter on the button. The pulleys turn, and the engine rocks on its pads as it revs. The engine itself is worked out in `src/sections/viewer/engine.js`: its idle, the rev limiter, and how it slows down when switched off.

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

**Place a hotspot** and **renew the still** as for the car: open the engine with `?edit`, then move the stills and drawings to `scripts/model/engine/` and run `npm run media`.

How the engine was built, and how to change it: the engine section of `scripts/model/README.md`. Leave out `engine` in `content.json` to drop the section.

**Sound.** Every sound is worked out in the browser, in `src/sound/`, so there is nothing to download and nothing to license. The engine is modelled on the real thing: each cylinder lets out pulses of gas, which travel through the pipes and boxes of the exhaust. Change the lengths and diameters in `EXHAUST` in `synth.js` and it sounds different. `player.js` plays it, and says how loud. The film uses the same engine, with sounds of its own for the studio: a low hum, the flecks, the gate, lamps that strike, and panels that unlatch. When each one plays is in `CUES` in `src/sections/showreel/shots.js`.

## Use it for another car

1. Copy the project and empty `references/` and `public/media/`.
2. Add the new photos and videos, then rewrite `scripts/media.config.json` and `content.json`.
3. Put a 3D model of the car in `public/models/`.
4. Run `npm run media`, then `npm run dev`.

Leave out `facts`, `showreel`, `viewer`, `interior`, `engine`, `story` or `gallery` in `content.json` to drop that section. `showreel` and `interior` need `viewer`, as they use the same 3D car.

## Where things are

```
content.json            text, media, colours
content.schema.json     the rules content.json is checked against
scripts/                media processing and the content check
scripts/model/          builds the 3D car, and holds the stills and drawings of the 3D views and the film
scripts/model/engine/   builds the 3D engine
public/media/           processed photos and videos (made by npm run media)
public/models/          the 3D car and engine, and their lighter copies for phones
scripts/downloads/      free 360° photos, downloaded by npm run media, kept out of git
src/page.js             builds the HTML from content.json
src/sections/           one folder per section: template, behaviour, styles
src/three/              3D code, downloaded only when the film comes near, or the 3D car or the engine is opened
src/sound/              the sound of the engine and the film, worked out in the browser
src/lib/                shared helpers
references/             originals, kept out of git
```

The font is Archivo, under the SIL Open Font License (`src/fonts/OFL.txt`). The place the car stands in is Derelict Airfield 01 by Alexander Scholten, from Poly Haven, under CC0.

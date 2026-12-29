# The 3D car

This folder builds `public/models/astina.glb`. The website only needs the finished file, so you only need this when the car itself changes, for example when the new exhaust or lip goes on.

The shapes were measured from ten photos of the car. Compared with the real thing, the number plate comes out 3 mm too narrow (369 instead of 372 mm), and outlines are mostly within 1 cm. The cabin was modelled by eye from the interior photos.

## Rebuild it

You need Node, Google Chrome and Python 3.12. The badge lettering uses fonts that come with macOS.

```
cd scripts/model
npm install
python3.12 -m venv .venv
.venv/bin/pip install -r requirements.txt
./build.sh            # everything, under a minute on an M1
./build.sh rear       # only the parts that changed
```

| File in `parts/` | Makes |
|---|---|
| `shell.py` | Painted panels |
| `trim.py` | Windows, seals, mouldings, rear lights |
| `front.py` | Headlights, indicators, grille, front badge and plate, door handles |
| `rear.py` | Plate recess, bumper blade, roof spoiler, wing, rear badges and plate, exhaust tip. The shapes of the wing and the roof spoiler are in `spoilers.py` |
| `misc.py` | Mirrors, wipers and the sunken panel they stand in, mud flaps, fuel door |
| `under.py` | Wheel arches, floor, exhaust, brakes |
| `wheel.py` | Alloys and tyres. The face of the alloys is in `spokes.py`: their windows and creases were measured on a close-up photo of one wheel (`data/wheel.json`) |
| `cabin.py` | Dashboard, seats, doors, steering wheel, and the trim that closes the cabin round the windows and wheel arches |
| `detail.py` | Struts, springs, arms and driveshafts seen through the wheels, the fuel tank, and the demister lines in the rear glass. It runs after the others, as the lines follow the glass from `trim.py` |

Every surface must face outwards. The site draws the back of a surface black, so a part that is inside out, or that pokes through the bodywork, shows as a black patch.

The other files there are shared tools. `data/` holds the measured body surface, the panel lines and the camera positions. `shade.mjs` works out the soft shadows, and `pack.mjs` makes the file small.

## The lighter copy

The build also makes `astina-light.glb`, which phones load in the 3D viewer and Drive uses everywhere. To make it again by hand:

```
node pack.mjs work/final.glb ../../public/models/astina-light.glb light
```

It leaves triangles out only where that moves a surface by less than 0.4 mm and hardly changes the light on it. Paint, glass, wheels, seals, badges, polished trim and lamps stay whole, because the light on them shows every missing triangle. The limits are at the top of `pack.mjs`.

## The engine

`engine/` builds `public/models/engine.glb` and its lighter copy `engine-light.glb`: the 1.8-litre twin-cam four with its five-speed gearbox, on a stand. It was modelled by eye from the photos of the engine bay, with the real bore, stroke and firing order. It is built in Node: the castings are worked out as smooth solids with fillets where their parts meet, and the bolts, pulleys, hoses, belts and lettering are made as plain shapes.

It also builds the engine cut open, `engine-inside.glb` and `engine-inside-light.glb`, which the site loads only when someone asks to see inside: the block, sump, head and cam cover cut through, with the bores, water jacket, ports, combustion chambers and camshafts' room in them and the cut faces painted red, and the parts that move: crankshaft, pistons, rods, camshafts, valves with their tappets and springs, spark plugs and the timing belt, and the distributor with a clear cap in place of its black one, so that its rotor and the four contacts it passes the spark to show inside. The cutaway's soft shading is worked out among the outside parts that stay on, but only its own parts go in the file. The gearbox and starter take their shading from the engine cut open too, because their faces against the block only show then.

And it builds the engine in pieces, `engine-parts.glb` and `engine-parts-light.glb`, which the site loads only when someone asks to take it apart: every part of the engine, whole, without cuts, made from the same parts as the outside and the cutaway, as 114 nodes. Each node is one of 56 pieces, the names on the site's cards, such as `camshafts` or `headBolts`. `parts/pieces.mjs` says how each part comes off, in the 14 steps of the engine's workshop manual and then 5 of the gearbox's overhaul manual. Its soft shading is worked out twice, with the engine whole and with every part where it ends up taken apart, and both go in the file, so that the site can go from one to the other as the part comes off. Taken apart, each piece is shaded by itself, with nothing else round it, as the site shows it on its own; `bake.js` does that when its page is opened with `?alone`, with depth pictures as sharp as each piece needs. The timing belt covers are hollow shells, open at the back, so that the belt and its pulleys come out from under them.

In pieces, the gearbox is opened up as well. Its case comes in the three pieces it is cast in: the clutch housing, the gear case and the end cover, joined by rings of bolts. Inside, from `parts/transaxle.mjs`, is the G25M-R's layout, from its overhaul manual: the primary shaft, with first, second and reverse cut into it, third and fourth free on it with their synchromesh between them, and fifth on its end under the end cover; the secondary shaft below it, with the small gear that turns the differential, first and second free on it with theirs, third and fourth fixed, and fifth with the fifth and reverse synchromesh; a tapered roller bearing at each end of each shaft; three shift rods with their forks; the reverse idler; and the differential, with its ring gear, two bevel pinions on their pin and the two side gears, in its own bearings. The gears are helical, with true involute teeth. Mazda doesn't publish the tooth counts, so they are picked to give the real ratios: 43:13, 44:24, 38:29, 34:33 and 35:44, and 78:19 for the final drive. The case is hollowed out round them by `rooms()`, each opening towards the end it comes off from, so that each piece slides off over what is inside it, and the casting leaves a wall round every room, about 4 mm at the thinnest. Put together, the gearbox's insides would be shaded black inside their case, so `bake.js` shades a part with `opened` in its node's extras with those parts taken away: the gearbox's insides, without the gear case and end cover. Each part that rides on another also has `on`, the part it rides on in the end, so that the site frames a step whose parts all ride on one part (the valves on the head, the gearbox's insides on its clutch housing) round that part, not the whole engine.

`node build.mjs check` tries every step without building: points every 3 mm on every part, and every part, taken apart, at least 5 mm from every other; and on the way, at nine points in each step, nothing comes within 3 mm of a part it wasn't touching when the step began. Parts that move together, such as a piston and its pin, don't count. It prints each pair that is too close, with how close, or nothing when all is well.

So that the site can show the gearbox working, what moves by itself is a node of its own: each synchromesh's sleeve apart from its hub, each fork with its rod, the pressure plate, its cover and the spring's fingers, and the differential's side gears and pinions. `DOES` in `parts/transaxle.mjs` says what each turns and slides with, kept as `does` in its extras, and `WORKS` has the axes, the teeth and how far the sleeves slide, kept in the scene's extras.

On Windows, or if Chrome isn't in the usual place on a Mac, set `CHROME` to its path first.

You need Node and Google Chrome. Python with fontTools is only needed for a new text on the engine, such as a change to DOHC 16-VALVE on the cam cover: `letters.py` reads the outlines from the site's own font into `letters.json`.

```
cd scripts/model/engine
node build.mjs          # everything, about nine minutes on an M1, or six with inside and parts side by side, then whole
node build.mjs inside   # only the cutaway
node build.mjs outside  # the engine and the cutaway, without the engine in pieces
node build.mjs parts    # only the engine in pieces
node build.mjs whole    # only the engine put together, once the cutaway is built: run inside and parts side by side, then this
node build.mjs check    # only whether any of the pieces runs into another, taken apart: about five minutes
node build.mjs check 15-19   # the same for some steps only, and with the last, taken apart: ranges can run side by side
node build.mjs shapes   # only the shapes, in work/raw.glb and work/raw-inside.glb, to look at quickly
PYTHON=path/to/python node build.mjs   # a Python other than ../.venv/bin/python, for the lettering
```

| File | Makes |
|---|---|
| `dims.mjs` | The main sizes: bore, stroke, cylinder spacing, where the head, cam cover and belts are |
| `parts/block.mjs` | Block, sump, oil filter, dipstick |
| `parts/top.mjs` | Head, cam cover with its lettering, oil cap, plug leads, distributor |
| `parts/intake.mjs` | Intake runners and plenum, throttle body, fuel rail and injectors, hoses |
| `parts/exhaust.mjs` | Exhaust manifold and its heat shield with the HOT sign |
| `parts/front.mjs` | Timing covers, pulleys, alternator, air-conditioning compressor, power steering pump, belts |
| `parts/gearbox.mjs` | Gearbox and differential case, whole or in its three pieces, gear change, clutch slave cylinder, starter motor |
| `parts/transaxle.mjs` | Inside the gearbox: the shafts, gears, synchromesh, bearings, shift forks, reverse idler and differential, and the rooms and bores the case needs round them |
| `parts/stand.mjs` | The stand on castors |
| `parts/inside.mjs` | The cutaway: the castings cut open, and the parts that move |
| `parts/pieces.mjs` | The engine in pieces: which piece each part is, how it comes off in each step, and the check |

`sdf.mjs` and `kit.mjs` are the shared tools, `bake.js` works out the soft shadows in Chrome, as for the car, and `pack.mjs` makes the file small. Sizes are in metres. The crank turns along X, with the gearbox at +X, so the engine sits in the car as it does on the stand: the front of the car is +Z and the ground is at height 0. Each part is a node of its own (`head`, `cover`, `crankPulley` and so on), so it can be moved or turned apart from the rest. The materials have names such as `casting`, `iron` or `shield`, with their looks in `src/three/materials.js`. A round part made by `lathe()` in `kit.mjs` is a cross-section turned round its axis, listed anticlockwise: outwards along the bottom, up the outside, then back in along the top. Listed the other way it would be inside out, drawn from within and shaded black, so the build stops and says which outline it is.

How a part moves is in its extras, which three.js puts in `userData`, and `src/sections/viewer/engine.js` and `teardown.js` read:

- `turns`: how many times it turns round X for each turn of the crankshaft, such as 2.33 for the alternator's pulley or 0.5 for a camshaft.
- `fixed`: it stays still while the engine rocks on its pads (the stand).
- `cutaway: "hide"`: it comes off when the engine is cut open (block, sump, head, cam cover, exhaust, timing covers and the distributor's black cap).
- In the cutaway, `piston` and `rod` give the crankpin's angle with number 1 at the top, the crank's throw and the rod's length; `valve` and `spring` when the cam opens them widest and the lobe's two circles; `flames` where each cylinder's flame shows and when it fires, and `sparks` the same for the distributor's contacts; `gas`, on the plugs, the sizes the site needs to fill each cylinder with its gas (the bore, the top of the block, a valve face in the chamber's roof and the valves' lean, the plug's tip, how low the pistons' crowns go and how high a crown is above its pin, and where each cylinder's tag goes); and `belt` the circles the timing belt runs round, the crankshaft's sprocket first, so that the site can run it round them. The rotor has `turns` 0.5, and is made pointing where it is with number 1 at the top, 5° on from straight up, as the plug fires 10° of the crankshaft early.
- In the engine in pieces, `piece` is the card it belongs to, and `moves` how it comes off: a list of `{ step, from, to, by }`, each a move of `by` metres during the share of its step from `from` to `to`, eased in and out. A part's moves include those of the part it rides on, such as a valve's with the head's. The block has none. The file's scene has `steps`, how many there are, and `hoist`, how far the engine is lifted off its stand first, so that what comes off underneath clears it. `_APART` is the soft shading with every part taken apart and each piece by itself, beside `_AO`.

Polished parts made as solids (`piston`, `forged`, `camshaft`, `bore`, `cut`, `soot`) get their normals worked out again after `pack.mjs` thins them, so that flat faces stay flat: see `RESHADED` there. The cutaway's timing belt isn't thinned at all (`WHOLE`): the site moves every point of it along its path, and the long triangles of a thinned straight run would cut across the pulleys. The clear cap (`capclear`) is shaded like the rest, but `bake.js` doesn't let it shade what is inside it.

## Names in the model

Sizes are in metres. The front faces +Z, the car's right side is −X, and the road is at height 0.

- **Parts that can move:** `wheelF`, `wheelF.L`, `wheelR`, `wheelR.L` (`L` is the car's left side) and `steering`. Each turns round its own centre. `brakeF` and the other brakes stay still while the wheels spin. Three.js leaves out the dot, so look for `wheelFL`.
- **Materials** are only names, such as `paint` or `headglass`. Their looks are in `src/three/materials.js`, and the fine grain of the plastics, the weave of the cloth, the carpet and the roof lining are drawn in the browser (`SURFACES` in `src/three/textures.js`), so the model needs no texture coordinates for them.
- **`_AO`** is the soft shading at each point. `ground` is the shadow on the road.

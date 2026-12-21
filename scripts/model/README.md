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

## Names in the model

Sizes are in metres. The front faces +Z, the car's right side is −X, and the road is at height 0.

- **Parts that can move:** `wheelF`, `wheelF.L`, `wheelR`, `wheelR.L` (`L` is the car's left side) and `steering`. Each turns round its own centre. `brakeF` and the other brakes stay still while the wheels spin. Three.js leaves out the dot, so look for `wheelFL`.
- **Materials** are only names, such as `paint` or `headglass`. Their looks are in `src/three/materials.js`, and the fine grain of the plastics, the weave of the cloth, the carpet and the roof lining are drawn in the browser (`SURFACES` in `src/three/textures.js`), so the model needs no texture coordinates for them.
- **`_AO`** is the soft shading at each point. `ground` is the shadow on the road.

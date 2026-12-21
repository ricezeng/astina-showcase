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
| `rear.py` | Plate recess, bumper blade, roof spoiler, wing, rear badges and plate, exhaust tip |
| `misc.py` | Mirrors, wipers, mud flaps, fuel door |
| `under.py` | Wheel arches, floor, exhaust, brakes |
| `wheel.py` | Alloys and tyres |
| `cabin.py` | Dashboard, seats, doors, steering wheel |

The other files there are shared tools. `data/` holds the measured body surface, the panel lines and the camera positions. `shade.mjs` works out the soft shadows, and `pack.mjs` makes the file small.

## A lighter version for a game

Drive uses it, and the drift game will. After a build, make a version with about a fifth of the triangles:

```
node pack.mjs work/final.glb ../../public/models/astina-game.glb 0.1
```

The 0.1 asks for a tenth, but the simplifier stops wherever the shape would visibly change, so it ends at about 80,000 triangles in 1 MB.

## Names in the model

Sizes are in metres. The front faces +Z, the car's right side is −X, and the road is at height 0.

- **Parts that can move:** `wheelF`, `wheelF.L`, `wheelR`, `wheelR.L` (`L` is the car's left side) and `steering`. Each turns round its own centre. `brakeF` and the other brakes stay still while the wheels spin. Three.js leaves out the dot, so look for `wheelFL`.
- **Materials** are only names, such as `paint` or `headglass`. Their looks are in `src/three/materials.js`.
- **`_AO`** is the soft shading at each point. `ground` is the shadow on the road.

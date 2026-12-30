# Working on this project

A cinematic 3D showcase site for the owner's 1997 Mazda 323 BA Astina (5-door hatch, 5-speed
manual, right-hand drive, front-wheel drive). It is live at https://ricezeng.github.io/astina-showcase/
and is rebuilt by `.github/workflows/pages.yml` on every push to `main`.

**What it is for:** only showing the car. On 30 Dec 2026 the owner had the driving game, with its robot and
open world, taken out in a copy of the project, and then had that copy published in place of the first
version. A film drawn live in 3D and more motion on the page came instead. The version with the game is
commit `eccb70d`. On the owner's Windows computer it is also still in the folder `../astina-showcase`:
work on the live site happens in `astina-cinematic`, not there.

**Where it is going:** this car is the first of several showcases. Later ones will be of other
people's projects and of personal biographies, put together into one website. So keep the site a
template: everything specific to this car belongs in `content.json` (checked against
`content.schema.json`), and the code stays general enough to be pointed at someone else's content.

Read `PLAN.md` for the plan, what is done and what comes next (the status line at its top), and
`README.md` for how each part works. `scripts/model/README.md` covers the 3D models.

## How to work

- Build one step at a time. After each working step: run the checks, commit to `main`, update
  `README.md` and `PLAN.md`, and give the owner a short preview note (how to open it, what to try).
  Start the next step only once the owner has approved it.
- Keep progress notes short and plain. When facts came from the web, list them under "Sources:".
  The engine work is cross-checked against workshop manuals and spec sheets online; say so when a
  figure is an estimate (Mazda doesn't publish everything, such as tooth counts or power curves).
- Use they/them for anyone whose pronouns aren't stated.
- Run `npm run check` (the content against its schema) and `npm run build` before committing.

## Rules

- **Originals stay untouched.** The owner's photos and videos are in `references/`, which is not in
  git (3.9 GB, with GPS data). Processed copies go to `public/media/` (`npm run media`).
- **Load fast.** 3D is lazy-loaded; images are WebP; models are compressed (`scripts/model/*/pack.mjs`).
- **All text lives in `content.json`**, none in the code.
- **No new code libraries.** The stack is Vite, three.js and GSAP. three's own `three/addons/...`
  files are fine.
- **Textures and lighting only from Poly Haven or ambientCG** (CC0), fetched into `scripts/downloads/`.
- **Our own names and designs.** Nothing that copies the names, logos or looks of films, games or toys.

## Privacy

The repo is public, so anything committed is published.

- Never write the car's VIN, GPS coordinates, the drone's serial number, or the stamped number on
  the firewall, anywhere: code, docs, commit messages or media.
- Strip metadata (EXIF, GPS) from every web copy of a photo or video.
- The VIN is masked in the processed copies of the photos and the walk-around video that show it;
  keep it that way in any new copies (`references/INVENTORY.md` says which files show it). Any cut
  of the drone clip DJI_0195 leaves out 2:37 to 2:41.
- Blur other people's number plates. The owner's own plate, DMU·49N, stays visible.
- Interior pictures are cropped to leave out the windows.
- Nothing made from the owner's photos, such as reference sheets or crops for modelling, goes into
  the repo unless it is a processed copy meant for the site.
- Don't send the owner's personal details or photos to outside services.

## Running it

```
npm install
npm run dev        # development, http://localhost:5173
npm run phone      # builds, then serves on the local network to try on a phone (port 4173)
npm run check      # content.json against its schema
```

Node 22.12 or newer. Rebuilding the 3D models also needs Google Chrome, and for the car's badge
lettering Python 3.12 and fonts that come with macOS (see `scripts/model/README.md`). The site
itself uses the models already in `public/models/`.

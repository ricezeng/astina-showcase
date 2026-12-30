# Build plan: 1997 Mazda 323 Astina, the cinematic showcase

Status (30 Dec 2026): the site is only about showing the car now, with more cinematics and animations and a more high-tech look, as you asked. It was built in a copy of the first version and has taken its place on GitHub and on the live site. The driving game, its robot and its open world are gone. The film is done: 81 seconds of the car in a dark studio, drawn live in 3D as you scroll, or played over the whole window with sound. So is the motion on the rest of the page: drawings that turn into the real thing, a frame that follows the car on the opening video, 3D views that turn by themselves, and numbers, words and photos that come in as you scroll (section 8). What comes next is your choice: the list is at the end of section 8.

The version with the driving game is commit `eccb70d` in this repository. Its `PLAN.md` has the full history of the car, the cabin, and Drive.

## 1. Page structure

One scrolling page. The 3D car, Inside and Engine open full-screen from it. A menu sits at the foot of the first screen and stays at the top from there on.

| # | Section | What visitors see |
|---|---|---|
| 1 | Hero | Full-screen drone loop, "Sea Cliff Bridge, NSW" tag, small LIVE badge, car name. A fine frame stays on the car as it drives; tapping it opens the 3D car |
| 2 | Facts | A strip of quick facts, whose numbers roll up like an odometer's |
| 3 | Film | The car in a dark studio, drawn live in 3D as you scroll. One tap plays it over the whole window, with sound |
| 4 | 3D car | Orbit, zoom and pan the car. Numbered hotspots open info cards and fly the camera to the part |
| 5 | Inside | Look around 360° from the driver's seat |
| 6 | Engine | The engine and gearbox on a stand in 3D: running, cut open, taken apart, and the gearbox at work |
| 7 | Story and gallery | Build timeline, then a photo grid with a full-screen viewer. Only dated events are shown |

**Hero.** `DJI_0202` 0:02–0:18 with a one-second crossfade so it loops. Phones get their own portrait cut from the 4K original. A still image shows first. Visitors who have reduced motion or data saver turned on keep the still.

**3D views.** The page shows a technical drawing of each, which a line of light turns into the finished picture, and the names of its parts. Their 3D only downloads when someone opens one or is about to, so scrolling on a phone never gets trapped. Two hotspots on the car, exhaust and spoiler, are marked as coming soon.

**Look.** Dark and minimal, with colours from the car: the deep navy of the paint in shade for the background, pale green for anything clickable (after the flecks), tail-light red for the LIVE badge only. One self-hosted font.

## 2. Tech

| Choice | Why |
|---|---|
| **Vite 8**, plain JavaScript, no framework | Small and fast. Other cars only need `content.json` changed |
| **Three.js 0.187** | One 3D engine shared by the film, the car, the cabin and the engine |
| **GSAP 3.15** with ScrollTrigger | Scroll animation and camera moves |
| **Scripts in `scripts/model/`** | Build the detailed Astina from measurements in your photos. One command rebuilds it when a part of the car changes |
| **sharp** and **ffmpeg-static** | Image and video processing, installed inside the project only |

**One model, several jobs.** The detailed Astina is in the film and the viewer, and its cabin is for Step inside. Phones get a lighter copy, 2.2 MB instead of 3 MB.

## 3. Content and files

All text, media, colours, hotspots and the film's shots live in `content.json`, checked against `content.schema.json`. Where things are is at the end of `README.md`.

- **Placing hotspots and the film's cameras:** open the site with `?edit` and copy the lines it shows.
- **Checking:** the build stops with a clear message if text is missing or a file doesn't exist.
- **Another car:** copy the project, then replace `content.json`, the media and the car model.

## 4. Media rules

- Originals are only ever read. All output goes to `public/media/`.
- GPS, drone serial number and all other metadata are removed from every output file.
- The VIN is masked wherever it shows. `DJI_0195` 2:37–2:41 (family with a small child) is not used.
- Your number plate stays visible. The red Mazda's is blurred because it belongs to someone else.
- iPhone colours are converted so they look right in every browser, and sideways clips are straightened.

## 5. Speed targets

| Item | Target | Measured |
|---|---|---|
| Hero, wide | Under 8 MB | 4.3 MB WebM, 6.6 MB MP4 |
| Hero, phone | Under 3 MB | 2.0 MB WebM, 2.7 MB MP4 |
| Gallery photo, 1600 px wide | Under 250 KB | Most are under. Two busy ones are up to 400 KB |
| 3D car | Under 5 MB | 3 MB, or 2.2 MB on phones |
| The place it stands in | Under 1.5 MB | 1 MB, or 0.5 MB on phones |
| Film, frame time | Under 16.7 ms, which is 60 a second | Typically 7 ms on this Windows PC (GTX 1080, 1,920 × 873 pixels), played from start to end on the built site; 99 frames of 100 in about 21 ms, and 4 later than 30 ms |
| Film, ready after starting to scroll | Under 5 s | 4 to 5 s on this PC on a first visit. Scrolling goes on meanwhile, with the longest frame about 0.1 s |
| 3D views, from tap to ready | Under 5 s | 3.9 s for the car, 3.8 s inside, 2.6 s for the engine, on a first visit |

It lowers its resolution by itself on devices that can't keep up. Not yet tested on a real phone: only on this PC, at the sizes of one.

## 6. Still needed from you

None of this holds up the build.

- A few sentences about the car, for the story, and whether your name should show.
- Timeline dates: when you bought the car, when it was repainted, when the steering wheel went in. Undated events stay hidden.
- 360° interior photo, an engine recording and exhaust close-up. The 360° photo also shows what's outside the windows, so take it somewhere with nothing private in view.
- A check of the engine figures (92 kW). They come from listings for the 1.8-litre car.
- A try of the site on a real iPhone, and a listen to the film's sound.

**Recording your engine.** Any time; nothing waits for it.
1. On the iPhone: Settings → Apps → Voice Memos → Audio Quality: Lossless. Pick a quiet place where revving is fine, with no wind and nobody talking.
2. Engine warm, in neutral, handbrake on. Hold the phone about half a metre behind the exhaust, out of the gas.
3. Record 20 seconds of idle. Then raise the revs slowly to about 5,500 over 10 seconds and let them fall back, three times. Then a few quick blips.
4. Do the same from inside, with the phone on the passenger seat and the windows up.
5. Optional, and only with a passenger holding the phone: in 2nd gear, full throttle from about 2,000 to 5,500 rpm, then lift off.

## 7. The car, closer to the photos

The film, the viewer and Step inside all use the car. Its light, surroundings and paint were done again on 21 and 22 Dec 2026, as you asked for more realism both times:
- Place: the car stands on an old airfield in the evening sun, in a free 360° photo. The photo is also the only light, so the paint and windows mirror the same sky, trees and tarmac that you see around the car. The sun casts sharp shadows of its own, also into the cabin. Another 360° photo can take its place in `content.json`. (The first place was an overcast lay-by, which made the car look flat.)
- Wheels and tyres (22 Dec 2026): the alloys were measured again on your close-up photo, with their deep windows, brake dust and valves. The tyres have the ribs and names of yours.
- Camera: bright and dark areas behave as in a photo, and what lies further away is slightly out of focus. Once the view stands still, 24 pictures are averaged into one, so edges and thin lines are smooth.
- Paint: a dark slate blue under a clear coat, compared side by side with your photos. The flecks are a fine glitter with a few bright glints, as in your close-ups. Up close the clear coat is very slightly uneven, like sprayed paint.
- Cabin: every corner gets the daylight that really reaches it through the windows. The inside mirror shows what is behind the car.
- Shape detail: headlights with fine ribs, indicators in their clear box, recessed door handles, the roof spoiler with its brake light, struts, springs, arms and driveshafts behind the wheels, the fuel tank, tyre tread, the demister lines, and cabin trim that closes every gap you could see from the driver's seat.
- Corrections from your photos: straighter gaps round the bonnet, even mouldings beside the windscreen and below the side windows, and wiper pivots standing in their sunken panel.
- Surfaces: grained plastics, woven seats, carpet and roof lining. They are drawn in the browser, so they add nothing to the download.
- Size: 3 MB for the car and 1 MB for the place. Phones get a lighter car of 2.2 MB and a smaller place of 0.5 MB.

## 8. The cinematic showcase (asked for on 30 Dec 2026)

1. **A copy without Drive.** Done on 30 Dec 2026: the driving game, the robot, the battle and the open world are gone, with their code, models and textures.
2. **The film.** Done on 30 Dec 2026. Eight shots: flecks of the paint gather into the car and a gate of light turns them into it; lamps glide over its side while its length, wheelbase and height are measured; the camera goes so close to the paint that its flecks show; the headlights come on, then the wheels and the tail; the bodywork turns as clear as glass over the running engine; the panels lift off and close up again; it drives, through one change of gear; and the studio's lamps come on for the visitor to take over. It follows the scrolling, forwards and back, and one tap plays it over the whole window with sound. Visitors who asked for less movement, or have data saver on, see a still of each shot instead.
   - The studio, its lamps and the polished floor are made in code. So are all the sounds.
   - The lengths are the listed ones, not measured. The speed in the driving shot is worked out from the real gear ratios; how fast it gets there is made up for the picture.
   - Checked on this PC: 624 moments with no faulty pixels, Direct3D and OpenGL, desktop and phone sizes upright and sideways, and the player's buttons and keys.
3. **Motion on the page.** Done on 30 Dec 2026:
   - **Drawing to real.** The big pictures of the car, the cabin and the engine first show as a technical drawing made from the 3D model. A line of light goes across and turns it into the finished picture. While a 3D view or the film loads, it goes as far as the loading has got.
   - **A frame on the opening video** closes in on the car and stays on it as it drives. A tap opens the 3D car. Where the car is, is worked out from the video beforehand, so visitors don't wait for it.
   - **3D views turn by themselves** once round after they have opened, and the driver looks round the cabin, until someone touches them.
   - **As you scroll,** the numbers in the facts roll up like an odometer's, headings and words rise into place, and a line of light brightens the photos.
   - Loading got faster and smoother too: a 3D view is there after 2.6 to 3.9 seconds on this PC, where it was 3.9 to 6.4.
   - Visitors who asked for less movement have everything in place from the start, and with data saver on the drawings aren't downloaded.
   - Checked on this PC, wide and at a phone's size. The film, the car, the cabin and the engine look the same as before their loading was changed: compared picture by picture, at 16 moments of the film. Not yet tried on a real phone.

What could come next. From before: an "about this car" text, an ending with a link to the next showcase, a small second showcase to prove the template, and the engine's live dyno (section 11).

## 9. The engine in 3D (asked for on 24 Dec 2026)

You asked to build out the engine so that it can be shown in 3D too. Two parts, each with a commit and a preview.

**1. The model and its section (done, 24 Dec 2026).** A detailed model of the 1.8-litre twin-cam four, made from your engine bay photos: the cam cover of bare cast aluminium with DOHC 16-VALVE and mazda on it and the oil cap, the plug leads to the distributor, the intake runners looping over to the plenum and throttle body, the stamped heat shield with its rust spots and HOT sign over the exhaust manifold, the black timing covers, three ribbed belts to the alternator, air-conditioning compressor and power steering pump, the iron block, the sump, the blue oil filter, the yellow dipstick, the starter and the five-speed gearbox. It stands on a stand on the same airfield as the car, in the same light, with grime where the air doesn't reach. 1.9 MB, and 1.3 MB on phones. The bore and stroke (83 × 85 mm) and the firing order (1-3-4-2) are the real ones; the rest is by eye. The engine code isn't named, as the photos don't show it.

**2. Motion and sound (done, 24 Dec 2026).**

- **Running it.** Start it turns it over on the starter until it catches, a little fast at first, then settles at 850 rpm. Hold to rev takes it to the 7,000 rpm limiter, and let go it comes back to idle. The pulleys turn, the engine leans on its pads against its own torque, and the sound is worked out in the browser.
- **Inside it.** See inside cuts it open down the middle, with the cut faces painted red as on a show engine. The pistons ride up and down on their rods, the crankshaft turns, the camshafts turn at half its speed, and each cam pushes its valves open 8 mm against their springs. Running, it is shown slowed down 25 times, with a flame in each cylinder as it fires, in the order 1-3-4-2. Switched off, a motor turns it slowly. Five numbered parts: pistons and rods, crankshaft, camshafts and valves, spark plugs and the timing belt. 2.4 MB, and 1.5 MB on phones, downloaded only when someone asks to see inside.
- **Taking it apart.** Cut open, Take it apart switches it off and lifts the head with its valves, plugs, intake and distributor off the block, with the camshafts and cam cover above it and the pistons and rods out of their bores. The crankshaft and sump drop below, and the timing belt comes out to the side. The camera goes back to see it all. Put it back, or choosing one of the parts, puts it back together. No extra download.

## 10. The engine in detail, taken apart (asked for on 25 Dec 2026)

You asked for a more detailed view of the engine, with the option to break it down and see more of its parts, checked against what can be found online.

**What I checked.**

- **The engine is Mazda's BP**, the 1.8-litre twin cam of the B series. Wikipedia lists it in the Lantis, the Astina's Japanese twin, and in the Australian 323 Protegé, the Astina's sedan sister, in a plainer form "most easily recognized by its black stamped-steel oil pan", as on your engine, with a cast crankshaft and milder camshafts. Carsales lists the Astina at 92 kW at 6,000 rpm and 160 Nm at 4,000 rpm, with a compression ratio of 9 to 1, as the site has it.
- **The measurements** come from Mazda's workshop manual for the 1.8 BP, as published by Mitchell for the 1994–98 MX-5 and Protegé: 83 × 85 mm; connecting rods 133 mm between centres; main journals 50 mm and crankpins 45 mm; five main bearings; three rings on each piston; valves about 101.5 mm long on 6 mm stems; hydraulic tappets 30 mm across; each camshaft in five caps; ten head bolts between the camshafts; an oil pump of two gears on the nose of the crankshaft; and a head 134 mm tall. Piston makers' listings give 206.5 mm from the crankshaft to the top of the block and 30.5 mm from the piston pin to the crown, which the model already has.
- **What changes in the model.** Its valves are 77 mm long and its head 125 mm tall, both too short. They become 101.5 mm and 134 mm, which puts the camshafts 30 mm higher and a little further apart. The timing belt gets its idler pulley, and the outside belt a water pump pulley, as in the manual's drawing of the front-drive engine. The rest stays as it was matched to your photos.

**1. Every part.** A model of the engine in about 70 pieces, each whole, downloaded only when someone asks to take it apart. Take it apart works from the outside, not only cut open, in the order of the workshop manual, one step at a time with the arrows or all at once:

1. the belts, and the alternator, air-conditioning compressor and power steering pump they drive
2. the intake manifold, throttle body, fuel rail and injectors
3. the heat shield and exhaust manifold
4. the plug leads, distributor and spark plugs
5. the timing belt covers
6. the timing belt, its tensioner, idler and pulleys
7. the cam cover and its gasket
8. the camshaft caps and camshafts
9. the head bolts, cylinder head and head gasket
10. the tappets, springs and valves, out of the head
11. the gearbox, starter, clutch and flywheel
12. the sump, oil strainer, oil pump and water pump
13. the pistons, rings, pins, connecting rods and their caps
14. the main bearing caps, bearings and crankshaft

Each step says what comes off and puts a label on each part. Tapping a part or its label opens a card: what it is, what it does, and its measurements from the manual. The cutaway's own Take it apart goes, as this does more.

Done on 25 Dec 2026: 77 parts in 47 named pieces, with a card for each. Every step was checked for parts running into each other on the way, and taken apart, every part is at least 5 mm from every other. The timing belt covers became hollow shells, so that the belt and its pulleys come out from under them. The water pump comes off in step 12 with the sump and oil pump, its pulley in step 5. The engine in pieces is 5.5 MB, or 3.8 MB on a phone, and is only downloaded when someone takes the engine apart.

**2. Any part on its own.** A list of all the parts by system. Choosing one shows it alone, to turn round and look at closely.

Done on 26 Dec 2026: taken apart, Parts opens the list, in eight systems: the block, crankshaft and pistons; the head, camshafts and valves; the timing belt; intake, fuel and exhaust; ignition; oil; the belts and what they drive; and the flywheel, clutch and gearbox. Choosing a part hides everything else, the stand too, and the camera goes round to it, square on to its broadest side, beside its card and clear of the buttons. It turns all the way round, and zooms in where the pointer is. The arrows under it go through the list, and Back to the engine or Escape goes back to the step it was at. A part made of many small things, such as the valve springs, keepers and seals, opens close up on the nearest of them. Taken apart, each piece is now shaded by itself, so that the clutch and flywheel, which were shaded among the gearbox and the rest, look right on their own. Seen on its own, the clutch's cover turned out to be inside out, drawn from within and black: it is the right way round now, and the model's build stops if any round part's outline is listed the wrong way.

**3. The gearbox opened up.** Its shafts, gears, synchromesh and differential. You asked for it on 26 Dec 2026.

What I checked: the Astina's 1.8 has Mazda's G25M-R gearbox. A 1996 service manual, quoted on a Protegé owners' forum, lists it for the BP twin cam with the ratios the site already had (3.307, 1.833, 1.310, 1.030 and 0.795, with a final drive of 4.105), and an MX-3 owners' guide to gearbox swaps agrees. Its layout is from Mitchell's overhaul manual for the F25M-R, G15M-R and G25M-R, written for 2001–03 cars with the same gearbox: a case in three pieces, two shafts, fifth gear under the end cover with the fifth and reverse synchromesh, and the order it comes apart in. The tightening torques, the synchro rings' wear limit and the oil are from it too. Mazda doesn't publish the tooth counts, so the model's are picked to give the real ratios, and the cards say so.

Done on 26 Dec 2026: after the crankshaft come five more steps. The end cover and fifth gear come off, then the gear case. The shafts, shift forks, reverse idler and differential lift out of the clutch housing together. The differential comes away from its drive gear. Then the forks, the idler and each shaft's gears come off, spread out along the shafts. That makes 19 steps and 100 parts. Parts lists 9 more in a new system, Inside the gearbox: fifth gear, the two shafts, the gears, the synchromesh, the shaft bearings, the shift forks, the reverse idler and the differential. Each gear has true involute teeth, helical like the real ones, and each synchromesh has its hub, sleeve and brass rings. The case is now hollow, with walls about 4 mm thick at the thinnest round everything inside it, and rings of bolts where its pieces meet, so the engine put together has a slightly fuller end cover. Shaded with the case on, the insides would be black, so they are shaded as they are once it's off. When all of a step's parts ride on one part, such as the gearbox's insides on the clutch housing or the valves on the head, the camera frames that part instead of the whole engine. The engine in pieces is now 6.8 MB, or 4.9 MB on a phone, still downloaded only when someone takes the engine apart.

## 11. The engine, how it works (asked for on 27 Dec 2026)

Three parts, in this order, each with its own preview:

**1. Turn it by hand.** In the cutaway, drag the crank pulley round and everything follows: pistons, valves, camshafts, the timing belt and the distributor. A chart shows how far the crankshaft has turned and which stroke each cylinder is on: intake, compression, power or exhaust. Fresh air and burnt gas are tinted in the cylinders.

Done on 27 Dec 2026: cut open, a panel shows the four strokes of each cylinder over two turns of the crankshaft (720°), with a line at where it is now and a mark where each plug fires, 10° before the top as at idle. Dragging along the chart, or the crankshaft pulley itself, turns the engine, and everything turns with it: pistons, crankshaft, camshafts and valves, the timing belt, which now runs round its pulleys tooth by tooth, and the distributor's rotor, under a clear cap so that it can be seen passing each contact. The arrows go a stroke at a time, the middle button turns it slowly by itself, and the arrow keys, Page Up and Down, Home and End work on the chart. Each cylinder has a number over it in the colour of its stroke: tapping one, or its row, tells what that stroke does. In the cylinders, fresh air and fuel are tinted blue and squeezed as the piston comes up, the flame spreads out from the plug, and burnt gas fades from orange to grey and thins out once the exhaust valves open. While it runs, the panel says to switch it off first. The gas takes the graphics card under half a millisecond a frame, even on a large screen. The cut-open engine is 2.71 MB, 48 KB more, or 1.83 MB on a phone.

**2. The gearbox working.** With the gearbox opened up, pick a gear from 1 to 5 or reverse. The fork slides the synchro sleeve across, the gears turn at their real ratios, and the way the power goes lights up from the clutch to the differential. The differential lets the two wheels turn at different speeds round a corner, and pressing the clutch lifts the pressure plate off the disc.

Done on 29 Dec 2026: one tap on Gearbox, on the page or on the engine, whole or cut open, puts the clutch, shafts, gears, forks and differential together without their case, and sets them turning. It changes up through the gears by itself until someone picks one. A small panel has the gears and says what happens at each moment of a change; the clutch, a pause button, the ratio and a slider to steer with are folded away under it. (At first it was a button under Take it apart, with everything on the panel. You found that too many buttons.) Measured in the browser, each gear turns the lower shaft at its real ratio, to within 0.001, and reverse turns it the other way. In reverse the idler's teeth are lined up with both its neighbours before it slides in. The clutch's lift and the difference between the wheels are shown larger than they are. The synchromesh sleeves, forks, clutch and differential gears became parts of their own in the model, which now has 114, and is 6.9 MB, or 5.0 MB on a phone. Splitting them showed that the clutch housing's open end had been closed with a lid, which went through the clutch as it came off: it is open now.

**3. A live dyno.** While the engine runs, a small chart plots power and torque against revs, with a dot that climbs the curves as the throttle is held. Only the peaks are published (92 kW at 6,000 rpm, 160 Nm at 4,000 rpm), so the curves between them are estimates, and say so.

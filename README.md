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

All processed files have their metadata removed, including GPS position.

## Use it for another car

1. Copy the project and empty `references/` and `public/media/`.
2. Add the new photos and videos, then rewrite `scripts/media.config.json` and `content.json`.
3. Run `npm run media`, then `npm run dev`.

Leave out `story` or `gallery` in `content.json` to drop that section.

## Where things are

```
content.json            text, media, colours
content.schema.json     the rules content.json is checked against
scripts/                media processing and the content check
public/media/           processed photos and videos (made by npm run media)
src/page.js             builds the HTML from content.json
src/sections/           one folder per section: template, behaviour, styles
src/lib/                shared helpers
references/             originals, kept out of git
```

The font is Archivo, under the SIL Open Font License (`src/fonts/OFL.txt`).

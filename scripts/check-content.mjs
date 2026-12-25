// Checks content.json before every build, and on its own with: npm run check
// Problems stop the build. Notes are only for information.

import { closeSync, existsSync, openSync, readSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = async (file) => JSON.parse(await readFile(path.join(root, file), 'utf8'));

export async function loadContent() {
  const content = await read('content.json').catch((error) => {
    throw new Error(`content.json can't be read. ${error.message}`);
  });
  const media = await read('src/generated/media.json').catch(() => {
    throw new Error('No processed photos or videos yet. Run: npm run media');
  });
  const { problems, notes } = check(content, media, await read('content.schema.json'));
  if (problems.length) throw new Error(`content.json needs fixing:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  return { content, media, notes };
}

function check(content, media, schema) {
  const validate = new Ajv({ allErrors: true, verbose: true }).compile(schema);
  if (!validate(content)) return { problems: validate.errors.map(explain), notes: [] };

  const problems = [];
  const notes = [];
  const exists = (file) => existsSync(path.join(root, 'public/media', file));

  const needImage = (name, where) => {
    const image = media.images[name];
    if (!image) problems.push(`${where}: there is no image called "${name}" in scripts/media.config.json, or npm run media hasn't been run.`);
    else if (!image.widths.every((w) => exists(`${name}-${w}.webp`))) problems.push(`${where}: files for "${name}" are missing. Run: npm run media`);
  };

  const { hero, viewer, interior, engine, drive, story, gallery, site } = content;
  const place = content.viewer?.place?.image;
  if (place) {
    if (!media.places?.[place]) problems.push(`viewer.place: there is no place called "${place}" under "places" in scripts/media.config.json, or npm run media hasn't been run.`);
    else if (!media.places[place].files.every(exists)) problems.push(`viewer.place: files for "${place}" are missing. Run: npm run media`);
  }
  const cuts = media.videos[hero.video];
  if (!cuts?.wide || !cuts?.phone) problems.push(`hero.video: "${hero.video}" needs a "wide" and a "phone" cut in scripts/media.config.json.`);
  else {
    for (const cut of ['wide', 'phone']) {
      for (const type of ['mp4', 'webm', 'webp']) {
        if (!exists(`${hero.video}-${cut}.${type}`)) problems.push(`hero.video: public/media/${hero.video}-${cut}.${type} is missing. Run: npm run media`);
      }
    }
  }

  if (site.shareImage && !media.images[site.shareImage]?.share) problems.push(`site.shareImage: add "share": true to "${site.shareImage}" in scripts/media.config.json, then run npm run media.`);
  if (!site.url) notes.push('site.url is empty. Fill it in when the site goes online so link previews show a picture.');

  if (viewer) {
    if (!existsSync(path.join(root, 'public', viewer.model))) problems.push(`viewer.model: public/${viewer.model} doesn't exist.`);
    if (viewer.phoneModel && !existsSync(path.join(root, 'public', viewer.phoneModel))) problems.push(`viewer.phoneModel: public/${viewer.phoneModel} doesn't exist. See scripts/model/README.md.`);
    for (const shape of ['wide', 'tall']) needImage(`${viewer.poster}-${shape}`, 'viewer.poster');
    viewer.hotspots.forEach((part, i) => part.image && needImage(part.image, `viewer.hotspots[${i}]`));
  }
  if (engine) {
    for (const file of [engine.model, engine.phoneModel, engine.inside?.model, engine.inside?.phoneModel, engine.apart?.model, engine.apart?.phoneModel].filter(Boolean)) {
      if (!existsSync(path.join(root, 'public', file))) problems.push(`engine: public/${file} doesn't exist. See scripts/model/README.md.`);
    }
    for (const shape of ['wide', 'tall']) needImage(`${engine.poster}-${shape}`, 'engine.poster');
    engine.hotspots.forEach((part, i) => part.image && needImage(part.image, `engine.hotspots[${i}]`));
    const place = engine.place.image;
    if (!media.places?.[place]) problems.push(`engine.place: there is no place called "${place}" under "places" in scripts/media.config.json, or npm run media hasn't been run.`);
    if (engine.apart) checkApart(engine.apart, problems);
  }
  if (interior && !viewer) problems.push('interior: Step inside sits in the 3D car, so it needs viewer as well.');
  else if (interior) {
    for (const shape of ['wide', 'tall']) needImage(`${interior.poster}-${shape}`, 'interior.poster');
    interior.hotspots?.forEach((part, i) => part.image && needImage(part.image, `interior.hotspots[${i}]`));
    if (interior.panorama) needImage(interior.panorama.image, 'interior.panorama.image');
  }
  if (drive && !viewer) problems.push('drive: Drive uses the paint and number plate in viewer, so it needs viewer as well.');
  else if (drive) {
    if (!existsSync(path.join(root, 'public', drive.model))) problems.push(`drive.model: public/${drive.model} doesn't exist. See scripts/model/README.md.`);
    for (const shape of ['wide', 'tall']) needImage(`${drive.poster}-${shape}`, 'drive.poster');
    if (drive.engineSound && !existsSync(path.join(root, 'public', drive.engineSound.file))) problems.push(`drive.engineSound.file: public/${drive.engineSound.file} doesn't exist.`);
  }
  story?.events.forEach((event, i) => {
    if (event.image) needImage(event.image, `story.events[${i}]`);
    if (!event.date && !event.status) notes.push(`Story event "${event.title}" is hidden until it has a date.`);
  });
  gallery?.photos.forEach((photo, i) => needImage(photo.image, `gallery.photos[${i}]`));

  return { problems, notes };
}

function explain({ instancePath, keyword, params, message, data, parentSchema }) {
  const where = instancePath.slice(1).replace(/\/(\d+)/g, '[$1]').replaceAll('/', '.') || 'top level';
  if (keyword === 'additionalProperties') return `${where}: "${params.additionalProperty}" isn't a known setting. Check the spelling.`;
  if (keyword === 'required') return `${where}: "${params.missingProperty}" is missing.`;
  if (keyword === 'dependencies') return `${where}: add "${params.missingProperty}" to describe the "${params.property}".`;
  if (keyword === 'pattern') return `${where}: "${data}" isn't valid. Expected: ${parentSchema.description ?? message}`;
  if (keyword === 'minLength') return `${where}: this can't be empty.`;
  return `${where}: ${message}.`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { notes } = await loadContent();
    console.log('content.json is fine.');
    for (const note of notes) console.log(`  Note: ${note}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

/** The engine taken apart: a step and a card for each in its model, no card for a piece that isn't in it, and each part once in the list by system. */
function checkApart(apart, problems) {
  // The list by system has every part once, and nothing else
  const listed = apart.systems.flatMap((system) => system.parts);
  const ids = new Set(apart.parts.map((part) => part.id));
  for (const id of new Set(listed)) {
    const times = listed.filter((other) => other === id).length;
    if (!ids.has(id)) problems.push(`engine.apart.systems: "${id}" isn't one of the parts.`);
    else if (times > 1) problems.push(`engine.apart.systems: "${id}" is listed ${times} times.`);
  }
  for (const id of ids) if (!listed.includes(id)) problems.push(`engine.apart.systems: the part "${id}" isn't in any system.`);
  for (const file of [apart.model, apart.phoneModel].filter(Boolean)) {
    const model = path.join(root, 'public', file);
    if (!existsSync(model)) continue; // said already
    const { scenes, nodes = [] } = glbJson(model);
    const steps = scenes?.[0]?.extras?.steps;
    if (steps !== apart.steps.length) problems.push(`engine.apart.steps: public/${file} comes apart in ${steps} steps, but there are titles for ${apart.steps.length}.`);
    const pieces = new Set(nodes.map((node) => node.extras?.piece).filter(Boolean));
    const cards = new Set(apart.parts.map((part) => part.id));
    for (const piece of pieces) if (!cards.has(piece)) problems.push(`engine.apart.parts: public/${file} has a piece "${piece}" with no card.`);
    for (const card of cards) if (!pieces.has(card)) problems.push(`engine.apart.parts: there is a card for "${card}", which isn't a piece in public/${file}.`);
  }
}

/** The description at the start of a .glb file, without reading the rest of it. */
function glbJson(file) {
  const handle = openSync(file, 'r');
  try {
    const head = Buffer.alloc(20);
    readSync(handle, head, 0, 20, 0);
    const length = head.readUInt32LE(12);
    const json = Buffer.alloc(length);
    readSync(handle, json, 0, length, 20);
    return JSON.parse(json.toString('utf8'));
  } finally {
    closeSync(handle);
  }
}

import { startHero } from './sections/hero/hero.js';
import { startMenu } from './sections/menu/menu.js';
import { startFacts } from './sections/facts/facts.js';
import { startShowreel } from './sections/showreel/showreel.js';
import { startStage } from './sections/viewer/viewer.js';
import { startStory } from './sections/story/story.js';
import { startGallery } from './sections/gallery/gallery.js';
import { rise, wipe } from './lib/appear.js';
import { startFlecks } from './lib/flecks.js';
import { sweepInView } from './lib/sweep.js';

const start = (selector, section) => {
  const element = document.querySelector(selector);
  if (element) section(element);
};

start('.hero', startHero);
start('.menu', startMenu);
start('.facts', startFacts);
start('.showreel', startShowreel);
for (const stage of document.querySelectorAll('.viewer-stage')) startStage(stage);
for (const picture of document.querySelectorAll('.viewer-front')) sweepInView(picture);
start('.story', startStory);
start('.gallery', startGallery);
rise(document.querySelectorAll('section > h2, .viewer-text, .event-text'));
wipe(document.querySelectorAll('.event-photo, .gallery-grid a'));
startFlecks();

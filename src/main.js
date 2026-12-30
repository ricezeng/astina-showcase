import { startHero } from './sections/hero/hero.js';
import { startMenu } from './sections/menu/menu.js';
import { startShowreel } from './sections/showreel/showreel.js';
import { startStage } from './sections/viewer/viewer.js';
import { startStory } from './sections/story/story.js';
import { startGallery } from './sections/gallery/gallery.js';
import { startFlecks } from './lib/flecks.js';

const start = (selector, section) => {
  const element = document.querySelector(selector);
  if (element) section(element);
};

start('.hero', startHero);
start('.menu', startMenu);
start('.showreel', startShowreel);
for (const stage of document.querySelectorAll('.viewer-stage')) startStage(stage);
start('.story', startStory);
start('.gallery', startGallery);
startFlecks();

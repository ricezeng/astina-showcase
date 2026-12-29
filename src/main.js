import { startHero } from './sections/hero/hero.js';
import { startMenu } from './sections/menu/menu.js';
import { startStage } from './sections/viewer/viewer.js';
import { startDrive } from './sections/drive/drive.js';
import { startStory } from './sections/story/story.js';
import { startGallery } from './sections/gallery/gallery.js';
import { startFlecks } from './lib/flecks.js';

const start = (selector, section) => {
  const element = document.querySelector(selector);
  if (element) section(element);
};

start('.hero', startHero);
start('.menu', startMenu);
for (const stage of document.querySelectorAll('.viewer-stage')) startStage(stage);
start('.drive-stage', startDrive);
start('.story', startStory);
start('.gallery', startGallery);
startFlecks();

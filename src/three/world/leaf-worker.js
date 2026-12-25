import { LEAF_PICTURES, leafPicture } from './leaf-art.js';

// Makes the pictures of the plants' leaves (see leaf-art.js) away from the page, so that the drive
// doesn't stop while they are made. Answers with none where it can't draw.

self.onmessage = ({ data: sheet }) => {
  try {
    const make = (width, height) => {
      const element = new OffscreenCanvas(width, height);
      return [element, element.getContext('2d', { willReadFrequently: true })];
    };
    const pictures = Object.fromEntries(Object.keys(LEAF_PICTURES).map((name) => [name, leafPicture(name, sheet, make)]));
    self.postMessage({ pictures }, Object.values(pictures).flatMap(({ levels }) => levels.map((level) => level.data.buffer)));
  } catch (error) {
    self.postMessage({ pictures: null, error: String(error) });
  }
};

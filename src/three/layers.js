// Layers of a scene beyond the first, which everything is on unless it says otherwise.

/** Seen only by the sun: plain copies of the car's shapes, which cast its shadow in a few draws. */
export const SUN_ONLY = 1;

/** Casts the sun's shadows away from the car, which are drawn now and then (see world/shade.js): the land, plants and buildings. */
export const FAR_SHADOW = 2;

/** Seen in the car's paint and glass: the big things round it, and every light (see world/reflect.js). */
export const REFLECTED = 3;

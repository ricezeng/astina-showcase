/** Numbers from 0 to 1 that look random but are the same each time, for things built in code. */
export function randomFrom(seed) {
  let value = seed;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

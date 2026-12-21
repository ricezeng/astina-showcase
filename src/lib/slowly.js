// Long work beside something that has to keep moving. It is written as a generator that yields
// wherever it can be interrupted, or as an async function that calls rest() there.

/** Runs a generator in one go. */
export function atOnce(work) {
  for (;;) {
    const { value, done } = work.next();
    if (done) return value;
  }
}

/** Runs a generator bit by bit. */
export async function slowly(work, rest) {
  for (;;) {
    const { value, done } = work.next();
    if (done) return value;
    await rest();
  }
}

/** Lets the page draw once this many milliseconds of work have gone by: rest.most can be changed at any time. */
export function createRest(most = 6) {
  let since = performance.now();
  const rest = async () => {
    if (performance.now() - since < rest.most) return;
    await new Promise((done) => setTimeout(done));
    since = performance.now();
  };
  return Object.assign(rest, { most });
}

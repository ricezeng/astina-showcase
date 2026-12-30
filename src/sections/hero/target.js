// The frame round what moves in the opening video, which opens the 3D view. scripts/follow.mjs has
// found out where that is a few times a second, all round the loop; in between, it is worked out here.

const SHOWN_BY = 2500; // ms: the frame comes when the video plays, or after this, round the still, which is the video's first picture

export function createTarget(button, media) {
  const paths = JSON.parse(button.dataset.follow);
  for (const path of Object.values(paths)) path.at = path.at.split(',').map((place) => place.split(' ').map((value) => value / 1e4));
  let path = null;
  let seconds = 0;
  let [across, down] = [0, 0]; // of the picture on the page

  /** From fractions of the video to pixels on the page. The video covers its box, as object-fit: cover does. */
  function onPage([x, y, w, h]) {
    const [width, height] = path.size;
    const scale = Math.max(across / width, down / height);
    return [(across - width * scale) / 2 + x * width * scale, (down - height * scale) / 2 + y * height * scale, w * width * scale, h * height * scale];
  }

  function set(values) {
    for (const [name, value] of Object.entries(values)) button.style.setProperty(`--${name}`, value.toFixed(2));
  }

  function place() {
    if (!path || !across) return;
    const { every, at } = path;
    const from = Math.floor(seconds / every) % at.length;
    const next = at[(from + 1) % at.length];
    const share = (seconds / every) % 1;
    const [x, y, w, h] = onPage(at[from].map((value, i) => value + (next[i] - value) * share));
    set({ x, y, w, h });
  }

  /** What stays the same all the way: the size that can be tapped, and on which side there is more room for the words. */
  function measure() {
    if (!path || !across) return;
    const places = path.at.map(onPage);
    const most = (i) => Math.max(...places.map((place) => place[i]));
    set({ 'most-w': most(2), 'most-h': most(3), side: across - most(0) < Math.min(...places.map(([x]) => x)) ? -1 : 1 });
    place();
  }

  new ResizeObserver(([{ contentRect }]) => {
    [across, down] = [contentRect.width, contentRect.height];
    measure();
  }).observe(media);

  const show = () => button.classList.add('is-on');
  setTimeout(show, SHOWN_BY);

  return {
    show,
    /** Stands where the thing is at the beginning of the video for this shape of screen, 'wide' or 'phone'. */
    use(shape) {
      path = paths[shape];
      seconds = 0;
      measure();
    },
    /** Goes along with a video, for as long as that is on the page. */
    follow(video) {
      video.addEventListener('playing', show, { once: true });
      const next = () => video.requestVideoFrameCallback
        ? video.requestVideoFrameCallback((_, { mediaTime }) => step(mediaTime))
        : requestAnimationFrame(() => step(video.currentTime));
      const step = (time) => {
        if (!video.isConnected) return;
        seconds = time;
        place();
        next();
      };
      next();
    },
  };
}

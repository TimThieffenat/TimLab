// Makes the guitar strings between the sections vibrate when the pointer crosses them.

const STILL = 'M0 5H100';
const LIFE = 1400; // ms before a plucked string is still again

export function start() {
  const strings = [...document.querySelectorAll('[data-string]')].map((svg, i) => ({
    svg,
    paths: svg.querySelectorAll('path'),
    hertz: 9 + i * 1.5, // slow enough to be seen; thin strings go faster
    pluck: null,
  }));
  let moving = false;
  let frame = 0;
  let last = null;

  const shape = ({ paths }, d) => paths.forEach((path) => path.setAttribute('d', d));

  function draw(now) {
    frame = 0;
    for (const string of strings) {
      if (!string.pluck) continue;
      const { x, size, at } = string.pluck;
      const age = now - at;
      if (age > LIFE || !moving) {
        string.pluck = null;
        shape(string, STILL);
        continue;
      }
      const swing = size * Math.exp(-age / 300) * Math.cos((age / 1000) * string.hertz * 2 * Math.PI);
      // A curve only reaches half way to its control point, hence the 2.
      shape(string, `M0 5Q${x} ${5 + 2 * swing} 100 5`);
      frame ||= requestAnimationFrame(draw);
    }
  }

  document.addEventListener('pointermove', ({ clientX, clientY }) => {
    const before = last;
    last = clientY;
    if (!moving || before === null || before === clientY) return;
    for (const string of strings) {
      const box = string.svg.getBoundingClientRect();
      const line = box.top + box.height / 2;
      if (before < line === clientY < line) continue;
      if (clientX < box.left || clientX > box.right) continue;
      const force = Math.min(12, 4 + Math.abs(clientY - before) / 6);
      string.pluck = {
        x: ((clientX - box.left) / box.width) * 100,
        size: clientY > before ? force : -force,
        at: performance.now(),
      };
      frame ||= requestAnimationFrame(draw);
    }
  });
  // Scrolling moves the strings under a pointer that did not move: forget where it was.
  document.addEventListener('scroll', () => (last = null), { passive: true });

  return (on) => (moving = on);
}

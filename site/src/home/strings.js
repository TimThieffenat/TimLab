// Makes the guitar strings between the sections vibrate when the pointer crosses them or when they come on screen.
// A click on a string plays it.

const STILL = 'M0 5H100';
const LIFE = 1400; // ms before a plucked string is still again
const NOTES = [40, 45, 50, 55, 59, 64]; // the open strings of a guitar, from the thickest
const REACH = 14; // pixels around a string where a click plays it

// The sound of a plucked string, computed (Karplus-Strong): a short noise goes round and round, a little softer each time.
// `place` is where it is plucked, from 0 to 1: near an end, the sound is brighter.
export function pluckedString(hertz, rate, place = 0.5, seconds = 2.5) {
  const samples = new Float32Array(Math.round(rate * seconds));
  const turn = Math.round(rate / hertz);
  const dull = Math.round(2 + 10 * Math.min(place, 1 - place));
  const noise = Array.from({ length: turn }, () => Math.random() * 2 - 1);
  for (let n = 0; n < turn; n++) {
    for (let k = 0; k < dull; k++) samples[n] += noise[(n + k) % turn] / Math.sqrt(dull);
  }
  for (let n = turn + 1; n < samples.length; n++) samples[n] = 0.498 * (samples[n - turn] + samples[n - turn - 1]);
  const fade = Math.round(rate * 0.2);
  for (let n = 1; n <= fade; n++) samples[samples.length - n] *= n / fade;
  return samples;
}

export function start() {
  const strings = [...document.querySelectorAll('[data-string]')].map((svg, i) => ({
    svg,
    paths: svg.querySelectorAll('path'),
    hertz: 9 + i * 1.5, // slow enough to be seen; thin strings go faster
    midi: NOTES[i % NOTES.length],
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

  function pluck(string, x, size) {
    if (!moving) return;
    string.pluck = { x: x * 100, size, at: performance.now() };
    frame ||= requestAnimationFrame(draw);
  }

  // The string under the pointer, and where along it, from 0 to 1.
  function under({ clientX, clientY, target }) {
    if (target.closest?.('a, button, input, select, canvas')) return [];
    for (const string of strings) {
      const box = string.svg.getBoundingClientRect();
      const x = (clientX - box.left) / box.width;
      if (x >= 0 && x <= 1 && Math.abs(clientY - box.top - box.height / 2) < REACH) return [string, x];
    }
    return [];
  }

  let audio;
  document.addEventListener('click', (event) => {
    const [string, x] = under(event);
    if (!string) return;
    pluck(string, x, 12);
    audio ??= new AudioContext();
    audio.resume();
    const samples = pluckedString(440 * 2 ** ((string.midi - 69) / 12), audio.sampleRate, x);
    const buffer = new AudioBuffer({ length: samples.length, sampleRate: audio.sampleRate });
    buffer.copyToChannel(samples, 0);
    const volume = new GainNode(audio, { gain: 0.35 });
    volume.connect(audio.destination);
    const source = new AudioBufferSourceNode(audio, { buffer });
    source.connect(volume);
    source.start();
  });

  // Fingers never cross a string without touching it: each one also moves when it arrives.
  const arrivals = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      arrivals.unobserve(target);
      pluck(strings.find(({ svg }) => svg === target), 0.2, 9);
    }
  }, { rootMargin: '0px 0px -15% 0px' });
  for (const { svg } of strings) arrivals.observe(svg);

  document.addEventListener('pointermove', (event) => {
    const { clientX, clientY } = event;
    document.documentElement.style.cursor = under(event)[0] ? 'pointer' : '';
    const before = last;
    last = clientY;
    if (!moving || before === null || before === clientY) return;
    for (const string of strings) {
      const box = string.svg.getBoundingClientRect();
      const line = box.top + box.height / 2;
      if (before < line === clientY < line) continue;
      if (clientX < box.left || clientX > box.right) continue;
      const force = Math.min(12, 4 + Math.abs(clientY - before) / 6);
      pluck(string, (clientX - box.left) / box.width, clientY > before ? force : -force);
    }
  });
  // Scrolling moves the strings under a pointer that did not move: forget where it was.
  document.addEventListener('scroll', () => (last = null), { passive: true });

  return (on) => (moving = on);
}

// Plays the recorded guitar and bass of the apps. Each recording serves for the notes around it, played faster or slower.
//   play('guitar', () => ({ hits, length }) or null, { onHit, onEnd })
// asks for the next phrase just before the current one ends, so that a loop has no gap. One thing plays at a time.
const files = import.meta.glob('./samples/*.mp3', { eager: true, query: '?url', import: 'default' });

let ctx;
let output;
const loading = {};
let current; // { voices, timers, onEnd }

function load(instrument) {
  return (loading[instrument] ??= Promise.all(
    Object.entries(files).filter(([path]) => path.includes(`/${instrument}-`)).map(async ([path, url]) => {
      const answer = await fetch(url);
      if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
      return { midi: Number(path.match(/-(\d+)\./)[1]), buffer: await ctx.decodeAudioData(await answer.arrayBuffer()) };
    }),
  ).catch((error) => {
    delete loading[instrument]; // so that the next click tries again
    throw error;
  }));
}

function sound(recordings, { midi, at, length, gain, cents = 0 }) {
  const { midi: recorded, buffer } = recordings.reduce((a, b) => (Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a));
  const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: 2 ** ((midi - recorded + cents / 100) / 12) });
  const volume = new GainNode(ctx, { gain });
  volume.gain.setValueAtTime(gain, at + length);
  volume.gain.exponentialRampToValueAtTime(0.001, at + length + 0.09);
  source.connect(volume).connect(output);
  source.start(at);
  source.stop(at + length + 0.1);
  return { source, volume };
}

export function stop() {
  if (!current) return;
  const { voices, timers, onEnd } = current;
  current = null;
  timers.forEach(clearTimeout);
  for (const { source, volume } of voices) {
    // A short fade: a sudden stop clicks.
    volume.gain.cancelScheduledValues(0);
    volume.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
    source.stop(ctx.currentTime + 0.08);
  }
  onEnd?.();
}

export async function play(instrument, nextPhrase, { onHit, onEnd } = {}) {
  stop();
  const mine = (current = { voices: new Set(), timers: new Set(), onEnd });
  // Browsers only allow sound that starts in a click: no waiting before these lines.
  if (!ctx) {
    ctx = new AudioContext();
    output = new DynamicsCompressorNode(ctx);
    output.connect(ctx.destination);
  }
  ctx.resume();
  const later = (when, action) => {
    const timer = setTimeout(() => {
      mine.timers.delete(timer);
      action();
    }, Math.max(0, (when - ctx.currentTime) * 1000));
    mine.timers.add(timer);
  };
  let recordings;
  try {
    recordings = await load(instrument);
  } catch (error) {
    if (mine === current) stop();
    throw error;
  }
  if (mine !== current) return;

  let start = ctx.currentTime + 0.06;
  (function next() {
    const phrase = nextPhrase();
    if (!phrase) return later(start, stop);
    for (const hit of phrase.hits) {
      const at = start + hit.at;
      hit.notes.forEach((midi, n) => {
        const voice = sound(recordings, { midi, at: at + n * 0.012, length: hit.length, gain: hit.gain ?? 0.6, cents: hit.cents });
        mine.voices.add(voice);
        voice.source.onended = () => mine.voices.delete(voice);
      });
      if (onHit) later(at, () => onHit(hit));
    }
    start += phrase.length;
    later(start - 0.2, next);
  })();
}

// Plays a list of hits once.
export function playOnce(instrument, hits, events) {
  let phrase = { hits, length: Math.max(...hits.map(({ at, length }) => at + length)) };
  return play(instrument, () => {
    const now = phrase;
    phrase = null;
    return now;
  }, events);
}

document.addEventListener('visibilitychange', () => document.hidden && stop());

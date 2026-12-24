// The microphone, as numbers. Nothing is recorded, and nothing leaves the page.
//   const mic = await openMic((samples) => ..., () => ...);      throws if the visitor says no. The second one: it stopped by itself
//   mic.rate; mic.device; mic.close();                        openMic(..., ..., device) opens another one than the usual one
const TAP = `registerProcessor('tap', class extends AudioWorkletProcessor {
  process([[samples]]) { if (samples) this.port.postMessage(samples.slice()); return true; }
})`;

export async function openMic(onSamples, onEnd, device) {
  // The browser takes the sounds of the page out of what it hears. It must not clean the rest: the network learned with noise.
  const voice = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: device && { exact: device }, echoCancellation: true, noiseSuppression: false, autoGainControl: true } });
  const [track] = voice.getAudioTracks();
  const { sampleRate, deviceId } = track.getSettings();
  const ctx = new AudioContext({ sampleRate }); // Firefox refuses a microphone that runs at another pace
  const close = () => {
    for (const track of voice.getTracks()) track.stop();
    if (ctx.state !== 'closed') ctx.close();
  };
  try {
    const address = URL.createObjectURL(new Blob([TAP], { type: 'text/javascript' }));
    await ctx.audioWorklet.addModule(address);
    URL.revokeObjectURL(address);
    await ctx.resume();
    const tap = new AudioWorkletNode(ctx, 'tap', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
    const low = () => new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 7400 }); // ear.js keeps one sample in three
    ctx.createMediaStreamSource(voice).connect(low()).connect(low()).connect(low()).connect(tap);
    tap.port.onmessage = ({ data }) => onSamples(data);
    track.addEventListener('ended', onEnd); // unplugged, or forbidden in the settings
  } catch (error) {
    close();
    throw error;
  }
  return { rate: ctx.sampleRate, device: deviceId, close };
}

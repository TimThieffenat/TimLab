// Calls step() every stepMs of play and draw(progress, elapsed) at every frame, progress going from 0 to 1 between steps.
// speed() tells how many times faster than normal to play.
export function runClock({ stepMs, isPlaying, step, draw, speed = () => 1 }) {
  let last = 0;
  let waiting = 0; // time not yet played, in ms
  function frame(now) {
    const elapsed = Math.min(now - last, 250); // coming back to the tab must not fast-forward
    last = now;
    if (isPlaying()) waiting += elapsed * speed();
    while (isPlaying() && waiting >= stepMs) {
      waiting -= stepMs;
      step();
    }
    draw(waiting / stepMs, elapsed);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

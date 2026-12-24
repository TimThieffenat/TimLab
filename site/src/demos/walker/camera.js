// Follows the walker smoothly at any speed: the camera takes its pace too, or it would trail farther behind the faster
// it runs. Returns a function that gives the place of the camera at each frame, elapsed ms after the last one.
export function createCamera() {
  let eye = null; // a new attempt starts on the walker
  let last = 0;
  let pace = 0; // meters per ms
  return (middle, elapsed) => {
    eye ??= last = middle;
    if (elapsed) pace += ((middle - last) / elapsed - pace) * (1 - Math.exp(-elapsed / 300));
    last = middle;
    eye += pace * elapsed;
    eye += (middle - eye) * (1 - Math.exp(-elapsed / 180));
    return eye;
  };
}

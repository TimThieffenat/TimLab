// The camera behind a plane. It turns with a little delay, so the plane is seen to move first.
//   const chase = createCamera(stage.camera, game.ground.bind(game));
//   chase.follow(plane, rival, elapsed, { aim, looking, yours, end }); once per picture, planes from blend(), elapsed in ms, 0 during a pause
//   chase.cut();                                             a new round or another plane: no slide from the last place
// aim: the direction the visitor shows, or null; the camera then looks there and stays level. looking: it turns to the rival.
// yours: the visitor holds the stick, and the camera rolls with the plane. For whoever watches, it stays closer to level.
// end: once the duel is over, the plane that lost, or null: the camera leaves the chase and circles slowly around it.
import { Vector3 } from 'three';
import { calm } from '../../calm.js';
import { CRUISE, FX, UX, VX, VY, VZ, X, Y, Z, load } from './game.js';

const [BACK, OVER] = [27, 6.5]; // meters behind the plane and above it
const DOWN = 0.06; // radians: a little more land in the picture
const AWAY = 130; // meters from the wreck, at the end: closer, its smoke fills the picture
const SKY = new Vector3(0, 1, 0);

export function createCamera(camera, ground = () => -Infinity) {
  const [ahead, up, wantedAhead, wantedUp, place, right] = Array.from({ length: 6 }, () => new Vector3());
  const from = new Vector3(); // where the camera was when the duel ended
  let turn = 0;
  let fresh = true;
  let mode = '';
  let since = 0; // seconds in this mode
  let clock = 0;
  let pull = 1; // the g, smoothed
  let over = OVER; // meters above the plane
  camera.near = 1;

  return {
    cut() { fresh = true; },
    follow(plane, rival, elapsed, { aim = null, looking = false, yours = false, end = null } = {}) {
      const time = elapsed / 1000;
      const now = end ? 'end' : looking && rival ? 'look' : aim ? 'aim' : 'plane';
      if (now !== mode) [mode, since] = [now, 0];
      since += time;
      clock += time;
      if (end) {
        // From where it was to a slow circle, seen from a little above.
        if (since === time) {
          from.copy(camera.position);
          turn = Math.atan2(from.x - end[X], from.z - end[Z]);
        }
        const angle = turn + (calm ? 0 : 0.2 * since);
        place.set(end[X] + AWAY * Math.sin(angle), end[Y] + 0.4 * AWAY, end[Z] + AWAY * Math.cos(angle));
        camera.position.lerpVectors(from, place, 1 - Math.exp(-since / 0.7));
        camera.position.y = Math.max(camera.position.y, ground(camera.position.x, camera.position.z) + 3);
        ahead.set(end[X], end[Y], end[Z]).sub(camera.position).normalize();
        camera.up.copy(up.lerp(SKY, 1 - Math.exp(-time / 0.5)).normalize());
        camera.lookAt(end[X], end[Y], end[Z]);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        fresh = true; // the next duel starts behind its plane
        return;
      }
      place.set(plane[X], plane[Y], plane[Z]);
      if (mode === 'look') wantedAhead.set(rival[X], rival[Y], rival[Z]).sub(place).normalize();
      else if (mode === 'aim') wantedAhead.fromArray(aim);
      else wantedAhead.fromArray(plane, FX);
      const watching = mode === 'plane' && !yours;
      if (mode === 'plane') wantedUp.fromArray(plane, UX);
      // Straight up or down, level means nothing: only the roof counts there, so that a loop does not flip the picture.
      if (watching) wantedUp.multiplyScalar(0.35).addScaledVector(SKY, 1 - ahead.y ** 2);
      if (mode !== 'plane') wantedUp.copy(SKY);

      // Slow just after a change of mode, or the picture would jump.
      const delay = mode === 'plane' ? 0.16 : mode === 'look' ? 0.2 : 0.05 + 0.25 * Math.exp(-since / 0.4);
      const share = fresh ? 1 : 1 - Math.exp(-time / delay);
      if (ahead.dot(wantedAhead) < -0.99) wantedAhead.addScaledVector(right, 0.2); // straight behind: go around, not through
      ahead.lerp(wantedAhead, share).normalize();
      // Carry the roof along with the look, then turn it around the look toward where it should be, on the shortest side.
      if (fresh) up.copy(wantedUp);
      right.crossVectors(ahead, up);
      if (right.lengthSq() < 1e-4) right.set(1, 0, 0).addScaledVector(ahead, -ahead.x); // looking along the roof
      right.normalize();
      up.crossVectors(right, ahead);
      const roll = Math.atan2(wantedUp.dot(right), wantedUp.dot(up)) * (fresh ? 1 : 1 - Math.exp(-time / (watching ? 0.45 : Math.max(0.22, delay))));
      up.multiplyScalar(Math.cos(roll)).addScaledVector(right, Math.sin(roll));
      right.crossVectors(ahead, up);

      const speed = Math.hypot(plane[VX], plane[VY], plane[VZ]);
      pull += (load(plane) - pull) * (fresh ? 1 : 1 - Math.exp(-time / 0.15));
      over += ((mode === 'look' ? 2 * OVER : OVER) - over) * (fresh ? 1 : share); // higher, or the plane would hide its rival
      fresh = false;
      camera.position.copy(place).addScaledVector(ahead, -(BACK + 0.05 * (speed - CRUISE))).addScaledVector(up, over);
      camera.position.y = Math.max(camera.position.y, ground(camera.position.x, camera.position.z) + 3);
      camera.up.copy(up);
      camera.lookAt(place.copy(camera.position).add(ahead));
      camera.rotateX(-DOWN);
      if (!calm && pull > 5) { // the air shakes the plane in a hard turn
        const shake = 0.0012 * (pull - 5);
        camera.rotateX(shake * Math.sin(clock * 71));
        camera.rotateY(shake * Math.sin(clock * 53));
      }
      // The faster, the wider. A phone held upright needs more height to see as much on the sides.
      const wide = (camera.aspect < 1 ? 72 : 54) + (calm ? 0 : 0.08 * Math.max(0, speed - CRUISE));
      if (Math.abs(camera.fov - wide) > 0.01) camera.fov = wide;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    },
  };
}

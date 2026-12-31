// Draws a duel from behind one of its planes. The page of the game and its tile on the other pages share it.
//   const view = createDogfightView(canvas);        null without 3D
//   view.prepare(next);                             builds the land of the next duel ahead of time
//   view.setGame(game);                             a new duel: another land; a promise that ends when its land is there
//   view.step();                                    after each step of the rules
//   view.draw(planes, me, elapsed, look);           planes from blend(); look: { aim, looking, end } for the camera, or nothing
//   view.camera, view.cut(), view.gone[n]         gone: this plane blew up
import { Matrix4, Vector3 } from 'three';
import { createStage } from '../scene.js';
import { createCamera } from './camera.js';
import { createEffects } from './effects.js';
import { FX, LAND, THROTTLE, UX, X } from './game.js';
import { buildPlane } from './plane.js';
import { buildWorld } from './world.js';

export function createDogfightView(canvas) {
  const stage = createStage(LAND, 2048, { bloom: 0.35, daylight: 0.65, vignette: 0.3, air: { sun: [0.62, 0.13, -0.77] } });
  if (!stage) return null;
  const models = [0, 1].map((n) => buildPlane(n));
  stage.scene.add(...models);
  stage.front.add(...models.map((model) => model.lights));
  const effects = createEffects(stage, models);
  const [nose, roof, wing, turn] = [new Vector3(), new Vector3(), new Vector3(), new Matrix4()];
  let game;
  let world;
  let ahead, coming; // the next duel, and its land
  const chase = createCamera(stage.camera, (x, z) => game.ground(x, z));
  return {
    camera: stage.camera,
    cut: () => chase.cut(),
    gone: effects.gone,
    // Builds the land of the next duel while this one goes on: it takes a second or two.
    prepare(next) {
      if (coming !== world) coming?.dispose();
      ahead = next;
      coming = buildWorld(stage, next);
    },
    setGame(next) {
      if (next !== ahead) this.prepare(next);
      game = next;
      world?.dispose();
      world = coming;
      world.show();
      effects.clear();
      chase.cut();
      return world.ready;
    },
    step: () => effects.step(game, world.high),
    draw(planes, me, elapsed, look = {}) {
      planes.forEach((plane, n) => {
        nose.fromArray(plane, FX);
        roof.fromArray(plane, UX);
        wing.crossVectors(nose, roof);
        models[n].position.fromArray(plane, X);
        models[n].quaternion.setFromRotationMatrix(turn.makeBasis(wing, roof, nose.negate()));
        models[n].burn(plane[THROTTLE], elapsed);
        models[n].visible = models[n].lights.visible = !effects.gone[n]; // its lamps and flames are drawn apart
      });
      chase.follow(planes[me], planes[1 - me], elapsed, look);
      stage.shade(models[me].position, 15); // a sharp shadow on the plane we follow
      world.update(elapsed, stage.camera);
      effects.update(elapsed, planes);
      stage.render(canvas);
    },
  };
}

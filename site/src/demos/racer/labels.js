import { t } from '../../translate.js';
import { oval } from './game.js';

// Every input has a name: for a ray, the angle between it and the front of the car.
export const labels = (rays) => ({
  inputs: [
    ...oval(rays).map(([x, y], n) => {
      if (n === 0) return 'Behind';
      if (n === rays / 2) return 'Ahead';
      return t(y < 0 ? '{n}° left' : '{n}° right', { n: Math.round((Math.atan2(Math.abs(y), x) * 180) / Math.PI) });
    }),
    'Speed', 'Slide', 'Wheel',
  ],
  outputs: ['Straight', 'Left', 'Right', 'Brake', 'Brake left', 'Brake right'],
});

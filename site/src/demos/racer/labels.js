import { t } from '../../translate.js';
import { eyes } from './game.js';

// Every input has a name: for a ray, the angle between it and the front of the car.
export const labels = (rays) => ({
  inputs: [
    ...eyes(rays).map(([x, y]) => {
      if (Math.abs(y) < 1e-9) return x < 0 ? 'Behind' : 'Ahead';
      return t(y < 0 ? '{n}° left' : '{n}° right', { n: Math.round((Math.atan2(Math.abs(y), x) * 180) / Math.PI) });
    }),
    'Speed', ...(rays > 8 ? [] : ['Slide', 'Wheel']),
  ],
  outputs: ['Straight', 'Left', 'Right', 'Brake', 'Brake left', 'Brake right'],
});

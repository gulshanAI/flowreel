import type { Easing } from '../model/types';

// A damped spring (damping ratio 0.45) whose swing has died to 1/1000 by x = 1, nudged to land exactly on 1.
const SPRING_DAMPING = 0.45;
const SPRING_DECAY = Math.log(1000);
const SPRING_FREQUENCY = (SPRING_DECAY / SPRING_DAMPING) * Math.sqrt(1 - SPRING_DAMPING ** 2);
const springRaw = (x: number) =>
  1 - Math.exp(-SPRING_DECAY * x) * (Math.cos(SPRING_FREQUENCY * x) + (SPRING_DECAY / SPRING_FREQUENCY) * Math.sin(SPRING_FREQUENCY * x));
const SPRING_MISS = 1 - springRaw(1);

export function ease(name: Easing, x: number): number {
  const t = Math.min(1, Math.max(0, x));
  switch (name) {
    case 'linear':
      return t;
    case 'easeIn':
      return t * t * t;
    case 'easeOut':
      return 1 - Math.pow(1 - t, 3);
    case 'easeInOut':
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    case 'back': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }
    case 'spring':
      return t >= 1 ? 1 : springRaw(t) + t * SPRING_MISS;
  }
}

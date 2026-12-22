// Pong rules: exact copy of workshop/games/pong.py. Change one and you must change the other.

export const SIZE = 16; // side of the square field; the ball is a 1x1 square
export const PADDLE = 3; // paddle height; paddles are 1 wide and stand against the left and right edges
const PADDLE_SPEED = 0.4; // per step, like all speeds
const SERVE_SPEED = 0.5;
const SPEED_UP = 0.03; // added at each hit
const MAX_SPEED = 0.9; // below 1, so the ball cannot jump over a paddle
const WIN = 5;
const MAX_STEPS = 3000; // two and a half minutes: two perfect players would never stop
export const STEP_MS = 50;

const MOVES = [0, -PADDLE_SPEED, PADDLE_SPEED]; // stay, up, down

export class Pong {
  constructor(rng = Math.random) {
    this.rng = rng;
    this.paddles = [(SIZE - PADDLE) / 2, (SIZE - PADDLE) / 2]; // top of each paddle, left then right
    this.score = [0, 0];
    this.steps = 0;
    this.done = false;
    this.serve();
  }

  serve() {
    this.x = this.y = (SIZE - 1) / 2; // top left corner of the ball
    this.vx = this.rng() < 0.5 ? -SERVE_SPEED : SERVE_SPEED;
    this.vy = (this.rng() - 0.5) * SERVE_SPEED;
  }

  // From -1 to 1: ball position and speed, own paddle, other paddle. Mirrored for the right player.
  observe(player = 0) {
    const side = player === 0 ? 1 : -1;
    const middle = (SIZE - 1) / 2;
    const reach = (SIZE - PADDLE) / 2;
    return [
      (side * (this.x - middle)) / middle,
      (this.y - middle) / middle,
      (side * this.vx) / MAX_SPEED,
      this.vy / MAX_SPEED,
      (this.paddles[player] - reach) / reach,
      (this.paddles[1 - player] - reach) / reach,
    ];
  }

  step(actions) {
    this.paddles = this.paddles.map((top, player) =>
      Math.min(Math.max(top + MOVES[actions[player]], 0), SIZE - PADDLE),
    );

    const before = this.x;
    this.x += this.vx;
    this.y += this.vy;
    if (this.y < 0 || this.y > SIZE - 1) {
      this.y = this.y < 0 ? -this.y : 2 * (SIZE - 1) - this.y;
      this.vy = -this.vy;
    }

    if (before > 1 && this.x <= 1) this.hit(0, 1);
    else if (before < SIZE - 2 && this.x >= SIZE - 2) this.hit(1, SIZE - 2);

    this.steps++;
    const rewards = [0, 0];
    if (this.x < 0 || this.x > SIZE - 1) {
      const winner = this.x < 0 ? 1 : 0;
      this.score[winner]++;
      rewards[winner] = 1;
      rewards[1 - winner] = -1;
      this.serve();
    }
    this.done = Math.max(...this.score) === WIN || this.steps === MAX_STEPS;
    return rewards;
  }

  // Sends the ball back if the paddle is there: the farther from its middle, the steeper.
  hit(player, wall) {
    const offset = (this.y - this.paddles[player] - (PADDLE - 1) / 2) / ((PADDLE + 1) / 2);
    if (Math.abs(offset) >= 1) return;
    const speed = Math.min(Math.abs(this.vx) + SPEED_UP, MAX_SPEED);
    this.x = wall;
    this.vx = player === 0 ? speed : -speed;
    this.vy = offset * speed; // 45 degrees at most
  }
}

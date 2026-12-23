// What the "How it learned" section shows for each project: its curves and the moments worth pointing at.
// The numbers come from src/data/history/<project>.json, written by workshop/train.py: one row every few games,
// { games, loss, score, decisions }, each value being the mean since the row before.
// A project with several networks has a folder instead, and gets { <file name>: rows }.
// Walker is written by workshop/train_walker.py: for each walker and each goal, { reward: one per generation, distance: [generation, meters] }.

const STEP_SECONDS = 0.05;
const HOLD = 4; // steps each decision of Pong lasts in training

const linesOf = (networks) => (history, value) => networks.map(([name, file]) => ({ name, points: history[file].map((row) => [row.games, row[value]]) }));

// The networks of Racer, from the smallest to the largest.
const drivers = linesOf([
  ['8 neurons, 8 lines of sight', '8-8'],
  ['16 neurons, 12 lines', '12-16'],
  ['32 neurons, 20 lines', '20-32'],
  ['2 × 32 neurons, 32 lines', '32-32x32'],
]);
// Four of the networks of Snake: the same size, 32 neurons, but they do not see as far.
const snakes = linesOf([['Sees 1 cell', '1-32'], ['3 cells', '3-32'], ['10 cells', '10-32'], ['The whole board', '0-32']]);

// The three sizes of Maze.
const mazes = linesOf([['8 × 8 squares', '8'], ['12 × 12', '12'], ['16 × 16', '16']]);
// The two goals of Walker.
const walkers = (goals, pointsOf) => [['Endless', 'endless'], ['100 meters', '100m']].map(([name, goal]) => ({ name, points: pointsOf(goals[goal]) }));

// history: the rows above. stages: the checkpoints of src/data/<project>, { games, score }.
export const measures = {
  pong: ({ history, stages }) => [
    {
      name: 'Length of a game',
      unit: 's',
      points: history.map(({ games, decisions }) => [games, decisions * HOLD * STEP_SECONDS]),
      text: 'Playing against itself, the AI wins as much as it loses, so its score says nothing. What shows its progress is how long both sides keep the ball in play.',
      moments: [
        { at: 50, title: 'Points end at once', text: 'Most moves are still random, to try everything. The ball goes past the paddles almost every time.' },
        { at: 135, title: 'Everything takes off', text: 'The random moves fade out by game 150, and what it has learned finally shows. Games get about four times longer.' },
        { at: 390, title: 'As good as it gets', text: 'Games now last around a minute. More training no longer changes much.' },
      ],
    },
    {
      name: 'Loss',
      points: history.map(({ games, loss }) => [games, loss]),
      digits: 3,
      reach: 1,
      text: 'The loss measures how wrong the AI is when it predicts how a point will end. Each lesson moves the weights a little to bring it down.',
      moments: [
        { at: 72, title: 'Up is not always bad', text: 'It starts to return the ball and discovers situations it has never seen. Its predictions get worse while its game gets better.' },
        { at: 150, title: 'The fastest progress', text: 'Rallies are now part of what it knows, and its mistakes shrink quickly.' },
        { at: 500, title: 'Never zero', text: 'It cannot fully guess what the other side will do, so a small error always remains.' },
      ],
    },
    {
      name: 'Wins against its other stages',
      unit: '%',
      points: stages.map(({ games, score }) => [games, score]),
      raw: true,
      text: 'Ten versions of the AI were saved during training. At the end, each one played all the others, twenty games per pair.',
      moments: [
        { at: 0, title: 'A beginner', text: 'Before any training, it wins about one game in a hundred.' },
        { at: 150, title: 'The best of the ten', text: 'With 69% of wins, this early version beats the later ones on average.' },
        { at: 600, title: 'Longer is not always better', text: 'The last version wins 59% of its games. Most of the skill was there by game 150.' },
      ],
    },
  ],
  snake: ({ history }) => [
    {
      name: 'Apples eaten',
      xName: 'Generations',
      reach: 1,
      lines: snakes(history, 'score'),
      text: 'How many apples the AI eats in a game, on a board of 12 by 12, where a full board is 141. These four networks have the same size, one layer of 32 neurons. Only their sight differs.',
      moments: [
        { at: 10, line: 3, title: 'The first apples', text: 'After ten generations, it lives a little longer and eats a few apples.' },
        { at: 40, line: 3, title: 'It takes off', text: 'By generation 40, the one that sees the whole board averages 136 apples. It took 40,000 games: 64 copies, 16 games each, 40 times.' },
        { at: 52, line: 2, title: 'One step back', text: 'With 10 cells of sight, the score falls from 44 apples to 24. Each generation is judged on only 16 games, so luck can point the wrong way. It recovers within twenty generations.' },
        { at: 150, line: 0, title: 'A short sight stops early', text: 'With 1 cell of sight, it stays under 40 apples. It cannot see that it is locking itself in, and more training hardly helps.' },
      ],
    },
    {
      name: 'Boards filled',
      xName: 'Generations',
      unit: '%',
      reach: 2,
      lines: snakes(history, 'full'),
      text: 'How many games end with a full board, the only way to win. There is no loss here: evolution only needs to know which copies did best. Each point comes from 50 games, so the curves are smoothed.',
      moments: [
        { at: 30, line: 3, title: 'The first full board', text: 'At generation 30, 1 game out of 50 ends with a full board. From here on, the big reward for winning has something to push.' },
        { at: 60, line: 3, title: 'From rare to usual', text: 'Thirty generations later, it wins more than 4 games out of 5. The rest of the training goes into the last few.' },
        { at: 140, line: 2, title: '10 cells are not quite enough', text: 'It wins 3 games out of 4. What lies beyond its sight still catches it out now and then.' },
        { at: 190, line: 1, title: 'Never once', text: 'With 3 cells of sight or fewer, not one of the test games ends with a full board.' },
      ],
    },
  ],
  racer: ({ history }) => [
    {
      name: 'Road covered',
      xName: 'Runs',
      unit: '%',
      lines: drivers(history, 'score'),
      text: 'How much of the track the car covers before it leaves the road. Every run is on a new track. The four AIs differ in the size of their network and in how many lines they see the road with.',
      moments: [
        { at: 100, line: 1, title: 'Straight into the grass', text: 'At first most moves are random. The car leaves the road almost at once, and that ends the run.' },
        { at: 220, line: 2, title: 'It clicks', text: 'In a few dozen runs, 32 neurons go from the first turn to the finish line.' },
        { at: 400, line: 0, title: 'The small one takes longer', text: 'With 8 neurons and 8 lines, the same progress comes about 200 runs later.' },
        { at: 900, line: 2, title: 'Not quite 100%', text: 'A few moves stay random until the end of the training, and one bad move in a turn is enough. Without them, all four finish.' },
      ],
    },
    {
      name: 'Loss',
      xName: 'Runs',
      digits: 3,
      reach: 1,
      lines: drivers(history, 'loss'),
      text: 'The loss measures how wrong the AI is when it predicts the points it will still earn on the road.',
      moments: [
        { at: 250, line: 0, title: 'Easy to predict', text: 'The car goes off the road almost every time. A bad driver is no surprise.' },
        { at: 400, line: 0, title: 'It drives better, the loss goes up', text: 'It now goes far, so there are many more points to predict, and more room for error. In this kind of training, a rising loss can be good news.' },
        { at: 900, line: 3, title: 'It settles', text: 'The learning rate falls to almost nothing at the end, and the loss stops moving.' },
      ],
    },
  ],
  walker: ({ history: { 'person-human-2': goals } }) => [
    {
      name: 'Distance walked',
      xName: 'Generations',
      unit: 'm',
      lines: walkers(goals, ({ distance }) => distance),
      raw: true,
      text: 'How far a person on two human legs gets, on average over 20 attempts. There is one network for each goal: walk for 3 minutes without falling, or cross the line at 100 meters.',
      moments: [
        { at: 50, line: 0, title: 'Falling over', text: 'For a hundred generations, the one that must never fall hardly leaves the starting point.' },
        { at: 125, line: 0, title: 'It finds its balance', text: 'In 25 generations, it goes from 3 meters to 177. Once it can stay up, every step adds distance.' },
        { at: 200, line: 0, title: 'One step back', text: 'A new generation is not always better than the last. This one covers 157 meters, and the next ones make up for it.' },
        { at: 400, line: 1, title: 'Always there, and faster', text: 'From generation 125, the racer reaches the line every time, so its curve is flat. But it keeps gaining speed: 43.2 seconds at generation 150, 29.5 at the end.' },
      ],
    },
    {
      name: 'Reward',
      xName: 'Generations',
      digits: 2,
      reach: 10,
      lines: walkers(goals, ({ reward }) => reward.map((value, generation) => [generation, value])),
      text: 'There is no loss here. At each generation, 128 slightly different copies of the network all try to walk, and the weights move toward the best ones. Each goal has its own reward, so compare the shapes of the two curves, not their heights.',
      moments: [
        { at: 25, line: 0, title: 'Nothing to copy yet', text: 'Every copy falls almost at once, so there is little to tell them apart.' },
        { at: 100, line: 0, title: 'Longer attempts', text: 'From generation 100, attempts last 10 seconds instead of 5. The reward drops at first: it now has to stay up twice as long.' },
        { at: 350, line: 1, title: 'Slow polishing', text: 'The racer has long been reaching the line. What still grows, little by little, is its speed.' },
      ],
    },
  ],
  flappy: ({ history }) => [
    {
      name: 'Gates passed',
      xName: 'Generations',
      lines: [['The whole flock, on average', 'average'], ['The best bird', 'best']].map(([name, key]) => ({ name, points: history.map((row) => [row.generation, row[key]]) })),
      text: 'How many gates the birds pass before they crash. Each generation has 100 birds and flies three new courses, which stop at 100 gates. There is no loss here: evolution only needs to know who flies the farthest. The curve is smoothed and reads lower than the numbers under the generations above, which come from 12 other flights.',
      moments: [
        { at: 10, line: 0, title: 'Almost all of them fall', text: 'Ten generations in, a bird passes about two gates on average. The best ones pass ten, and that is enough to choose the parents.' },
        { at: 40, line: 0, title: 'The good weights spread', text: 'The children of the best birds now fill the flock. In thirty generations, the average has grown about fivefold.' },
        { at: 88, line: 1, title: 'The end of the course', text: 'For the first time, one bird passes all 100 gates on its three flights. The curve is smoothed, so its peak looks lower.' },
        { at: 190, line: 0, title: 'The flock catches up', text: 'The random changes are now almost ten times smaller than at the start, so fewer children crash because of them. The average climbs toward the best bird.' },
      ],
    },
  ],
  maze: ({ history }) => [
    {
      name: 'Steps to the exit',
      lines: mazes(history, 'steps'),
      text: 'How many steps the cube needs to get out, on average over the three mazes of each size. Bumping into a wall counts as a step too.',
      moments: [
        { at: 5, line: 2, title: 'Lost', text: 'The table is almost empty, so it tries everything. In the large mazes, it takes about a thousand steps to stumble on the exit.' },
        { at: 40, line: 0, title: 'The small mazes are solved', text: 'After about 40 games, it gets out of the 8 by 8 mazes in 30 steps or so. The shortest way takes 28.7 on average.' },
        { at: 80, line: 1, title: 'A bigger maze takes longer', text: 'The 12 by 12 mazes need twice as many games to get there.' },
        { at: 170, line: 2, title: 'The shortest way', text: 'It no longer tries moves at random. In all nine mazes, it takes the shortest way: 54 steps on average in the largest ones.' },
      ],
    },
    {
      name: 'Known squares',
      unit: '%',
      lines: mazes(history, 'known'),
      text: 'The share of the squares from where the cube knows a way to the exit. There is no loss here, because there is no network: it fills in a table, square by square.',
      moments: [
        { at: 20, line: 1, title: 'From the exit backward', text: 'Each game teaches it about one more square on the way, always closer to the start.' },
        { at: 60, line: 0, title: 'It stops exploring', text: 'Once it has a good way, it keeps taking it, and learns almost nothing new.' },
        { at: 190, line: 2, title: 'Two thirds stay unknown', text: 'In the largest mazes, it only knows a way out from a third of the squares. That is all it needs to go from the start to the exit.' },
      ],
    },
  ],
};

// Mean of each point and its neighbors, so that the trend shows through the noise.
export function smooth(points, reach = 3) {
  return points.map(([x], i) => {
    const near = points.slice(Math.max(0, i - reach), i + reach + 1);
    return [x, near.reduce((sum, [, y]) => sum + y, 0) / near.length];
  });
}

// Everything the page needs to draw a measure. Rows without a value are left out: nothing was measured there.
// A measure has either points, or several named lines with the same x.
export function prepare({ points, lines = [{ points }], raw = false, reach, digits = 0, unit = '', xName = 'Games played', ...rest }) {
  const known = (_, row) => lines.every((line) => line.points[row][1] !== null);
  const measured = lines.map((line) => line.points.filter(known));
  const drawn = raw ? measured : measured.map((line) => smooth(line, reach));
  const nearest = ({ at, line = 0 }) => drawn[line].reduce((best, point) => (Math.abs(point[0] - at) < Math.abs(best[0] - at) ? point : best));
  return {
    ...rest,
    unit,
    digits,
    xName,
    names: lines.map(({ name }) => name).filter(Boolean),
    lines: drawn,
    noise: raw || lines.length > 1 ? [] : measured[0],
    moments: rest.moments.map((moment) => ({ ...moment, point: nearest(moment) })),
  };
}

// The color of a line, from 0, the darkest, to 3, the brightest: as far apart as their number allows.
export const stepOf = (line, count) => Math.round((line * 3) / (count - 1));

export const say = (value, { digits, unit }) => value.toLocaleString('en', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + (unit === '%' ? '%' : unit && ` ${unit}`);

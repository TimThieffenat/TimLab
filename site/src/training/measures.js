// What the "How it learned" section shows for each project: its curves and the moments worth pointing at.
// The numbers come from src/data/history/<project>.json, written by workshop/train.py: one row every few games,
// { games, loss, score, decisions }, each value being the mean since the row before.
// A project with several networks has a folder instead, and gets { <file name>: rows }.
// Digits is written by workshop/train_digits.py: { seen, score, loss }, seen being the digits it has learned from. Rocket, by train_rocket.py, with sounds.
// Walker is written by workshop/train_walker.py: for each walker and each goal, { reward: one per generation, distance: [generation, meters] }.

const STEP_SECONDS = 0.05;
const HOLD = 4; // steps each decision of Pong lasts in training

const linesOf = (networks) => (history, value) => networks.map(([name, file]) => ({ name, points: history[file].map((row) => [row.games, row[value]]) }));

// The networks of Racer, from the smallest to the largest.
const drivers = linesOf([
  ['8 neurons, 8 lines of sight', '8-8'],
  ['16 neurons, 11 lines', '12-16'],
  ['32 neurons, 19 lines', '20-32'],
  ['2 × 32 neurons, 31 lines', '32-32x32'],
]);
// Four of the networks of Snake: the same size, 32 neurons, but they do not see as far.
const snakes = linesOf([['Sees 1 cell', '1-32'], ['3 cells', '3-32'], ['10 cells', '10-32'], ['The whole board', '0-32']]);

// The three sizes of Maze.
const mazes = linesOf([['8 × 8 squares', '8'], ['12 × 12', '12'], ['16 × 16', '16']]);
// The four sizes of Cat and Mouse.
const hunts = [['64 neurons', '64'], ['128 neurons', '128'], ['2 × 32 neurons', '32x32'], ['2 × 64 neurons', '64x64']];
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
        { at: 156, title: 'Everything takes off', text: 'The random moves fade out by game 150, and what it has learned finally shows. Games get more than three times longer.' },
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
        { at: 60, title: 'Up is not always bad', text: 'It starts to return the ball and discovers situations it has never seen. Its predictions get worse while its game gets better.' },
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
        { at: 0, title: 'A beginner', text: 'Before any training, it loses every game.' },
        { at: 200, title: 'The best of the ten', text: 'With 77% of wins, this early version does better than the later ones.' },
        { at: 600, title: 'Longer is not always better', text: 'The last version wins 70% of its games. Most of the skill was there by game 200.' },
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
        { at: 500, line: 0, title: 'A second training', text: 'From generation 400, the reward grows with the speed. The one that must never fall goes from 231 meters to 382 in 25 generations, and to 625 at the end.' },
        { at: 700, line: 1, title: 'Always there, and faster', text: 'From generation 125, the racer almost always reaches the line, so its curve is flat. But it keeps gaining speed: 43.2 seconds at generation 150, 29.5 at 400 and 28.3 at the end.' },
      ],
    },
    {
      name: 'Reward',
      xName: 'Generations',
      digits: 2,
      reach: 10,
      lines: walkers(goals, ({ reward }) => reward.map((value, generation) => [generation, value])),
      text: 'There is no loss here. At each generation, 128 slightly different copies of the network all try to walk, and the weights move toward the best ones. Each goal has its own reward, so compare the shapes of the two curves, not their heights. They stop at generation 400: the second training counts its points in another way.',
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
  parkour: ({ history }) => [
    {
      name: 'Courses finished',
      xName: 'Generations',
      unit: '%',
      reach: 1,
      points: history.map(({ generation, finished }) => [generation, finished]),
      text: 'The share of 1,000 random courses that the cube finishes, all at the hardest level: 16 platforms in a row, and one fall is the end. The network never trained on these.',
      moments: [
        { at: 20, title: 'One platform, then the void', text: 'It already jumps, but the holes of the training are still small. On the hardest courses, it reaches one platform on average.' },
        { at: 140, title: 'Half of them', text: 'Forty to sixty generations earlier, it hardly finished any. The holes of the training have grown with it.' },
        { at: 220, title: 'It takes too many risks', text: 'It stopped getting better: finishing a little faster was worth as much as not falling. From here on, a fall costs points and each generation tries 32 courses instead of 8.' },
        { at: 640, title: 'One fall in 90 jumps', text: 'It finishes 84% of the courses. With 16 platforms each, that is about one fall every 90 platforms.' },
      ],
    },
    {
      name: 'Time to finish',
      xName: 'Generations',
      unit: 's',
      digits: 1,
      raw: true,
      points: history.filter(({ generation }) => generation >= 100).map(({ generation, seconds }) => [generation, seconds]),
      text: 'How long it takes on the courses it finishes. Before generation 100, it finishes too few of them to tell.',
      moments: [
        { at: 100, title: 'Already quick', text: 'Less than a second per platform: the cube hardly ever stops.' },
        { at: 260, title: 'A little slower, on purpose', text: 'Now that falls cost points, it gives up a few tenths of a second, and finishes many more courses.' },
        { at: 640, title: 'Safer and faster', text: 'In the end it wins back that time without falling more.' },
      ],
    },
  ],
  maze: ({ history }) => [
    {
      name: 'Steps to the exit',
      lines: mazes(history, 'steps'),
      text: 'How many steps the snake needs to get out, on average over the three mazes of each size. Bumping into a wall counts as a step too.',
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
      text: 'The share of the squares from where the snake knows a way to the exit. There is no loss here, because there is no network: it fills in a table, square by square.',
      moments: [
        { at: 20, line: 1, title: 'From the exit backward', text: 'Each game teaches it about one more square on the way, always closer to the start.' },
        { at: 60, line: 0, title: 'It stops exploring', text: 'Once it has a good way, it keeps taking it, and learns almost nothing new.' },
        { at: 190, line: 2, title: 'Two thirds stay unknown', text: 'In the largest mazes, it only knows a way out from a third of the squares. That is all it needs to go from the start to the exit.' },
      ],
    },
  ],
  mover: ({ history }) => [
    {
      name: 'Rooms solved',
      xName: 'Rooms practiced',
      unit: '%',
      raw: true,
      lines: [['The four kinds with one block', 0, 4], ['The three that need a step', 4, 7]].map(([name, from, to]) => ({
        name,
        points: history.map(({ rooms, won }) => [rooms, won.slice(from, to).reduce((sum, share) => sum + share, 0) / (to - from)]),
      })),
      text: 'How often the button is pressed in time, in 60 rooms of each kind that it never saw. The network that moves the cube is already trained and does not change: only the one that chooses what to do is learning.',
      moments: [
        { at: 0, line: 0, title: 'It tries anything', text: 'Before any practice, it never presses the button, in any of the seven kinds of rooms.' },
        { at: 75_000, line: 0, title: 'One block is easy', text: 'Walls, low steps, gaps and stairs: it solves at least 9 out of 10 of each. In the hard rooms, the gray block does not help it much yet.' },
        { at: 90_000, line: 1, title: 'A block can be a step', text: 'In 15,000 rooms, the score of the hard rooms goes from 27% to 75%. It has found out what the gray block is for.' },
        { at: 120_000, line: 1, title: 'All seven kinds', text: 'From here on, it presses the button in at least 9 rooms out of 10, whatever the kind.' },
      ],
    },
  ],
  chase: ({ history }) => [
    {
      name: 'Who wins',
      xName: 'Generations',
      unit: '%',
      raw: true,
      lines: hunts.filter(([, size]) => size in history[0].sizes).map(([name, size]) => ({ name, points: history.map(({ generation, sizes }) => [generation, sizes[size]]) })),
      text: 'The share of rounds won by the cats against the mice of the same generation, over 1,800 rounds. The two sides learn at the same time, so a flat curve does not mean that nobody learns.',
      moments: [
        { at: 0, title: 'Easy for the cats', text: 'Both start with what they learned in Parkour and Mover. The cat has a clear target, and wins 84 to 91% of the rounds.' },
        { at: 40, line: 2, title: 'The smallest is the quickest', text: 'With two layers of 32, the cats are already down to 55%. They play better than before, but the mice have learned faster.' },
        { at: 300, line: 3, title: 'Four times the same end', text: 'The cats win 55 to 60% of the rounds, whatever the size.' },
      ],
    },
    {
      name: 'Against the old opponents',
      xName: 'Generations',
      unit: '%',
      raw: true,
      lines: [['The cats', 'cat'], ['The mice', 'mouse']].map(([name, side]) => ({ name, points: history.map((row) => [row.generation, row[side].reduce((sum, share) => sum + share, 0) / row[side].length]) })),
      text: 'Here the opponents do not change: networks kept every 50 generations, from the first to the last. If a side rises here, it really plays better. This is the training with two layers of 32 neurons.',
      moments: [
        { at: 0, line: 1, title: 'Easy prey', text: 'The first mice escape from these cats once in nine rounds.' },
        { at: 40, line: 1, title: 'They keep an eye on the cat', text: 'The mice now escape 38% of the time, three times as often. The cats have improved too, but less.' },
        { at: 300, line: 0, title: 'Slow progress', text: 'The cats now win 70% of these rounds, and the mice 44%. Both still improve, much more slowly than at the start.' },
      ],
    },
    {
      name: 'Time with a block',
      xName: 'Generations',
      unit: '%',
      raw: true,
      // The versions "Slow arms" and "Slower arms" of src/demos/chase/versions.js, and the game of today between them.
      lines: [['Fast arms, 2 m/s', ({ before }) => before?.[4]], ['Today, 0.8 m/s', ({ now, carried }) => [now, carried]], ['Slow arms, 0.5 m/s', ({ before }) => before?.[5]]]
        .map(([name, of]) => ({ name, points: history.map((row) => [row.generation, of(row)?.[1] ?? null]) })),
      text: 'How much of the round a mouse holds a block, for three speeds of the arms that turn it. The networks changed too: one layer of 64 neurons with fast and slow arms, two layers of 32 today.',
      moments: [
        { at: 5, line: 1, title: 'They all try it', text: 'In the very first generations, the mice of today hold a block more than 40% of the time. Then they let go of it more and more, and run.' },
        { at: 120, line: 0, title: 'The shield', text: 'With fast arms, the block always gets between the mouse and the cat. The mice hold one four fifths of the time.' },
        { at: 295, line: 2, title: 'A habit without a reward', text: 'With slow arms, the mice hold a block a third of the time, and are still caught four times out of five.' },
      ],
    },
  ],
  digits: ({ history }) => {
    // Nearly everything happens in the first fortieth of the training.
    const [early, late] = [history.filter(({ seen }) => seen <= 50_000), history.filter(({ seen }) => seen >= 50_000)];
    return [
      {
        name: 'Right answers',
        xName: 'Digits seen',
        unit: '%',
        points: early.map(({ seen, score }) => [seen, score]),
        raw: true,
        text: 'How many digits it reads correctly, out of 5,000 kept aside, that it never learns from. This is only the first fortieth of the training, where almost everything happens.',
        moments: [
          { at: 0, title: 'Pure chance', text: 'There are ten digits, and it gets 16% of them right, a little better than one in ten.' },
          { at: 2000, title: 'Seven out of ten', text: 'After 2,000 digits, a few seconds of training, it already reads most of them.' },
          { at: 8500, title: 'The easy part is over', text: 'It reaches 93%. From here on, each step forward takes many more digits.' },
          { at: 34000, title: '96%', text: 'Fewer than four mistakes in a hundred. Most of the training is still to come.' },
        ],
      },
      {
        name: 'Wrong answers',
        xName: 'Digits seen',
        unit: '%',
        digits: 1,
        reach: 1,
        points: late.map(({ seen, score }) => [seen, 100 - score]),
        text: 'The rest of the training, seen from the other side: the share of digits it still gets wrong, out of the same 5,000.',
        moments: [
          { at: 500000, title: 'Almost half the mistakes gone', text: 'It gets 2.2% wrong, against 4.2% at 50,000 digits.' },
          { at: 700000, title: 'Ups and downs', text: 'Each correction helps with some digits and can hurt others. The corrections get smaller and smaller, and the curve calms down.' },
          { at: 2000000, title: '97 mistakes', text: 'Out of the 5,000 digits. The curve has been flat for a while: this is about all that 713 numbers can learn.' },
        ],
      },
      {
        name: 'Loss',
        xName: 'Digits seen',
        digits: 2,
        points: early.map(({ seen, loss }) => [seen, loss]),
        raw: true,
        text: 'The loss measures how far its answers are from the right ones. Being sure and wrong costs a lot, being right but unsure costs a little. Training only ever tries to bring this number down.',
        moments: [
          { at: 0, title: 'No idea', text: 'Giving each digit the same chance would cost 2.30. Before training, it does no better.' },
          { at: 2000, title: 'The big drop', text: 'The filters find their first patterns, and the loss is divided by almost three.' },
          { at: 30000, title: 'Slower and slower', text: 'It now works on being surer of answers that are already right.' },
        ],
      },
    ];
  },
  hoot: ({ history }) => {
    const lines = (value) => ['No wrong answer', '1 wrong in 20', '1 wrong in 10'].map((name, n) => ({ name, points: history.map((row) => [row.trees, row[value][n]]) }));
    return [
      {
        name: 'Animals found',
        xName: 'Trees',
        unit: '%',
        raw: true,
        lines: lines('right'),
        text: 'How often the forest finds the right animal, by the number of trees that vote. Each point comes from 1,056 new made-up players, who also answer “not sure” 1 time in 20.',
        moments: [
          { at: 1, line: 1, title: 'Alone, one slip is enough', text: 'One tree finds 80% of the animals when every answer is right, but only 53% when 1 in 20 is wrong.' },
          { at: 4, line: 1, title: 'Four already help a lot', text: 'They reach 72%. A mistake that fools one tree often leaves the others on the right side.' },
          { at: 11, line: 1, title: 'More would hardly help', text: 'From 11 trees on, the curve stays close to 80%. Sixteen are enough.' },
        ],
      },
      {
        name: 'Questions asked',
        xName: 'Trees',
        raw: true,
        lines: lines('asked'),
        text: 'How many questions it asks before its guess. It never asks more than 25.',
        moments: [
          { at: 1, line: 1, title: 'Quick, but too sure', text: 'A tree on its own is done after about 10 questions, right or wrong.' },
          { at: 16, line: 1, title: 'The price of a vote', text: 'Sixteen trees ask about 23 questions. They need more to agree, and that is why they are wrong less often.' },
        ],
      },
    ];
  },
  highway: ({ history }) => [
    {
      name: 'Distance before the crash',
      xName: 'Generations',
      unit: 'km',
      digits: 2,
      points: history.map(({ generation, km }) => [generation, km]),
      raw: true,
      text: 'How far it goes before the crash, on average, over 64 runs with both networks. The rules changed along the way, so every stage drove again under today’s rules, on the same roads. With only 64 runs, luck moves a point by about 0.1 km.',
      moments: [
        { at: 380, title: 'It learns to dodge', text: 'In 380 generations, it goes four times as far. It changes lanes in time and jumps over the rows of cars.' },
        { at: 860, title: 'A long flat stretch', text: 'It was still learning at 150 km/h. At today’s 200 km/h, what it gains there hardly shows.' },
        { at: 1480, title: 'The side thrusters pay off', text: 'The wheels no longer turn it in the air, so it learns to push itself aside with its thrusters.' },
        { at: 1980, title: 'More training, same distance', text: 'It now trains at 200 km/h, but the last 500 generations add almost nothing. I kept the one that went the furthest over 192 runs.' },
      ],
    },
  ],
  rocket: ({ history }) => [
    {
      name: 'Right answers',
      xName: 'Sounds heard',
      unit: '%',
      points: history.map(({ seen, score }) => [seen, score]),
      raw: true,
      text: 'How often it gives the right answer, moment by moment, in 2,000 sounds made with voices it never learns from. Go, left, right and anything else each count for a quarter.',
      moments: [
        { at: 0, title: 'One answer for everything', text: 'Before training, it is right 27% of the time, hardly better than guessing one of four answers.' },
        { at: 10000, title: 'Three out of four', text: 'After 10,000 sounds, half a minute of training, it already knows the three words when they are clear.' },
        { at: 300000, title: 'The noise is what remains', text: '89%. The easy sounds are learned, and each point now takes hundreds of thousands of new ones.' },
        { at: 600000, title: '91.3%', text: 'The corrections have become tiny, and the curve is almost flat.' },
      ],
    },
    {
      name: 'Loss',
      xName: 'Sounds heard',
      digits: 2,
      points: history.map(({ seen, loss }) => [seen, loss]),
      raw: true,
      text: 'The loss measures how far its answers are from the right ones. Being sure and wrong costs a lot, being right but unsure costs a little. Training only ever tries to bring this number down.',
      moments: [
        { at: 0, title: 'No idea', text: 'Giving each of the four answers the same chance would cost 1.39. Before training, it does a little worse than that.' },
        { at: 200000, title: 'Up and down again', text: 'Every sound is new, made up on the spot, so some corrections go the wrong way for a while.' },
        { at: 600000, title: 'Slower and slower', text: 'It now works on being surer of answers that are already right.' },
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

export function say(value, { digits, unit, lang = 'en' }) {
  const text = value.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).replaceAll('\u202f', '\u00a0');
  if (!unit) return text;
  return text + (unit !== '%' ? ` ${unit}` : lang === 'fr' ? '\u00a0%' : '%');
}

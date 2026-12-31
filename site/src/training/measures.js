// What the "How it learned" section shows for each project: its curves and the moments worth pointing at.
// The numbers come from src/data/history/<project>.json, written by workshop/train.py: one row every few games,
// { games, loss, score, decisions }, each value being the mean since the row before.
// A project with several networks has a folder instead, and gets { <file name>: rows }.
// Digits is written by workshop/train_digits.py: { seen, score, loss }, seen being the digits it has learned from. Rocket, by train_rocket.py, with sounds.
// Walker is written by workshop/train_walker.py: for each walker, { reward: one per generation, distance: [generation, meters] }. The site also has the distances of the training before.

const linesOf = (networks) => (history, value) => networks.map(([name, file]) => ({ name, points: history[file].map((row) => [row.games, row[value]]) }));

// The networks of Racer.
const drivers = linesOf([['11 lines of sight', '12-0'], ['19 lines', '20-0'], ['31 lines', '32-0']]);
// Four of the networks of Snake: the same size, 32 neurons, but they do not see as far.
const snakes = linesOf([['Sees 1 cell', '1-32'], ['3 cells', '3-32'], ['10 cells', '10-32'], ['The whole board', '0-0']]);

// The five networks of Chess.
const thinkers = (history, valueOf) => [['Squares', 'squares'], ['Switches', 'pieces'], ['CNN', 'cnn'], ['GRU', 'gru'], ['Attention', 'attention']].map(([name, file]) => ({ name, points: history[file].map((row) => [row.games, valueOf(row)]).filter(([, value]) => value !== null) }));

// The three sizes of Maze.
const mazes = linesOf([['8 × 8 squares', '8'], ['12 × 12', '12'], ['16 × 16', '16']]);
// The networks of Cat and Mouse: those of today, then three of the sizes tried before, from history/chase-before.json.
const hunts = [['32 neurons, today', ({ now }) => now], ['2 × 32 neurons', ({ before }) => before[6]?.[0]], ['64 neurons', ({ before }) => before[7]?.[0]], ['128 neurons', ({ before }) => before[8]?.[0]]];

// history: the rows above. stages: the checkpoints of src/data/<project>, { games, score }.
export const measures = {
  pong: ({ history, stages }) => [
    {
      name: 'Wins against a simple player',
      xName: 'Generations',
      unit: '%',
      reach: 1,
      points: history.map(({ games, wins }) => [games, wins]),
      text: 'The opponent is a paddle that follows the ball and does nothing else. It never plays in the training, so it is a fair judge. Each point comes from 50 games.',
      moments: [
        { at: 10, title: 'Not a single win', text: 'For about twenty generations, the ball goes past it almost every time.' },
        { at: 46, title: 'It defends, and that is all', text: 'It now returns almost every ball, but straight. Most games run out of time before anyone gets five points.' },
        { at: 56, title: 'It learns to attack', text: 'In about ten generations, it goes from less than half of its games to nearly all of them. It has found that the edge of the paddle sends the ball back at an angle.' },
        { at: 140, title: 'Nothing left to learn from this one', text: 'It hardly ever loses to it anymore. It still gets better against its own earlier versions.' },
      ],
    },
    {
      name: 'Length of a game',
      xName: 'Generations',
      unit: 's',
      reach: 1,
      points: history.map(({ games, seconds }) => [games, seconds]),
      text: 'How long a game against itself lasts. It says two things: a longer game means a better defense, and then a shorter one means a better attack.',
      moments: [
        { at: 2, title: 'Five points in no time', text: 'Neither side can return the ball yet.' },
        { at: 50, title: 'The longest games', text: 'Neither side misses, and neither side attacks: games stop at the limit of two and a half minutes.' },
        { at: 110, title: 'Someone wins again', text: 'Both sides now play with angles, so points come faster, even against such a good defense.' },
      ],
    },
    {
      name: 'Wins against its other stages',
      xName: 'Generations',
      unit: '%',
      points: stages.map(({ games, score }) => [games, score]),
      raw: true,
      text: 'Eight versions of the AI were saved during training. At the end, each one played all the others, twenty games per pair.',
      moments: [
        { at: 0, title: 'A beginner', text: 'Before any training, it hardly wins a game.' },
        { at: 100, title: 'Each one beats the last', text: 'Up to generation 150, every version wins more than the one before it.' },
        { at: 200, title: 'The last two are close', text: 'The last two versions win almost as often. Face to face, the last one is slightly ahead.' },
      ],
    },
  ],
  snake: ({ history }) => [
    {
      name: 'Apples eaten',
      xName: 'Generations',
      reach: 1,
      lines: snakes(history, 'score'),
      text: 'How many apples the AI eats in a game, on a board of 12 by 12, where a full board is 141. These are four of the six networks, from the shortest sight to the longest.',
      moments: [
        { at: 10, line: 3, title: 'The first apples', text: 'After ten generations, it lives a little longer and eats a few apples.' },
        { at: 40, line: 3, title: 'It takes off', text: 'By generation 40, the one that sees the whole board averages 139 apples. It took 40,000 games: 64 copies, 16 games each, 40 times.' },
        { at: 52, line: 2, title: 'One step back', text: 'With 10 cells of sight, the score falls from 44 apples to 24. Each generation is judged on only 16 games, so luck can point the wrong way. It recovers within twenty generations.' },
        { at: 92, line: 0, title: 'A lucky find', text: 'With 1 cell of sight, it goes from 32 apples to 56 in eight generations. Of ten trainings, only this one found the way: the others stopped at 43 apples or fewer.' },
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
        { at: 30, line: 3, title: 'The first full boards', text: 'At generation 30, 6 games out of 50 end with a full board. From here on, the big reward for winning has something to push.' },
        { at: 60, line: 3, title: 'From rare to usual', text: 'Thirty generations later, it wins 3 games out of 4, and by generation 90, almost all of them.' },
        { at: 140, line: 2, title: '10 cells are not quite enough', text: 'It wins 3 games out of 4. What lies beyond its sight still catches it out now and then.' },
        { at: 190, line: 1, title: 'Never once', text: 'With 3 cells of sight or fewer, not one of the test games ends with a full board.' },
      ],
    },
  ],
  racer: ({ history }) => [
    {
      name: 'Time to finish',
      xName: 'Generations',
      unit: 's',
      raw: true,
      lines: drivers(history, 'seconds').map(({ name, points }) => ({ name, points: points.slice(5) })),
      text: 'How long the car takes to reach the finish, on average over 50 tracks. The three AIs have two neurons each and differ only in how many lines they see the road with.',
      moments: [
        { at: 8, line: 0, title: 'A foot on the brake', text: 'The first drivers that finish never let the speed grow. They are safe, and take half a minute.' },
        { at: 28, line: 0, title: 'It lets go of the brake', text: 'With 11 lines, the time falls from 29 seconds to 14 in four generations. The two others had found it a few generations earlier.' },
        { at: 110, line: 2, title: 'The last tenths', text: 'In a hundred generations, it only gains one more second, by cutting closer to the inside of the turns.' },
      ],
    },
    {
      name: 'Tracks finished',
      xName: 'Generations',
      unit: '%',
      raw: true,
      lines: drivers(history, 'full'),
      text: 'How many of 50 tracks the car finishes. There is no loss here: evolution only needs to know which copies drove best.',
      moments: [
        { at: 1, line: 0, title: 'Off the road', text: 'At the start, the car does not move, and its first tries end in the grass.' },
        { at: 5, line: 0, title: 'All of them, slowly', text: 'After five generations at most, all three finish every track.' },
        { at: 27, line: 1, title: 'Speed has a price', text: 'When they start to drive fast, they leave the road again on some tracks. They learn when to brake in a dozen generations.' },
      ],
    },
  ],
  walker: ({ history: { 'person-human-2': { now, before } } }) => [
    {
      name: 'Distance walked',
      xName: 'Generations',
      unit: 'm',
      lines: [{ name: 'One training', points: now.distance }, { name: 'Before, in two parts', points: before.distance }],
      raw: true,
      text: 'How far a person on two human legs gets in 3 minutes, on average over 20 attempts. The second curve is the network that was here before: for its first 400 generations, a walking pace earned the most, and only then speed.',
      moments: [
        { at: 25, line: 0, title: 'Falling over', text: 'After 25 generations, it still falls on the starting line.' },
        { at: 50, line: 0, title: 'It finds its balance', text: 'In 25 more generations, it goes from less than a meter to 249. Once it can stay up, every step adds distance.' },
        { at: 225, line: 0, title: 'A better way to run', text: 'After a flat stretch, it goes from 394 meters to 579 in 25 generations.' },
        { at: 800, line: 0, title: 'Shorter and faster', text: 'It covers 717 meters after 800 generations. The old network needed 1,000 to reach 625.' },
      ],
    },
    {
      name: 'Reward',
      xName: 'Generations',
      digits: 2,
      reach: 10,
      points: now.reward.map((value, generation) => [generation, value]),
      text: 'There is no loss here. At each generation, 128 slightly different copies of the network all try to walk, and the weights move toward the best ones. The reward is an average over the attempt: 2 points for being on its feet, more with speed, less when it leans, jerks or slides.',
      moments: [
        { at: 10, title: 'Nothing to copy yet', text: 'Every copy falls almost at once, so there is little to tell them apart.' },
        { at: 55, title: 'Longer attempts', text: 'From generation 50, attempts last 10 seconds instead of 5. The reward drops at first: it now has to stay up twice as long.' },
        { at: 560, title: 'A whole minute', text: 'The last attempts last a minute. Some shapes only fall that rarely, and shorter attempts did not show it.' },
      ],
    },
  ],
  dogfight: ({ history }) => [
    {
      name: 'Duels won',
      xName: 'Generations',
      unit: '%',
      raw: true,
      lines: [['Against the drone', 'drone'], ['Against the scripted pilot', 'pilot']].map(([name, key]) => ({ name, points: history.map((row) => [row.generation, row[key]]) })),
      text: 'Every 25 generations, the network flies 200 duels against a drone that circles without shooting, and 200 against a scripted pilot that turns toward it and fires as soon as it can.',
      moments: [
        { at: 300, line: 1, title: 'Three hundred quiet generations', text: 'Each round that touches nothing takes a little off its grade. For 300 generations the network flies better and better, loses fewer and fewer planes, and wins almost nothing: it hardly fires.' },
        { at: 500, line: 1, title: 'It finds its aim', text: 'Between generations 400 and 500 it goes from 30% to 93% of its duels won against the scripted pilot: it has learned to fire from close, when the round has a chance.' },
        { at: 1200, line: 0, title: 'The drone falls at last', text: 'For 1,150 generations it never shoots down the drone, which circles and never comes at it. Meeting a rival that stays low changes that: from generation 1,175 on, the drone falls every time.' },
      ],
    },
    {
      name: 'Planes lost without a shot',
      xName: 'Generations',
      unit: '%',
      raw: true,
      points: history.map((row) => [row.generation, row.lost]),
      text: 'The share of these duels that the network loses by itself: it hits the ground or the water, or stays out of the zone.',
      moments: [],
    },
  ],
  flappy: ({ history }) => [
    {
      name: 'Gates passed',
      xName: 'Generations',
      lines: [['The whole flock, on average', 'average'], ['The best bird', 'best']].map(([name, key]) => ({ name, points: history.map((row) => [row.generation, row[key]]) })),
      text: 'How many gates the birds pass before they crash. Each generation has 100 birds and flies twelve new courses, which stop at 100 gates. There is no loss here: evolution only needs to know who flies the farthest. The curve is smoothed, and its flights are not the ones that give the numbers under the generations above.',
      moments: [
        { at: 10, line: 0, title: 'Almost all of them fall', text: 'Ten generations in, a bird passes about five gates on average. The best one passes fifteen, and that is enough to choose the parents.' },
        { at: 30, line: 0, title: 'The good weights spread', text: 'The children of the best birds now fill the flock. In twenty generations, the average has grown about fivefold.' },
        { at: 131, line: 1, title: 'The end of the course', text: 'For the first time, one bird passes all 100 gates on its twelve flights. The curve is smoothed, so its peak looks lower.' },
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
      xName: 'Generations',
      unit: '%',
      raw: true,
      lines: [['The four kinds with one block', 0, 4], ['The three that need a step', 4, 7]].map(([name, from, to]) => ({
        name,
        points: history.map(({ generations, won }) => [generations, won.slice(from, to).reduce((sum, share) => sum + share, 0) / (to - from)]),
      })),
      text: 'How often the button is pressed in time, in 60 rooms of each kind that it never saw. The curve begins after the few minutes when it copies the older AI.',
      moments: [
        { at: 0, line: 0, title: 'What copying gives', text: 'With one block, it already solves 9 rooms out of 10. When it needs a step, a little more than half.' },
        { at: 30, line: 1, title: 'It masters the shelf', text: 'After 30 generations, it solves the shelf and the tower in more than 9 rooms out of 10. The ledge is at 67%.' },
        { at: 70, line: 1, title: 'The ledge is the hardest', text: 'It solves 85% of the ledges, up from 22%, and stays about there. When it fails, it has almost always taken the green block first, and it does not let go of it to fetch the gray one.' },
      ],
    },
  ],
  chase: ({ history }) => [
    {
      name: 'Who wins',
      xName: 'Generations',
      unit: '%',
      raw: true,
      lines: hunts.map(([name, of]) => ({ name, points: history.map((row) => [row.generation, of(row) ?? null]) })),
      text: 'The share of rounds won by the cats against the mice of the same generation, over 1,800 rounds. The two sides learn at the same time, so a flat curve does not mean that nobody learns.',
      moments: [
        { at: 0, title: 'Easy for the cats', text: 'Both start with what they learned in Parkour and Mover. The cat has a clear target, and wins 81 to 90% of the rounds.' },
        { at: 95, line: 0, title: 'The smallest takes its time', text: 'With a single layer of 32, the cats come down to 60% in 95 generations. With two layers, 40 were enough. They play better than before, but the mice have learned faster.' },
        { at: 300, line: 0, title: 'Four times the same end', text: 'The cats win 58 to 60% of the rounds, whatever the size.' },
      ],
    },
    {
      name: 'Against the old opponents',
      xName: 'Generations',
      unit: '%',
      raw: true,
      lines: [['The cats', 'cat'], ['The mice', 'mouse']].map(([name, side]) => ({ name, points: history.map((row) => [row.generation, row[side].reduce((sum, share) => sum + share, 0) / row[side].length]) })),
      text: 'Here the opponents do not change: networks kept every 50 generations, from the first to the last. If a side rises here, it really plays better. This is the training that plays on this page.',
      moments: [
        { at: 0, line: 1, title: 'Easy prey', text: 'The first mice escape from these cats once in seven rounds.' },
        { at: 60, line: 1, title: 'They keep an eye on the cat', text: 'The mice now escape 35% of the time, more than twice as often. The cats have improved too, but less.' },
        { at: 300, line: 0, title: 'Slow progress', text: 'The cats now win 70% of these rounds, and the mice 46%. Both still improve, much more slowly than at the start.' },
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
      text: 'How much of the round a mouse holds a block, for three speeds of the arms that turn it. The networks changed too: one layer of 64 neurons with fast and slow arms, one of 32 today.',
      moments: [
        { at: 10, line: 1, title: 'They all try it', text: 'After ten generations, the mice of today hold a block 60% of the time. Then they let go of it more and more, and run.' },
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
      xName: 'Hours of driving',
      unit: 'km',
      digits: 2,
      points: history.map(({ hours, km }) => [hours, km]),
      raw: true,
      text: 'How far it goes before the crash, on average, over at least 192 runs with both networks. The hours are those of all the cars of the training, added up. Luck moves a point by about 0.1 km.',
      moments: [
        { at: 218, title: 'It learns to jump', text: 'Three minutes of training, or 218 hours of driving: it goes four times as far. It passes, and jumps over the rows of cars.' },
        { at: 6226, title: 'Always the same trick', text: 'It hardly gets better anymore. It flies until its tank is empty, then lands wherever it can.' },
        { at: 11141, title: 'A little chance, always', text: 'From 6,226 hours on, a part of chance stays in its steering, so it keeps finding better ways. It goes from 1.5 to 2 km.' },
        { at: 23648, title: 'Past 2 km', text: 'It goes 2.1 km on average, over 384 runs. The best driver trained by evolution stopped at 1.4 km.' },
        { at: 44082, title: 'Energy to land', text: 'An empty tank now costs a little during the training. It lands with half its tank and can dodge right away: 3.5 km on average, over 384 runs.' },
      ],
    },
  ],
  bullseye: ({ history: { eye } }) => [
    {
      name: 'Targets found by its eyes',
      xName: 'Pictures seen',
      unit: '%',
      raw: true,
      lines: [['Green targets', 'green'], ['Red targets', 'red']].map(([name, color]) => ({ name, points: eye.map((row) => [row.pictures, row[color]]) })),
      text: 'The CNN learns first, alone, on pictures of the game. This is how many of the targets it finds, square by square, in courses it never learns from.',
      moments: [
        { at: 32000, line: 1, title: 'Red comes first', text: 'After 32,000 pictures, it already finds 9 red targets out of 10. There are more red ones than green ones to learn from.' },
        { at: 64000, line: 0, title: 'Two steps back', text: 'It loses a third of the green targets at once, then finds them again. Big corrections sometimes go too far.' },
        { at: 480000, line: 0, title: 'Good enough to run', text: 'It ends with 97% of the red targets and 93% of the green ones. The second half of the lessons mostly helped with green.' },
      ],
    },
  ],
  chess: ({ history }) => [
    {
      name: 'Points against the piece counter',
      unit: '%',
      reach: 1,
      lines: thinkers(history, ({ score }) => 100 * score),
      text: 'Every 1,000 games, each network plays 100 games against a fixed opponent that learns nothing and only counts the pieces. A win is one point, a draw half a point.',
      moments: [
        { at: 2000, line: 2, title: 'The CNN looks lost', text: 'More than half of its games against itself are draws, and it takes less than one point in ten.' },
        { at: 5000, line: 3, title: 'The GRU starts fastest', text: 'It already takes almost four points in ten. All the others stay under three.' },
        { at: 12000, line: 2, title: 'The slowest one passes everyone', text: 'It now takes half of the points, and it keeps climbing to the end.' },
        { at: 22000, line: 4, title: 'The third training was the good one', text: 'I trained each network three times. The first Attention had fallen back to 30% of the points at this stage. This one is above 40%.' },
        { at: 24000, line: 0, title: 'One number per square is not enough', text: 'Squares takes about one point in five, no more than after 3,000 games.' },
      ],
    },
    {
      name: 'Loss',
      digits: 3,
      reach: 1,
      lines: thinkers(history, ({ games, loss }) => (games ? loss : null)), // nothing is learned yet at 0
      text: 'The loss measures how far the opinion of a network is from what happened next in the game.',
      moments: [
        { at: 1000, line: 2, title: 'Easy to be right when nothing happens', text: 'The first games are slow, and most of them end without a winner. Saying “about even” all the time is nearly right.' },
        { at: 9000, line: 3, title: 'More mistakes, better play', text: 'The loss goes up while the networks get better. They now take sides, attack and lose pieces: there is more to guess, so more ways to be wrong.' },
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

// The color of a line, from 0, the darkest, to 3, the brightest: as far apart as their number allows. The fifth one, 4, is dashed.
export const stepOf = (line, count) => (count > 4 ? line : Math.round((line * 3) / (count - 1)));

export function say(value, { digits, unit, lang = 'en' }) {
  const text = value.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits }).replaceAll('\u202f', '\u00a0');
  if (!unit) return text;
  return text + (unit !== '%' ? ` ${unit}` : lang === 'fr' ? '\u00a0%' : '%');
}

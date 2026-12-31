// "Results": how good each AI is, in tables. Every number and every sentence comes from the data, so a new training changes them.
// The data: src/data/results, written by workshop/results.py, and the files that each training writes.
//
// boards[project](data, { t, number }) returns what Results.astro shows, already in the language of the page:
//   { legend, start, stages: [{ name, small, score, text, left, right }] }   without legend, there is one stage and no choice.
//                                                        start: the stage shown first, otherwise the last one
//   left:  { title, text, axes, columns, rows: [{ name, cells }], legend, note, size }   the squares; a cell is { text, share, kind }
//          axes: [what the rows are, what the columns are]. legend: scales, each one { kinds, from, to }, from one end to the other
//   right: { title, text, columns, rows: [[name, value...]], note }        the table; a name can be [name, details]
import { CHOICES, MODES, RACES, resultOf } from '../demos/walker/labels.js';
import { CHECKPOINTS } from '../demos/parkour/labels.js';
import { NETWORKS } from '../demos/chess/labels.js';
import { eyes, raysOf } from '../demos/racer/game.js';
import { NETWORKS as SNAKES, visionOf } from '../demos/snake/networks.js';

const sum = (values) => values.reduce((a, b) => a + b, 0);
const mean = (values) => sum(values) / values.length;
const STEP = 0.05; // seconds, in Racer

// table: one row per right answer, one column per answer given.
export const scores = (table) => table.map((row, n) => {
  const given = sum(table.map((line) => line[n]));
  return {
    count: sum(row),
    precision: given ? (100 * row[n]) / given : null, // null: it never gives this answer
    recall: (100 * row[n]) / sum(row),
  };
});

// The share of right answers over the first rows, in %.
export function accuracy(table, rows = table.length) {
  const kept = table.slice(0, rows);
  return (100 * sum(kept.map((row, n) => row[n]))) / sum(kept.flat());
}

// How strong the color of a cell is, in %, for a share from 0 to 1. Nothing between 34 and 62, where no text is readable.
export const shade = (share) => [16, 24, 34, 62, 80, 100][Math.max(0, Math.min(5, Math.floor(6 * share)))];
// For answers: a cube root, because mistakes are rare.
export const strength = (n, total) => (n ? shade(Math.cbrt(n / total)) : 0);

function worst(table) {
  const mistakes = table.flatMap((row, right) => row.map((times, given) => ({ right, given, times: right === given ? 0 : times })));
  return mistakes.reduce((a, b) => (b.times > a.times ? b : a));
}

// The kinds of cells. A score: the greener, the better. A duel: green when the row wins, white when it loses.
const scale = (from, to) => [{ kinds: ['right'], from, to }];
const versus = (from, to) => [{ kinds: ['wrong', 'right'], from, to }]; // half and half in the middle
const empty = { text: '–', share: 0, kind: 'none' };
const good = (text, share) => ({ text, share: share > 0 ? shade(share) : 0, kind: share > 0 ? 'right' : 'none' });
const duel = (text, percent) => ({ text, share: shade(Math.abs(percent - 50) / 50), kind: percent >= 50 ? 'right' : 'wrong' });

const digits = Array.from({ length: 10 }, (_, digit) => String(digit));
const words = ['go', 'left', 'right'];

// The AIs that classify. legend: the same words as above the stages in the game. asked: how many rows, from the first, count in the large number.
export const exams = {
  digits: {
    legend: 'Training, in digits',
    main: 'right answers, out of {n} digits it never learned from.',
    asked: 10,
    rows: digits,
    columns: digits,
    axes: ['Digit written', 'Digit read'],
    about: 'Each number is how many times it gave this answer.',
    kind: 'Digit',
    note: ({ table }) => {
      const { right, given, times } = worst(table);
      return ['Its most common mistake: reading a {right} as a {given}, {n} times.', { right, given, n: times }];
    },
  },
  rocket: {
    legend: 'Training, in sounds',
    main: 'orders followed, out of {n} given by voices it never heard.',
    asked: 3,
    rows: [...words, 'Other words'],
    columns: [...words, 'Nothing'],
    axes: ['Word said', 'Word heard'],
    about: 'Each number is how many times it gave this answer.',
    kind: 'Word',
    note: ({ table }) => ['Any other word should do nothing. Out of {n}, {moved} still moved the rocket.', { n: sum(table[3]), moved: sum(table[3].slice(0, 3)) }],
  },
  hoot: {
    legend: 'Trees that vote, or XGBoost',
    main: 'of the animals found, out of {n} games with made-up players who are wrong 1 time in 20.',
    right: ({ table, found }) => (100 * sum(found)) / sum(table.flat()),
    asked: 6,
    rows: ['Mammals', 'Birds', 'Reptiles, amphibians', 'Fish', 'In the sea, no bones', 'On land, no bones'],
    columns: ['Mammals', 'Birds', 'Reptiles, amphibians', 'Fish', 'In the sea, no bones', 'On land, no bones'],
    axes: ['Family of the animal', 'Family of its guess'],
    about: 'Each number is how many times it gave this answer. Even with the wrong animal, it is often in the right family.',
    kind: 'Family',
    found: true,
    note: ({ mistake: [right, given, n] }, animals) => ['Its most common mistake: saying “{given}” for “{right}”, {n} times.', { right: animals[right], given: animals[given], n }],
  },
};

const confusion = (project) => async (data, { t, number, lang }) => {
  const { legend, main, asked, rows, columns, axes, about, kind, note, right, found } = exams[project];
  const animals = found && (await data.read('hoot/animals.json')).animals.map((names) => names[lang === 'fr' ? 1 : 0]);
  const percent = (value) => (value === null ? '–' : t('{n}%', { n: number(value, 1) }));
  return {
    legend,
    stages: (await data.read(`results/${project}.json`)).map((stage) => {
      const { table, seen } = stage;
      const score = right ? right(stage) : accuracy(table, asked);
      return {
        name: typeof seen === 'string' ? seen : number(seen),
        small: t('{n}% right', { n: number(score, 1) }),
        score: percent(score),
        text: t(main, { n: number(sum(table.slice(0, asked).flat())) }),
        left: {
          title: 'Confusion matrix',
          text: t(about),
          axes: axes.map((name) => t(name)),
          legend: [{ kinds: ['right'], from: t('Right answers: few'), to: t('all') }, { kinds: ['wrong'], from: t('Mistakes: few'), to: t('all') }],
          columns: columns.map((name) => t(name)),
          rows: table.map((row, n) => ({
            name: t(rows[n]),
            cells: row.map((times, given) => ({ text: String(times), share: strength(times, sum(row)), kind: times ? (n === given ? 'right' : 'wrong') : 'none' })),
          })),
          note: t(...note(stage, animals)),
          size: found ? 'words tall' : columns.length < 10 ? 'words' : '',
        },
        right: {
          title: 'Precision and recall',
          text: t('Precision: when it gives this answer, how often it is right. Recall: out of all the times this was the right answer, how many it finds.'),
          columns: [t(kind), t('Precision'), t('Recall'), t(found ? 'Exact animal' : 'Number')],
          rows: scores(table).slice(0, asked).map(({ precision, recall, count }, n) => [t(rows[n]), percent(precision), percent(recall), found ? percent((100 * stage.found[n]) / count) : number(count)]),
        },
      };
    }),
  };
};

async function snake(data, { t, number }) {
  const FULL = 141; // apples on a board of 12 by 12
  const nets = await Promise.all(SNAKES.map(async (network) => {
    const cells = visionOf(network);
    const stages = await data.read(`timelines/snake/${network}.json`);
    return { name: cells ? t(cells === 1 ? '1 cell' : '{n} cells', { n: cells }) : t('The whole board'), stages, last: stages.at(-1) };
  }));
  const columns = nets[0].stages.map(({ games }) => number(games));
  const best = nets.reduce((a, b) => (b.last.full > a.last.full ? b : a));
  return {
    stages: [{
      score: t('{n}%', { n: number(best.last.full, 1) }),
      text: t('of its boards filled by the best of the {n} networks. How far it sees: {sight}.', { n: nets.length, sight: best.name.toLowerCase() }),
      left: {
        title: 'Apples eaten',
        text: t('On average in 300 games, on a board of 12 by 12, where a full board is {n}.', { n: FULL }),
        axes: [t('How far it sees'), t('Training, in generations')],
        legend: scale(t('{n} apples', { n: 0 }), t('{n} apples', { n: FULL })),
        columns,
        rows: nets.map(({ name, stages }) => ({ name, cells: stages.map(({ score }) => good(number(Math.round(score)), score / FULL)) })),
        size: 'words',
      },
      right: {
        title: 'Boards filled',
        text: t('The share of the same games that end with a full board, the only way to win.'),
        columns: [t('How far it sees'), ...columns],
        rows: nets.map(({ name, stages }) => [name, ...stages.map(({ full }) => t('{n}%', { n: number(full, 1) }))]),
      },
    }],
  };
}

async function pong(data, { t, number }) {
  const { games, wins } = await data.read('results/pong.json');
  const won = wins.map((row) => mean(row.filter((value) => value !== null)));
  const best = won.indexOf(Math.max(...won));
  const last = games.length - 1;
  return {
    stages: [{
      score: t('{n}%', { n: number(won[best], 1) }),
      text: t('of its games won against the others by the best AI, the one that trained for {n} generations.', { n: number(games[best]) }),
      left: {
        title: 'Who beats whom',
        text: t('Eight versions of the same AI, named after the generations they trained for. Each number is the % of games that the row wins against the column, out of 200, half of them on each side.'),
        axes: [t('AI, in generations of training'), t('Its opponent, in generations of training')],
        legend: versus(t('Always loses'), t('Always wins')),
        columns: games.map((n) => number(n)),
        rows: wins.map((row, n) => ({ name: number(games[n]), cells: row.map((value) => (value === null ? empty : duel(number(Math.round(value)), value))) })),
        note: best !== last && t('More training does not always help: the last one wins {n}% of its games.', { n: number(won[last], 1) }),
        size: '',
      },
      right: {
        title: 'Ranking',
        text: t('Beaten: how many of the others lose more than half of their games against it.'),
        columns: [t('Training, in generations'), t('Games won'), t('Beaten')],
        rows: games.map((_, n) => n).sort((a, b) => won[b] - won[a]).map((n) => [number(games[n]), t('{n}%', { n: number(won[n], 1) }), t('{n} of {all}', { n: wins[n].filter((value) => value > 50).length, all: last })]),
      },
    }],
  };
}

async function racer(data, { t, number }) {
  const results = await data.read('results/racer.json');
  const files = await Promise.all((await data.list('racer/')).map(data.read));
  const tracks = results[0].steps.length;
  const cars = results.map(({ games, steps }, n) => {
    const arrived = steps.filter(Boolean);
    return {
      steps,
      name: [t('{n} lines of sight', { n: eyes(raysOf(files[n].model)).length }), t('{n} generations', { n: number(games) })],
      arrives: (100 * arrived.length) / tracks,
      time: arrived.length ? mean(arrived) * STEP : Infinity,
    };
  });
  const ahead = (a, b) => (100 * a.steps.filter((steps, n) => (steps ?? Infinity) < (b.steps[n] ?? Infinity)).length) / tracks;
  const wins = new Map(cars.map((car) => [car, sum(cars.map((other) => ahead(car, other)))]));
  cars.sort((a, b) => wins.get(b) - wins.get(a));
  return {
    stages: [{
      score: `${number(cars[0].time, 1)} s`,
      text: t('to the finish on average for the best of the ten, over {n} tracks that none of them trained on.', { n: tracks }),
      left: {
        title: 'Who beats whom',
        text: t('The numbers are the places in the ranking. Each cell is the % of tracks where the row reaches the finish before the column.'),
        axes: [t('AI, by place'), t('Its opponent, by place')],
        legend: versus(t('Never first'), t('Always first')),
        columns: cars.map((_, n) => String(n + 1)),
        rows: cars.map((car, a) => ({ name: String(a + 1), cells: cars.map((other, b) => (a === b ? empty : duel(number(Math.round(ahead(car, other))), ahead(car, other)))) })),
        size: '',
      },
      right: {
        title: 'Ranking',
        text: t('Average time, on the tracks where the car reaches the finish.'),
        columns: [t('AI'), t('Finishes'), t('Time')],
        rows: cars.map(({ name: [name, more], arrives, time }, n) => [[`${n + 1}. ${name}`, more], t('{n}%', { n: number(arrives) }), arrives ? `${number(time, 1)} s` : '–']),
      },
    }],
  };
}

async function walker(data, { t, number }) {
  const [bodies, legs, counts] = CHOICES.map(({ options }) => options);
  const folder = 'timelines/walker/';
  const paths = (await data.list(folder)).filter((path) => !path.slice(folder.length).includes('/'));
  const load = async (mode) => {
    return Promise.all(paths.map(async (path) => {
      const [body, leg, count] = path.slice(folder.length, -5).split('-');
      const stages = (await data.read(path)).map((stage) => ({ generations: stage.generations, ...resultOf(stage, mode) }));
      // As in the top 10 of the game, the best of its stages: a time in a race, a speed otherwise.
      const marks = stages.map(({ time, speed }) => (RACES[mode] ? time : speed)).filter(Boolean);
      const mark = marks.length ? Math[RACES[mode] ? 'min' : 'max'](...marks) : null;
      return { body, leg, count, stages, mark };
    }));
  };
  const stages = await Promise.all(Object.entries(MODES).map(async ([mode, title]) => {
    const race = RACES[mode];
    const shapes = await load(mode);
    const show = (mark) => (mark === null ? '–' : `${number(mark, race ? 1 : 2)} ${race ? 's' : 'm/s'}`);
    const able = shapes.filter(({ mark }) => mark !== null);
    const best = able.reduce((a, b) => ((race ? b.mark < a.mark : b.mark > a.mark) ? b : a));
    const reach = (mark) => (race ? best.mark / mark : mark / best.mark);
    const low = Math.min(...able.map(({ mark }) => reach(mark)));
    const kinds = Object.keys(bodies).flatMap((body) => Object.keys(counts).filter((count) => shapes.some((shape) => shape.body === body && shape.count === count)).map((count) => ({ body, count })));
    return {
      name: t(title),
      small: show(best.mark),
      score: show(best.mark),
      text: t(race ? 'for the fastest of the {n} shapes over {race} meters. Body: {body}. Legs: {legs}, {count}.' : 'for the fastest of the {n} shapes over 10,000 meters without a fall. Body: {body}. Legs: {legs}, {count}.', {
        n: shapes.length, race, body: t(bodies[best.body]).toLowerCase(), legs: t(legs[best.leg]).toLowerCase(), count: best.count,
      }),
      left: {
        title: race ? 'Time of each shape' : 'Speed of each shape',
        text: t(race ? 'In seconds, on average. A dash: it does not arrive. Each shape has its own network, here at its best stage.' : 'In meters per second, over 10,000 meters without a fall. Each shape has its own network, here at its best stage.'),
        axes: [t('Body, number of legs'), t('Leg shape')],
        legend: scale(show(race ? Math.max(...able.map(({ mark }) => mark)) : Math.min(...able.map(({ mark }) => mark))), show(best.mark)),
        columns: Object.values(legs).map((name) => t(name)),
        rows: kinds.map(({ body, count }) => ({
          name: `${t(bodies[body])}, ${count}`,
          cells: Object.keys(legs).map((leg) => {
            const { mark = null } = shapes.find((shape) => shape.body === body && shape.leg === leg && shape.count === count) ?? {};
            // The scale goes from the slowest shape to the fastest: they are close to each other.
            return mark === null ? empty : good(number(mark, race ? 1 : 2), Math.max(0.01, (reach(mark) - low) / (1 - low)));
          }),
        })),
        size: 'list',
      },
      right: {
        title: 'Progress',
        text: t(race ? 'All the shapes together, at each stage of the training.' : 'All the shapes together, in walks of 3 minutes, at each stage of the training.'),
        columns: race ? [t('Generations'), t('Distance'), t('Arrive'), t('Best')] : [t('Generations'), t('Distance'), t('Longest')],
        rows: shapes[0].stages.map(({ generations }, n) => {
          const now = shapes.map((shape) => shape.stages[n]);
          const times = now.map(({ time }) => time).filter(Boolean);
          const distance = `${number(Math.round(Math.max(0, mean(now.map((stage) => stage.distance)))))} m`;
          if (!race) return [number(generations), distance, `${number(Math.round(Math.max(0, ...now.map((stage) => stage.distance))))} m`];
          return [number(generations), distance, t('{n} of {all}', { n: times.length, all: shapes.length }), times.length ? `${number(Math.min(...times), 1)} s` : '–'];
        }),
      },
    };
  }));
  return { legend: 'Mode', stages, start: 0 };
}

async function flappy(data, { t, number }) {
  const timeline = await data.read('timelines/flappy.json');
  const most = Math.max(...timeline.map(({ gates }) => gates[0]));
  const middle = ({ gates }) => (gates[gates.length / 2 - 1] + gates[gates.length / 2]) / 2;
  return {
    legend: 'Training, in generations',
    stages: timeline.map((stage) => ({
      name: number(stage.generation),
      small: t('{n} gates', { n: number(middle(stage), 1) }),
      score: number(middle(stage), 1),
      text: t('gates passed by the middle bird: half of the flock does better.'),
      left: {
        title: 'The whole flock',
        text: t('Each square is one of the {n} birds of this generation, from the best to the worst, with the gates it passes on average over 12 flights.', { n: stage.gates.length }),
        axes: [t('From the best 10 birds to the last 10'), t('From the best to the worst of each row')],
        legend: scale(t('{n} gates', { n: 0 }), t('{n} gates', { n: number(Math.round(most)) })),
        rows: Array.from({ length: stage.gates.length / 10 }, (_, row) => ({ cells: stage.gates.slice(10 * row, 10 * row + 10).map((gates) => good(number(Math.round(gates)), gates / most)) })),
        size: '',
      },
      right: {
        title: 'Progress',
        text: t('The gates passed at each stage. When the middle and the last birds follow the best one, the whole flock has learned.'),
        columns: [t('Generation'), t('Best'), t('Middle'), t('Last'), t('Average')],
        rows: timeline.map((one) => [number(one.generation), number(one.gates[0], 1), number(middle(one), 1), number(one.gates.at(-1), 1), number(mean(one.gates), 1)]),
      },
    })),
  };
}

async function maze(data, { t, number }) {
  const all = await Promise.all((await data.list('mazes/')).map(data.read));
  const sizes = [...new Set(all.map(({ size }) => size))].sort((a, b) => a - b);
  const tries = [1, 5, 10, 25, 50, 100, 200];
  const mazes = await Promise.all(sizes.map(async (size) => {
    const history = await data.read(`history/maze/${size}.json`);
    const mine = all.filter((one) => one.size === size);
    const shortest = mean(mine.map((one) => one.shortest));
    const at = (games) => history.find((row) => row.games === games);
    // From then on, it always stays within a tenth of the shortest way.
    const late = history.findLastIndex(({ steps }) => steps > 1.1 * shortest);
    return { name: t('{n} by {n}', { n: size }), shortest, at, ready: history[late + 1]?.games };
  }));
  const extra = mean(mazes.map(({ at, shortest }) => at(tries.at(-1)).steps / shortest));
  return {
    stages: [{
      score: `× ${number(extra, 2)}`,
      text: t('the shortest way, on average, after {n} games. 1 is perfect.', { n: tries.at(-1) }),
      left: {
        title: 'Steps to the way out',
        text: t('How many steps it takes to get out, on average over three mazes of each size.'),
        axes: [t('Size of the maze'), t('Games played')],
        legend: scale(t('Far from the shortest way'), t('The shortest way')),
        columns: tries.map((n) => number(n)),
        rows: mazes.map(({ name, at, shortest }) => ({ name, cells: tries.map((n) => good(number(Math.round(at(n).steps)), shortest / at(n).steps)) })),
        size: 'words',
      },
      right: {
        title: 'Against the shortest way',
        text: t('Ready: the game from which it always stays within 10% of the shortest way.'),
        columns: [t('Maze'), t('Shortest'), t('Its way'), t('Ready')],
        rows: mazes.map(({ name, shortest, at, ready }) => [name, number(shortest, 1), number(at(tries.at(-1)).steps, 1), ready ? number(ready) : '–']),
      },
    }],
  };
}

async function chase(data, { t, number }) {
  const { stages, lines, catches } = await data.read('timelines/chase.json');
  const last = stages.length - 1;
  const group = (stage) => Array.from({ length: lines }, (_, n) => stage * lines + n);
  const won = (cats, mice) => mean(cats.flatMap((cat) => mice.map((mouse) => catches[cat][mouse])));
  const percent = (value) => t('{n}%', { n: number(Math.round(value)) });
  const final = won(group(last), group(last));
  return {
    stages: [{
      score: percent(final),
      text: t('of the rounds won by the cats when both sides have finished training. The mice escape in the others.'),
      left: {
        title: 'Cats against mice',
        text: t('Each number is the % of rounds that the cats win, out of {n}.', { n: number(200 * lines * lines) }),
        axes: [t('Cats, in generations of training'), t('Mice, in generations of training')],
        legend: versus(t('The mice always win'), t('The cats always win')),
        columns: stages.map((stage) => number(stage)),
        rows: stages.map((stage, a) => ({ name: number(stage), cells: stages.map((_, b) => { const value = won(group(a), group(b)); return duel(percent(value), value); }) })),
        size: 'words',
      },
      right: {
        title: 'One by one',
        text: t('Rounds won by each of the last cats and mice, against rivals before any training and against the last ones.'),
        columns: [t('Player'), t('Beginners'), t('The last ones')],
        rows: ['Cat', 'Mouse'].flatMap((side) => group(last).map((player, n) => [
          `${t(side)} ${n + 1}`,
          ...[0, last].map((rivals) => percent(side === 'Cat' ? won([player], group(rivals)) : 100 - won(group(rivals), [player]))),
        ])),
      },
    }],
  };
}

const places = { forest: 'Forest', rooftops: 'Rooftops', warehouse: 'Warehouse', canyon: 'Canyon', tower: 'Tower', random: 'Random course' };

// Its eyes are the same at every stage: only the one that runs learns.
async function bullseye(data, { t, number }) {
  const { runs, table, player, stages } = await data.read('results/bullseye.json');
  const percent = (value) => t('{n}%', { n: number(Math.round(100 * value)) });
  const seconds = (value) => t('{n} s', { n: number(value, 1) });
  const [red, green] = scores(table);
  return {
    legend: 'Training, in rounds of lessons',
    stages: stages.map(({ generation, courses }) => ({
      name: number(generation),
      small: t('{n}% finished', { n: number(Math.round(100 * courses.random.finished)) }),
      score: percent(courses.random.finished),
      text: t('of the random courses finished, out of {n} it had never seen. On average: {s} seconds, penalties included.', { n: runs, s: number(courses.random.total, 1) }),
      left: {
        title: 'What its eyes tell it',
        text: t('Each number is how many times the CNN gave this answer, in pictures taken along the way by the last stage.'),
        axes: [t('In the picture'), t('Its answer')],
        legend: [{ kinds: ['right'], from: t('Right answers: few'), to: t('all') }, { kinds: ['wrong'], from: t('Mistakes: few'), to: t('all') }],
        columns: ['Red', 'Green', 'Nothing'].map((name) => t(name)),
        rows: ['Red target', 'Green target', 'No target'].map((name, row) => ({
          name: t(name),
          cells: table[row].map((times, given) => ({ text: number(times), share: strength(times, sum(table[row])), kind: times ? (row === given ? 'right' : 'wrong') : 'none' })),
        })),
        note: t('It finds {red}% of the red targets and {green}% of the green ones. When it says red, it is right {n}% of the time.', { red: number(red.recall, 1), green: number(green.recall, 1), n: number(red.precision, 1) }),
        size: 'words',
      },
      right: {
        title: 'Course by course',
        text: t('Its time on average, penalties included, next to a programmed player that knows the course and sees everything. That one is not an AI. After 80 seconds, a run stops, and what is left counts as very slow.'),
        columns: [t('Course'), t('Its time'), t('Programmed'), t('Finished'), t('Reds hit')],
        rows: Object.entries(places).map(([key, name]) => [t(name), seconds(courses[key].total), seconds(player[key].total), percent(courses[key].finished), percent(courses[key].found)]),
      },
    })),
  };
}

// Several tasks at several stages of the training, with the % done of each: Mover and Parkour.
const tasks = ({ file, list, stage, done, names, main, title, axes, about, kind, unit }) => async (data, { t, number }) => {
  const timeline = list(await data.read(file));
  const rows = names.map((name, n) => ({ name: t(name), done: timeline.map((point) => point[done][n]) }));
  const percent = (value) => t('{n}%', { n: number(Math.round(value)) });
  const first = (values, wanted) => { const n = values.findIndex((value) => value >= wanted); return n < 0 ? '–' : number(timeline[n][stage]); };
  return {
    stages: [{
      score: t('{n}%', { n: number(mean(rows.map((row) => row.done.at(-1))), 1) }),
      text: t(main, { n: rows.length }),
      left: {
        title,
        text: t(about),
        axes: axes.map((name) => t(name)),
        legend: scale(percent(0), percent(100)),
        columns: timeline.map((point) => number(point[stage])),
        rows: rows.map(({ name, done: values }) => ({ name, cells: values.map((value) => good(percent(value), value / 100)) })),
        size: 'words',
      },
      right: {
        title: 'When it learned',
        text: t(unit),
        columns: [t(kind), t('Half'), t('9 in 10'), t('End')],
        rows: rows.map(({ name, done: values }) => [name, first(values, 50), first(values, 90), percent(values.at(-1))]),
      },
    }],
  };
};

// Every network against every other, at each stage. points[a][b]: what a took from b, half a point for a draw. The last player
// only counts the pieces.
async function chess({ read }, { t, number }) {
  const { stages, duel: games, points, players } = await read('results/chess.json');
  const share = (a, b) => (100 * points[a][b]) / games;
  const percent = (value) => t('{n}%', { n: Math.round(value) });
  return {
    legend: 'Training, in games',
    stages: stages.map((played) => {
      const five = players.flatMap((player, n) => (player.games === played ? [{ ...player, n, name: t(NETWORKS[player.kind].name) }] : []));
      const ranked = [...five].sort((a, b) => b.elo - a.elo);
      return {
        name: number(played),
        score: number(ranked[0].elo),
        text: t('the rating of {name}, the best of the five at this stage.', { name: ranked[0].name }),
        left: {
          title: 'One against the other',
          text: t('The % of points the row takes from the column, over {n} games. A draw is half a point.', { n: games }),
          axes: [t('Network'), t('Opponent')],
          columns: five.map(({ name }) => name),
          rows: five.map((a) => ({ name: a.name, cells: five.map((b) => (a === b ? empty : duel(percent(share(a.n, b.n)), share(a.n, b.n)))) })),
          legend: versus(t('Always loses'), t('Always wins')),
          size: 'list',
        },
        right: {
          title: 'The ranking',
          text: t('The rating works as in chess clubs (Elo): with 400 points more, a player takes ten points for each one it loses. It comes from the games of all the networks, at all their stages.'),
          columns: [t('Network'), t('Rating'), t('Against the piece counter')],
          rows: ranked.map(({ name, elo, n }) => [name, number(elo), percent(share(n, players.length))]),
          note: t('The piece counter is a program that learns nothing: it only adds up what is left on the board, 1 for a pawn and up to 9 for a queen. I set its rating at 1,000.'),
        },
      };
    }),
  };
}

export const boards = {
  digits: confusion('digits'),
  rocket: confusion('rocket'),
  hoot: confusion('hoot'),
  snake, pong, racer, walker, flappy, maze, chase, bullseye, chess,
  mover: tasks({
    file: 'timelines/mover.json', list: (timeline) => timeline, stage: 'generations', done: 'won',
    names: ['Wall', 'Low step', 'Gap', 'Stairs', 'Ledge', 'Shelf', 'Tower'],
    main: 'of the rooms solved at the end of the training, on average over its {n} kinds of rooms.',
    title: 'Rooms solved', axes: ['Kind of room', 'Training, in generations'], about: 'The % of rooms where it presses the button. The rooms of the test are new to it.',
    kind: 'Room', unit: 'The first stage where it solves half of the rooms, then 9 in 10. A dash: not yet.',
  }),
  parkour: tasks({
    file: 'timelines/parkour.json', list: (timeline) => timeline, stage: 'generations', done: 'finished',
    names: Object.values(CHECKPOINTS),
    main: 'of the courses finished at the end of the training, on average over its {n} levels of help.',
    title: 'Courses finished', axes: ['Where checkpoints show the way', 'Training, in generations'], about: 'The % of courses it finishes, on the hardest ones.',
    kind: 'Help', unit: 'The first stage where it finishes half of the courses, then 9 in 10. A dash: not yet.',
  }),
};

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fill, number } from '../src/format.js';
import { accuracy, boards, exams, scores, shade, strength } from '../src/training/results.js';

const data = new URL('../src/data/', import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, data), 'utf8'));

// The page would show the results of an old network: run workshop/results.py.
test('the results are those of the networks on the website', () => {
  for (const project of ['digits', 'rocket']) {
    const { asked, rows, columns } = exams[project];
    const networks = readdirSync(new URL(`${project}/`, data)).sort().map((file) => read(`${project}/${file}`));
    const results = read(`results/${project}.json`);
    assert.deepEqual(results.map(({ seen }) => seen), networks.map(({ seen }) => seen), project);
    results.forEach(({ table }, n) => {
      assert.ok(table.length === rows.length && table.every((row) => row.length === columns.length), project);
      const { score, live } = networks[n];
      const [value, digits] = score === undefined ? [live.right, 1] : [score, 2]; // as they were rounded
      assert.ok(Math.abs(accuracy(table, asked) - value) <= 0.51 * 10 ** -digits, `${project}, ${results[n].seen}`);
    });
  }
});

test('Hoot, Pong and Racer also have the results of the AIs on the website', () => {
  const history = read('history/hoot.json');
  const boosted = read('hoot/boost.json').right;
  for (const { seen, table, found } of read('results/hoot.json')) {
    const all = table.flat().reduce((a, b) => a + b);
    const right = (100 * found.reduce((a, b) => a + b)) / all;
    assert.ok(Math.abs(right - (seen === 'XGBoost' ? boosted : history.find(({ trees }) => trees === seen).right)[1]) < 0.06, `Hoot, ${seen}`);
  }
  // Pong plays again, with more games: close to the scores of the training, not the same.
  const files = (project) => readdirSync(new URL(`${project}/`, data)).sort().map((file) => read(`${project}/${file}`));
  const { games, wins } = read('results/pong.json');
  files('pong').forEach((stage, n) => {
    assert.equal(games[n], stage.games);
    const won = wins[n].reduce((a, b) => a + b, 0) / (wins.length - 1);
    assert.ok(Math.abs(won - stage.score) < 6, `Pong, ${stage.games} games: ${won}, not ${stage.score}`);
  });
  const runners = readdirSync(new URL('bullseye/', data)).filter((file) => /^\d+\.json$/.test(file)).sort().map((file) => parseInt(file, 10));
  assert.deepEqual(read('results/bullseye.json').stages.map(({ generation }) => generation), runners, 'run workshop/results_bullseye.mjs');
  assert.deepEqual(read('results/racer.json').map(({ games, score }) => [games, score]), files('racer').map(({ games, score }) => [games, score]));
});

test('every AI has its results, without a hole', async () => {
  const list = (folder) => readdirSync(data, { recursive: true }).map((path) => path.replaceAll('\\', '/')).filter((path) => path.startsWith(folder) && path.endsWith('.json')).sort();
  const page = { lang: 'en', t: fill, number: (value, digits) => number('en', value, digits) };
  for (const [project, board] of Object.entries(boards)) {
    const { stages } = await board({ list, read: async (path) => read(path) }, page);
    for (const { score, text, left, right } of stages) {
      assert.doesNotMatch(JSON.stringify([score, text, left, right]), /NaN|undefined|Infinity|\{\w+\}/, project);
      for (const { cells } of left.rows) assert.equal(cells.length, (left.columns ?? left.rows[0].cells).length, project);
      for (const row of right.rows) assert.equal(row.length, right.columns.length, project);
    }
  }
});

test('precision, recall and accuracy come from the table', () => {
  const table = [[3, 1], [2, 4]];
  assert.deepEqual(scores(table), [{ count: 4, precision: 60, recall: 75 }, { count: 6, precision: 80, recall: 400 / 6 }]);
  assert.equal(accuracy(table), 70);
  assert.equal(accuracy(table, 1), 75);
  assert.equal(scores([[0, 1], [0, 1]])[0].precision, null);
  assert.deepEqual([shade(0), shade(0.5), shade(1)], [16, 62, 100]);
  assert.deepEqual([strength(0, 10), strength(1, 1000), strength(10, 10)], [0, 16, 100]);
});

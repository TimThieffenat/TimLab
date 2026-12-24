// The other brain of Hoot: an XGBoost, grown on the trees of NeuroTrain by workshop/train_hoot_boost.py, which reads it in the
// same way. Every animal has 30 small trees, which add points to it or take some away.
//   const reading = readBoost(known);    known: answers by question, 1 yes, 0 no, 0.5 not sure
//   reading.votes                        the chances of each animal
//   reading.next                         the question that should teach it the most, or -1 when it is ready to guess
//   reading.favorite, reading.trees      the animal ahead, and where its trees send the visitor: { here }, by node
import data from '../../data/hoot/boost.json' with { type: 'json' };
import { animals, best, questions, settledBy, truth, most } from './forest.js';

const { columns, points, sure, wrong, unsure } = data;
export const right = data.right[1]; // % of the animals found when 1 answer in 20 is wrong

// As the trees of forest.json, a node being just before its left branch. Left: the visitor did not say so.
const trees = columns.map((question, n) => {
  const branch = [];
  const value = question.map(() => 0);
  let leaf = 0;
  const walk = (node) => { // returns the node after this branch
    if (question[node] < 0) {
      value[node] = points[n][leaf++] / 1000;
      return node + 1;
    }
    branch[node] = walk(node + 1);
    return walk(branch[node]);
  };
  walk(0);
  return { question, right: question.map((_, node) => branch[node] ?? 0), share: question.map(() => 0.5), value };
});
export const treesOf = (animal) => trees.filter((_, n) => n % animals.length === animal);

// How often a visitor who thinks of an animal says no, not sure and yes.
const RATES = [0, 0.5, 1].map((said) => animals.map((_, animal) => questions.map((_, question) => {
  const real = truth(animal, question);
  if (real === 0.5) return 1 / 3;
  if (said === 0.5) return unsure;
  return said === real ? 1 - wrong - unsure : wrong;
})));
const doubt = (shares) => -shares.reduce((sum, share) => sum + share * Math.log2(share), 0);
const DOUBTS = animals.map((_, animal) => questions.map((_, question) => doubt(RATES.map((rate) => rate[animal][question]))));

const goesRight = (column, known) => (column < questions.length ? known[column] === 1 : known[column - questions.length] === 0);

export function readBoost(known) {
  const total = new Float64Array(animals.length);
  trees.forEach(({ question, right: branch, value }, n) => {
    let node = 0;
    while (question[node] >= 0) node = goesRight(question[node], known) ? branch[node] : node + 1;
    total[n % animals.length] += value[node];
  });
  const highest = Math.max(...total);
  const powers = total.map((sum) => Math.exp(sum - highest));
  const all = powers.reduce((sum, power) => sum + power, 0);
  const votes = powers.map((power) => power / all);
  const settled = settledBy(known);
  const told = questions.map((_, question) => {
    if (settled[question]) return 0;
    const mixed = RATES.map((rate) => votes.reduce((sum, chance, animal) => sum + chance * rate[animal][question], 0));
    return doubt(mixed) - votes.reduce((sum, chance, animal) => sum + chance * DOUBTS[animal][question], 0);
  });
  const favorite = best(votes);
  const top = best(told);
  const asked = known.filter((answer) => answer !== undefined).length;
  const ready = votes[favorite] >= sure || asked >= most || told[top] <= 1e-9;
  return {
    votes, favorite, next: ready ? -1 : top,
    get trees() { // only the picture needs the way
      return treesOf(favorite).map(({ question, right: branch }) => {
        const here = new Float64Array(question.length);
        let node = 0;
        here[0] = 1;
        while (question[node] >= 0) here[(node = goesRight(question[node], known) ? branch[node] : node + 1)] = 1;
        return { here };
      });
    },
  };
}

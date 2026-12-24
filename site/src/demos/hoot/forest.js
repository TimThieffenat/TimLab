// The random forest of Hoot, trained with NeuroTrain by workshop/train_hoot.py, which reads it in the same way.
//   const reading = read(4, known);      with the first 4 trees. known: answers by question, 1 yes, 0 no, 0.5 not sure
//   reading.votes                        share of the votes of each animal
//   reading.next                         the question that tells these trees the most, or -1 when it is ready to guess
//   reading.trees[2]                     { here, votes }: how much of the visitor is at each node of this tree, and its own votes
import data from '../../data/hoot/animals.json' with { type: 'json' };
import trees from '../../data/hoot/forest.json' with { type: 'json' };

export const { animals, questions } = data;
export { trees };
const { settled, sure, table } = data;
export const { most } = data;

export const best = (votes) => votes.reduce((top, share, n) => (share > votes[top] ? n : top), 0);
// What the table says of an animal: 1 yes, 0 no, 0.5 when it depends on who answers.
export const truth = (animal, question) => ({ y: 1, n: 0 })[table[animal][question]] ?? 0.5;

// By question, whether it was asked already, or an answer settled it: no animal bigger than a cat fits in a hand.
export function settledBy(known) {
  const done = known.map((answer) => answer !== undefined);
  known.forEach((answer, question) => settled[question][answer]?.forEach((other) => (done[other] = true)));
  return done;
}

// The visitor starts at the foot of each tree. Where a question is not asked yet, they go both ways at once, in the same
// shares as in the training. A node comes before its branches, so one pass is enough.
export function read(count, known) {
  const told = new Float64Array(questions.length);
  const votes = new Float64Array(animals.length);
  const each = trees.slice(0, count).map(({ question, up_to, right, share, gain, votes: leaves }) => {
    const here = new Float64Array(question.length);
    const own = new Float64Array(animals.length);
    here[0] = 1;
    question.forEach((asked, node) => {
      const now = here[node];
      if (!now) return;
      if (asked < 0) {
        for (const [animal, part] of leaves[node]) own[animal] += now * part;
        return;
      }
      const answer = known[asked];
      const left = answer === undefined ? share[node] : Number(answer <= up_to[node]);
      here[node + 1] = now * left;
      here[right[node]] = now * (1 - left);
      if (answer === undefined) told[asked] += (now * gain[node]) / count;
    });
    own.forEach((part, animal) => (votes[animal] += part / count));
    return { here, votes: own };
  });
  settledBy(known).forEach((done, question) => done && (told[question] = 0));
  const top = best(told);
  const asked = known.filter((answer) => answer !== undefined).length;
  const ready = votes[best(votes)] >= sure || asked >= most || told[top] <= 1e-9;
  return { votes, next: ready ? -1 : top, trees: each };
}

// The answers of a visitor who plays with this forest and says `answers`, one by question. Returns the guess, and what it asked.
export function play(count, answers, brain = (known) => read(count, known)) {
  const known = Array(questions.length).fill(undefined);
  const asked = [];
  for (;;) {
    const { votes, next } = brain(known);
    if (next < 0) return { guess: best(votes), asked, known };
    known[next] = answers[next];
    asked.push(next);
  }
}

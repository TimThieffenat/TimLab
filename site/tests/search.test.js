import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distance, Search } from '../src/home/scenes/search.js';

test('the search finds the hidden beacon, in reasonable time', () => {
  for (let run = 0; run < 100; run++) {
    const search = new Search();
    let seconds = 0;
    while (search.state !== 'found') {
      search.step(1 / 30);
      seconds += 1 / 30;
      assert.ok(seconds < 60, `still searching after ${search.measures.length} measures`);
    }
    assert.ok(distance(search.position, search.hidden) < 0.04);
    assert.ok(search.measures.length >= 3);
  }
});

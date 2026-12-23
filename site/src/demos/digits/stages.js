// The network at several points of its training, from the first to the last: { seen, score, model }.
// seen: digits it had learned from. score: how many of 10,000 other digits it reads correctly, in %.
import s0 from '../../data/digits/0000000.json';
import s1 from '../../data/digits/0000500.json';
import s2 from '../../data/digits/0002000.json';
import s3 from '../../data/digits/0010000.json';
import s4 from '../../data/digits/0050000.json';
import s5 from '../../data/digits/2000000.json';

export const stages = [s0, s1, s2, s3, s4, s5];

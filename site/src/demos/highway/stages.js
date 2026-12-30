// The stages of the training that the visitor can choose, from the first to the last.
import s0 from '../../data/highway/0000.json';
import s1 from '../../data/highway/0120.json';
import s2 from '../../data/highway/0380.json';
import s3 from '../../data/highway/1480.json';
import s4 from '../../data/highway/1980.json';

export const latest = s4; // alone, for the room of the Sandbox page
export const stages = [s0, s1, s2, s3, latest];

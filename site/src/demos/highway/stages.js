// The stages of the training that the visitor can choose, from the first to the last. The same CNN looks for all of them.
import eye from '../../data/highway/eye.json';
import s0 from '../../data/highway/00000.json';
import s1 from '../../data/highway/00218.json';
import s2 from '../../data/highway/01311.json';
import s3 from '../../data/highway/06226.json';
import s4 from '../../data/highway/23648.json';
import s5 from '../../data/highway/44082.json';

const withEye = (stage) => ({ ...stage, model: { eye, ...stage.model } });

export const latest = withEye(s5); // alone, for the room of the Sandbox page
export const stages = [...[s0, s1, s2, s3, s4].map(withEye), latest];

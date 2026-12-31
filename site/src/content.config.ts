import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { families } from './home/families';
import { stories } from './home/stories';

const projects = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    summary: z.string(),
    ai: z.tuple([z.string(), z.string()]).optional(), // of a game: the model, then how it learns, under the summary on its tile
    kind: z.enum(['AI', 'Game', 'Simulation', 'App', 'Tool']),
    order: z.number(), // the highest is the most recent, and comes first; the home page shows the first four with a demo
    link: z.url().optional(),
    demo: z.enum(['snake', 'pong', 'racer', 'walker', 'flappy', 'maze', 'digits', 'parkour', 'mover', 'chase', 'rocket', 'hoot', 'highway', 'bullseye', 'chess', 'dogfight']).optional(), // wire it up in src/pages/projects/[id].astro
    family: z.enum(families.map(({ id }) => id)).optional(), // its category on the Sandbox page; every demo needs one, or `networks`
    parameters: z.number().optional(), // how many numbers its network learned, those copied by a mirror counted once: the size that sorts its category
    networks: z.array(z.object({ family: z.enum(families.map(({ id }) => id)), name: z.string(), parameters: z.number() })).optional(), // instead of `family` and `parameters`, with networks of several kinds: the largest of each kind
    drawings: z.array(z.object({ scene: z.enum(stories), label: z.string() })).optional(), // beside the texts of a game, one per title
  }).refine(({ demo, family, networks }) => !demo || family || networks, 'A project with a demo needs a family or networks, from src/home/families.ts'),
});

// How each project was made: one short file per step, in making/<project>/. The page sorts them by file name.
const making = defineCollection({
  loader: glob({ pattern: '*/*.md', base: './src/content/making' }),
  schema: z.object({
    title: z.string(),
    kind: z.enum(['Step', 'Choice', 'Training']),
  }),
});

// The same texts in French, under the same names. What is not here is the same in both languages, or in french.js.
const frenchProjects = defineCollection({ loader: glob({ pattern: '*.md', base: './src/content/french/projects' }) });
const frenchMaking = defineCollection({
  loader: glob({ pattern: '*/*.md', base: './src/content/french/making' }),
  schema: z.object({ title: z.string() }),
});

export const collections = { projects, making, frenchProjects, frenchMaking };

import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { stories } from './home/stories';

const projects = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    summary: z.string(),
    kind: z.enum(['AI', 'Game', 'Simulation', 'App', 'Tool']),
    order: z.number(), // the highest is the most recent, and comes first; the home page shows the first four with a demo
    link: z.url().optional(),
    demo: z.enum(['snake', 'pong', 'racer', 'walker', 'flappy', 'maze']).optional(), // wire it up in src/pages/projects/[id].astro
    drawings: z.array(z.object({ scene: z.enum(stories), label: z.string() })).optional(), // beside the texts of a game, one per title
  }),
});

// How each project was made: one short file per step, in making/<project>/. The page sorts them by file name.
const making = defineCollection({
  loader: glob({ pattern: '*/*.md', base: './src/content/making' }),
  schema: z.object({
    title: z.string(),
    kind: z.enum(['Step', 'Choice', 'Training']),
  }),
});

export const collections = { projects, making };

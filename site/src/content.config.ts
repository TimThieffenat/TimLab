import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const projects = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/projects' }),
  schema: ({ image }) => z.object({
    title: z.string(),
    summary: z.string(),
    kind: z.enum(['AI', 'Game', 'Simulation', 'App', 'Tool']),
    order: z.number(), // position in the home page list
    link: z.url().optional(),
    demo: z.enum(['snake', 'pong', 'racer']).optional(), // wire it up in src/pages/projects/[id].astro
    screenshots: z.array(z.object({ src: image(), caption: z.string() })).default([]), // same shape for all, cropped to what matters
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

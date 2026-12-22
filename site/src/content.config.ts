import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const projects = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/projects' }),
  schema: z.object({
    title: z.string(),
    summary: z.string(),
    kind: z.enum(['AI', 'Game', 'Simulation', 'App', 'Tool']),
    order: z.number(), // position in the home page list
    link: z.url().optional(),
    demo: z.enum(['snake', 'pong', 'racer']).optional(), // wire it up in src/pages/projects/[id].astro
  }),
});

export const collections = { projects };

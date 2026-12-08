import { defineCollection } from 'astro:content';
import { glob, file } from 'astro/loaders';
import { z } from 'astro/zod';

/**
 * One schema for every node in the graph. A bad relation name, a missing summary
 * or an edge that points nowhere fails the build (edges are checked in
 * scripts/build-index.mjs against every node id and every entity id).
 */
export const RELATIONS = [
  'uses', 'built', 'built-at', 'worked-at', 'studied-at', 'learned', 'led-to',
  'written-up-in', 'inspired-by', 'part-of', 'competed-in', 'deployed-on', 'implements',
  'written-in', 'teaches', 'made-with',
] as const;

export const CLUSTERS = ['agents', 'graphs', 'systems', 'sidequests', 'writing'] as const;

const edge = z.object({
  rel: z.enum(RELATIONS),
  to: z.string(),
  date: z.coerce.date().optional(),
});

const node = z.object({
  title: z.string(),
  summary: z.string().min(20),
  date: z.coerce.date(),
  end: z.coerce.date().optional(),
  cluster: z.enum(CLUSTERS),
  tags: z.array(z.string()).default([]),
  edges: z.array(edge).default([]),
  facts: z.array(z.string()).default([]),
  links: z
    .object({ repo: z.string().url().optional(), demo: z.string().url().optional(), external: z.string().url().optional() })
    .default({}),
  chat: z.object({ priority: z.enum(['high', 'normal', 'low']).default('normal') }).default({ priority: 'normal' }),
  draft: z.boolean().default(false),
  featured: z.boolean().default(false),
  order: z.number().optional(),
});

const projects = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './content/projects' }),
  schema: node.extend({ role: z.string().optional(), stack: z.array(z.string()).default([]) }),
});

const roles = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './content/roles' }),
  schema: node.extend({ org: z.string(), place: z.string().optional() }),
});

const writing = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './content/writing' }),
  schema: node.extend({
    series: z.string().optional(),
    part: z.number().optional(),
    partTitle: z.string().optional(),
    readingMinutes: z.number().optional(),
  }),
});

const sidequests = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './content/sidequests' }),
  schema: node.extend({ kind: z.enum(['anime', 'music', 'build', 'research']), accent: z.string().optional() }),
});

const entities = defineCollection({
  loader: file('./content/entities.yaml'),
  schema: z.object({ name: z.string(), kind: z.enum(['org', 'skill', 'tool', 'event', 'place', 'person', 'concept']) }),
});

export const collections = { projects, roles, writing, sidequests, entities };

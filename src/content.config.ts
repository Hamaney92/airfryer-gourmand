import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const recipes = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/recipes' }),
  schema: z.object({
    title: z.string(),
    metaTitle: z.string().optional(),
    description: z.string(),
    category: z.string(),
    keyword: z.string(),
    // Conservés dans les fichiers historiques, mais non affichés tant qu'un
    // véritable système de collecte et de vérification des avis n'existe pas.
    rating: z.number().default(4.8),
    reviews: z.number().default(0),
    prepTime: z.number().default(5),
    cookTime: z.number().default(15),
    servings: z.number().default(2),
    temp: z.string(),
    image: z.string().optional(),
    alt: z.string().optional(),
    quickAnswer: z.string(),
    ingredients: z.array(z.string()).default([]),
    steps: z.array(z.string()).default([]),
    tips: z.array(z.string()).default([]),
    faq: z.array(z.object({ q: z.string(), a: z.string() })).default([]),
    author: z.string().default("L'équipe Airfryer Gourmand"),
    note: z.string().optional(),
    pubDate: z.coerce.date().default(() => new Date()),
    updatedDate: z.coerce.date().optional(),
  }),
});

const editorials = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/editorials' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
  }),
});

export const collections = { recipes, editorials };

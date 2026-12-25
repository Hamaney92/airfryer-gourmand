import { catInfo, getPublishedRecipes } from './site';

// Short labels must retain the cooking method when the recipe title is ambiguous.
const labels: Record<string,string> = {
  'riz-air-fryer': 'Riz déjà cuit à réchauffer',
  'oeuf-air-fryer': 'Œuf (repère pour le dur)',
  'chataigne-air-fryer': 'Châtaignes incisées',
};

export async function cookingGroups() {
  const groups: Record<string, CookingRow[]> = {};
  const recipes = await getPublishedRecipes();
  for (const { id, data } of recipes) {
    if (!data.temp || !data.cookTime) continue;
    const cat = catInfo(data.category).label;
    const nom = labels[id] ?? data.title.split(/\s+(?:(?:au |à l['’])?air fryer\b|:)/i)[0].trim();
    (groups[cat] ||= []).push({
      nom, slug: id, temp: data.temp, cook: data.cookTime, servings: data.servings,
    });
  }
  for (const rows of Object.values(groups)) rows.sort((a,b) => a.nom.localeCompare(b.nom, 'fr'));
  return Object.fromEntries(Object.entries(groups).sort(([a],[b]) => a.localeCompare(b,'fr')));
}

export type CookingRow = { nom: string; slug: string; temp: string; cook: number; servings: number };

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const recipes = [
  'cotes-d-agneau-air-fryer',
  'crepes-air-fryer',
  'brioche-air-fryer',
  'riz-air-fryer',
  'pilon-de-poulet-air-fryer',
];
const renames = {
  'cotes-agneau-air-fryer.jpg': 'cotes-d-agneau-air-fryer.jpg',
  'pilons-poulet-air-fryer.jpg': 'pilon-de-poulet-air-fryer.jpg',
};
for (const [from, to] of Object.entries(renames)) {
  const src = path.join('public/img', from);
  if (fs.existsSync(src)) fs.renameSync(src, path.join('public/img', to));
}
fs.mkdirSync('public/img/w', { recursive: true });
for (const slug of recipes) {
  const src = 'public/img/' + slug + '.jpg';
  if (!fs.existsSync(src)) throw new Error('Missing ' + src);
  for (const width of [380, 760]) {
    await sharp(src).resize({ width }).webp({ quality: 80 }).toFile('public/img/w/' + slug + '-' + width + '.webp');
  }
  const mdPath = 'src/content/recipes/' + slug + '.md';
  let md = fs.readFileSync(mdPath, 'utf8');
  const line = 'image: "/img/' + slug + '.jpg"';
  if (/^image:.*$/m.test(md)) md = md.replace(/^image:.*$/m, line);
  else if (/^servings:.*$/m.test(md)) md = md.replace(/^(servings:.*)$/m, '$1\n' + line);
  else throw new Error('No servings line in ' + mdPath);
  fs.writeFileSync(mdPath, md);
}
const redirect = '/recettes/cotes-agneau-air-fryer/ /recettes/cotes-d-agneau-air-fryer/ 301';
let redirects = fs.readFileSync('public/_redirects', 'utf8');
if (!redirects.includes('/recettes/cotes-agneau-air-fryer/')) {
  fs.writeFileSync('public/_redirects', redirects.replace(/\s*$/, '\n') + redirect + '\n');
}
console.log('Done:', recipes.join(', '));

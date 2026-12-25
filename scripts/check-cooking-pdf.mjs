import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName } from 'pdf-lib';

const base = 'tableau-temps-cuisson-air-fryer';
const html = await readFile('dist/'+base+'/index.html','utf8');
const paths = [...html.matchAll(/<tr\b[^>]*data-food=[^>]*>[\s\S]*?<a\b[^>]*href="(\/recettes\/[^"]+)"/g)].map(m=>m[1]);
assert.ok(paths.length && paths.length === (html.match(/<tr\b[^>]*data-food=/g)||[]).length);
assert.equal(new Set(paths).size, paths.length);
for (const path of paths) assert.ok(existsSync('dist'+path+'index.html'), path);
const pdf = await PDFDocument.load(await readFile('dist/'+base+'.pdf'));
const links = pdf.getPages().flatMap(page => {
  const annotations = page.node.Annots();
  assert.ok(annotations?.size(), 'Page PDF sans recettes');
  return annotations.asArray().map(ref => pdf.context.lookup(ref)
    .lookup(PDFName.of('A')).lookup(PDFName.of('URI')).decodeText());
});
assert.deepEqual(links.sort(),paths.map(path=>'https://airfryergourmand.fr'+path).sort());
console.log(links.length+' liens de recettes vérifiés sur '+pdf.getPageCount()+' pages PDF');

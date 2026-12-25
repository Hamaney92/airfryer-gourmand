import assert from 'node:assert/strict';
import test from 'node:test';
import { expressState } from '../src/lib/meal-express.mjs';
import { searchOptions } from '../src/lib/meal-conversation.mjs';
import { searchRecipes } from '../src/lib/meal-search.mjs';

test('La phrase précise les portions et la durée',()=>{
  const {state}=expressState('Poulet pour quatre personnes en 30 min','2','15','');
  assert.equal(state.q,'Poulet');
  assert.equal(state.people,4);
  assert.equal(state.time,30);
});
test('Les quantités ne changent pas les personnes',()=>{
  const {state}=expressState('Un dessert pour 4 pommes','3','','');
  assert.equal(state.people,3);
  assert.equal(state.time,null);
});
test('Limites et demandes médicales',()=>{
  for(const q of ['riz pour 13 personnes','riz en 0 min',''])assert.ok(expressState(q,'2','','').error);
  const {state}=expressState('plat pour diabétique','2','','vegan');
  assert.equal(searchRecipes([],state.q,null,searchOptions(state)).kind,'unsupported');
});
test('La préférence végétale reste compatible avec une exclusion',()=>{
  const {state}=expressState('repas sans noix','2','30','vegan');
  const intent=searchRecipes([],state.q,null,searchOptions(state)).intent;
  assert.ok(intent.vegan);
  assert.ok(intent.excluded.includes('noix'));
});

import {expressState} from '../lib/meal-express.mjs';

export function initExpress(onSearch) {
  const get = name => document.getElementById('express-'+name);
  const form=get('form'), toggle=get('toggle'), people=get('people'), time=get('time');
  const query=get('query'), status=get('status'), forget=get('forget');
  const key='afg-express-settings-v1';
  const guided=['conversation-history','conversation-form','conversation-review'].map(id=>document.getElementById(id));
  let previous, initialQuery='';
  function close(){
    if (form.hidden) return;
    form.hidden=true;
    guided.forEach((element,i)=>element.hidden=previous[i]);
    toggle.setAttribute('aria-expanded','false');
    toggle.firstChild.textContent='Recherche express ';
    toggle.lastElementChild.textContent='Tout en une étape →';
  }
  toggle.addEventListener('click',()=>{
    if(!form.hidden){close();return;}
    previous=guided.map(element=>element.hidden);
    guided.forEach(element=>element.hidden=true);
    const input=document.getElementById('meal-query');
    query.value=initialQuery || input.value;
    toggle.setAttribute('aria-expanded','true');
    toggle.firstChild.textContent='← Retour au mode guidé';
    toggle.lastElementChild.textContent='';
    form.hidden=false;
    query.focus();
  });
  try {
    const saved=JSON.parse(localStorage.getItem(key));
    if(saved && [people,time].every((field,i)=>[...field.options].some(o=>o.value===saved[i]))){
      [people.value,time.value]=saved;
      forget.hidden=false;
    }
  } catch {}
  get('save').onclick=()=>{
    try {
      localStorage.setItem(key,JSON.stringify([people.value,time.value]));
      forget.hidden=false;
      status.textContent='Nombre de personnes et durée enregistrés sur cet appareil.';
    }catch{status.textContent='Stockage indisponible. Vous pouvez continuer sans enregistrer.';}
  };
  forget.onclick=()=>{
    try {
      localStorage.removeItem(key);
      forget.hidden=true;
      people.value='2';time.value='';
      status.textContent='Réglages effacés.';
    }catch{status.textContent='Impossible d’effacer les réglages sur cet appareil.';}
  };
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const result=expressState(query.value,people.value,time.value,get('style').value);
    if(result.error){status.textContent=result.error;query.focus();return;}
    close();
    onSearch(result.state);
  });
  return (state,step,editing)=>{
    close();
    const entry=get('entry');
    entry.hidden=editing||!['q','type','pantry'].includes(step);
    initialQuery=state.q;
    if(!state.q){query.value='';get('style').value='';status.textContent='';}
  };
}

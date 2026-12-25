import { answer, complete, emptyConversation, parsePeople, parseTime } from './meal-conversation.mjs';

export function expressState(query, people, time, style) {
  const q = query.trim();
  const base = answer(emptyConversation(),'q',q);
  if (base.error) return base;
  // Only remove unambiguous portions, never ingredient amounts such as "pour 4 pommes".
  const party = q.match(/\b(?:(?:pour|on est|nous sommes)\s+)?(\d+|une?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze)\s+(?:personnes?|convives?|pers)\b/i)
    ?? q.match(/\b(?:pour|on est|nous sommes)\s+(\d+)(?=\s*(?:$|[,;]|en\b))/i);
  const duration = q.match(/\b(?:en\s+|maximum\s+|max\s+)?(\d{1,3})\s*(min(?:utes?)?|heures?|h)\b/i);
  const count = parsePeople(party?.[1] ?? people);
  const limit = parseTime(duration ? duration[1]+' '+duration[2] : time);
  if (!count || !limit.valid) return {error:'Précisez de 1 à 12 personnes et de 1 à 300 minutes.'};
  const text = q.replace(party?.[0] ?? '', ' ').replace(duration?.[0] ?? '', ' ')
    .replace(/\s+/g,' ').replace(/^[\s,;]+|[\s,;]+$/g,'') || 'Repas du soir';
  const request = answer(emptyConversation(),'q', [style,text].filter(Boolean).join(' '));
  if (request.error) return request;
  return {state:complete({...request.state,people:count,time:limit.value})};
}

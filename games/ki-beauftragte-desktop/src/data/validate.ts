/* Prüft die Anfragedatei und löst die Personen auf; fehlerhafte Einträge werden verworfen. */
import type { Choice, RequestData } from './types.ts';

export interface Validated {
  requests: RequestData[];
  people: string[];
  errors: string[];
}

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

export function validateRequests(raw: unknown): Validated {
  const errors: string[] = [];
  const requests: RequestData[] = [];
  const data = raw as { people?: Record<string, { name?: unknown; dept?: unknown }>; requests?: unknown[] };
  const people = data?.people ?? {};
  const list = Array.isArray(data?.requests) ? data.requests : [];
  if (!list.length) errors.push('Keine Anfragen gefunden.');
  const seen = new Set<string>();
  list.forEach((item, i) => {
    const r = item as Record<string, unknown>;
    const id = isStr(r?.id) ? r.id : `#${i}`;
    const problems: string[] = [];
    if (!isStr(r?.id)) problems.push('id fehlt');
    else if (seen.has(r.id)) problems.push('id doppelt');
    const p = isStr(r?.who) ? people[r.who] : undefined;
    if (!p || !isStr(p.name) || !isStr(p.dept)) problems.push('Person unbekannt');
    if (r?.best !== 'F' && r?.best !== 'A' && r?.best !== 'V') problems.push('best muss F, A oder V sein');
    if (!isStr(r?.msg)) problems.push('msg fehlt');
    if (!isStr(r?.subj)) problems.push('subj fehlt (Betreff)');
    if (!isStr(r?.e)) problems.push('e fehlt');
    if (r?.best === 'A' && !isStr(r?.au)) problems.push('au fehlt (Auflage)');
    if (problems.length) { errors.push(`${id}: ${problems.join(', ')}`); return; }
    seen.add(r.id as string);
    const dept = isStr(r.dept) ? r.dept : (p!.dept as string);
    requests.push({
      id: r.id as string, who: r.who as string, name: p!.name as string, dept,
      best: r.best as Choice, subj: r.subj as string, msg: r.msg as string, au: isStr(r.au) ? r.au : undefined, e: r.e as string,
      boss: dept === 'Geschäftsführung',
    });
  });
  return { requests, people: Object.keys(people), errors };
}

// `people` - list everyone in people.tsv grouped by status.
// `status-person <id> <new>` - update a person's status.

import { readPeople, writePeople, readCompanies } from '../db.js';

const STATUS_ORDER = ['found', 'drafted', 'sent', 'reply', 'screen', 'nurturing', 'closed'];

export async function runPeople(): Promise<void> {
  const people = readPeople();
  if (!people.length) {
    console.log('no people yet. run `find-people <job-id>` to discover targets.');
    return;
  }
  const cos = new Map(readCompanies().map((c) => [c.id, c.name]));

  const byStatus: Record<string, typeof people> = {};
  for (const p of people) (byStatus[p.status] ??= []).push(p);

  for (const status of STATUS_ORDER) {
    const group = byStatus[status];
    if (!group?.length) continue;
    console.log(`\n━━━ ${status.toUpperCase()} (${group.length}) ━━━`);
    for (const p of group) {
      const coName = cos.get(p.co) ?? p.co;
      console.log(`  ${p.id}  ${p.name.padEnd(28)}  ${(p.title || '(no title)').padEnd(35)}  ${coName}`);
      if (p.email) console.log(`        ✉  ${p.email}`);
      if (p.linkedin) console.log(`        in ${p.linkedin}`);
      if (p.last_contact) console.log(`        last contact: ${p.last_contact}`);
    }
  }

  console.log(`\nactions: email <person-id> | status-person <person-id> <new-status>`);
}

export async function runStatusPerson(personId: string, newStatus: string): Promise<void> {
  if (!personId || !newStatus) {
    console.log(`usage: status-person <person-id> <new-status>\n  valid: ${STATUS_ORDER.join(' | ')}`);
    return;
  }
  if (!STATUS_ORDER.includes(newStatus)) {
    console.log(`invalid status. valid: ${STATUS_ORDER.join(' | ')}`);
    return;
  }
  const people = readPeople();
  const p = people.find((x) => x.id === personId);
  if (!p) { console.log(`person ${personId} not found`); return; }
  const today = new Date().toISOString().slice(0, 10);
  const updated = people.map((x) => x.id === personId ? { ...x, status: newStatus, last_contact: today } : x);
  writePeople(updated);
  console.log(`✓ ${personId}: ${p.status} → ${newStatus}  ${p.name}`);
}

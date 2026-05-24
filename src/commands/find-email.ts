// `find-email <person-id>` - generates plausible email pattern guesses + MX-validates the domain.

import { readPeople, readCompanies, writePeople } from '../db.js';
import { generateEmailGuesses, hasMxRecord, extractDomain } from '../sources/email-guess.js';

export async function runFindEmail(personId: string): Promise<void> {
  if (!personId) { console.log('usage: find-email <person-id>'); return; }

  const people = readPeople();
  const person = people.find((p) => p.id === personId);
  if (!person) { console.log(`person ${personId} not found`); return; }

  const cos = readCompanies();
  const co = cos.find((c) => c.id === person.co);
  if (!co) { console.log(`company ${person.co} not in companies.tsv`); return; }

  const domain = extractDomain(co.careers_url);
  if (!domain) { console.log(`could not extract domain from ${co.careers_url}`); return; }

  // Some companies host careers on a different domain than mail (e.g. boards.greenhouse.io)
  const realDomain = guessRealCompanyDomain(domain, co.name);

  console.log(`generating email guesses for ${person.name} @ ${realDomain}...`);

  const guesses = generateEmailGuesses(person.name, realDomain);
  if (!guesses.length) {
    console.log('no patterns generated (insufficient name parts)');
    return;
  }

  const mx = await hasMxRecord(realDomain);
  console.log(`\n${realDomain} MX records: ${mx ? '✅ valid (accepts mail)' : '❌ no MX (mail will bounce)'}`);
  console.log(`\nguessed email patterns (ranked by typical likelihood):`);
  guesses.forEach((g, i) => console.log(`  ${i + 1}. ${g}`));

  console.log(`\nmost likely is #1 (${guesses[0]}) for startups, #2 (${guesses[1] || ''}) for larger cos.`);

  // Update the person's email field with the most-likely guess
  if (!person.email) {
    const updated = people.map((p) => p.id === personId ? { ...p, email: guesses[0] } : p);
    writePeople(updated);
    console.log(`\n✓ set primary email guess (${guesses[0]}) on ${personId}`);
    console.log(`   verify by sending → if bounces, try guess #2-3 in the list above`);
  }
}

/** Strip ATS subdomains like boards.greenhouse.io to get the real company domain. */
function guessRealCompanyDomain(domain: string, companyName: string): string {
  // If domain is a known ATS host, use the company name as a hint
  if (/greenhouse\.io|lever\.co|ashbyhq\.com|workday\.com|smartrecruiters\.com|icims\.com/.test(domain)) {
    const slug = companyName.toLowerCase().replace(/[^\w]/g, '');
    return `${slug}.com`; // best guess; user can override manually
  }
  return domain;
}

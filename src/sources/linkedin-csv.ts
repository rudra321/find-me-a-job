// Parser for LinkedIn's Connections.csv export.
//
// To get the CSV: linkedin.com/mypreferences/d/download-my-data -> Connections only.
// The file ships with a multi-line "Notes" header LinkedIn sticks at the top, so we
// skip lines until we find the real header row.

export interface LinkedInContact {
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  company: string;
  companySlug: string;
  position: string;
  url: string;            // linkedin.com/in/... if present (column "URL")
  connectedOn: string;    // raw date string ("15 Mar 2024")
}

/** Tolerant CSV split: handles quoted fields with commas inside. */
function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuote) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQuote = false;
      else cur += ch;
    } else {
      if (ch === '"') inQuote = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export function parseLinkedInCsv(text: string): LinkedInContact[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');

  // Find the real header row. LinkedIn prepends a 3-5 line "Notes" block.
  let headerIdx = -1;
  for (let i = 0; i < Math.min(10, lines.length); i++) {
    const lower = lines[i].toLowerCase();
    if (lower.includes('first name') && lower.includes('last name')) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) {
    throw new Error('could not find header row in LinkedIn CSV (expected columns: First Name, Last Name, ...)');
  }

  const headers = splitCsvLine(lines[headerIdx]).map((h) => h.trim().toLowerCase());
  const col = (name: string) => headers.indexOf(name);
  const iFirst = col('first name');
  const iLast = col('last name');
  const iEmail = col('email address');
  const iCompany = col('company');
  const iPosition = col('position');
  const iUrl = col('url');
  const iConnected = col('connected on');

  const contacts: LinkedInContact[] = [];
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const cells = splitCsvLine(line);
    const first = (cells[iFirst] ?? '').trim();
    const last = (cells[iLast] ?? '').trim();
    if (!first && !last) continue;
    const company = (cells[iCompany] ?? '').trim();
    contacts.push({
      firstName: first,
      lastName: last,
      fullName: `${first} ${last}`.trim(),
      email: (cells[iEmail] ?? '').trim(),
      company,
      companySlug: slugCompany(company),
      position: (cells[iPosition] ?? '').trim(),
      url: (cells[iUrl] ?? '').trim(),
      connectedOn: (cells[iConnected] ?? '').trim(),
    });
  }
  return contacts;
}

export function slugCompany(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|holdings|labs|technologies|technology|systems|software|gmbh|sa|ag|pvt|private|limited)\b\.?/g, '')
    .replace(/[^\w]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

/**
 * Extract past company names from a profile/resume.md. Heuristic looks for the
 * common markdown pattern used by `scout init`'s template:
 *   **Company - Role - YYYY-YYYY** (with regular hyphens, sub bullet describing work)
 *   **Company · Role · YYYY-YYYY** (with bullet-separator)
 * Returns slugs.
 */
export function extractPastCompaniesFromResume(text: string): string[] {
  const out = new Set<string>();
  // Match bolded lines that contain a year range
  const re = /\*\*([^*\n]{2,80})\*\*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const segment = m[1];
    if (!/(\d{4})/.test(segment)) continue; // only lines that look like work entries
    // First field, split on " - " or " · " (any kind of separator)
    const parts = segment.split(/\s*[·\-|]\s*/);
    if (!parts.length) continue;
    const co = parts[0].trim();
    if (co && co.length >= 2) out.add(slugCompany(co));
  }
  return [...out].filter(Boolean);
}

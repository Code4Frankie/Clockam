// Fails the build if a file in the repository looks like it contains a live secret.
// Run: node scripts/secret-scan.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const RULES = [
  { name: 'Paystack live secret key', re: /\bsk_live_[A-Za-z0-9]{16,}/ },
  { name: 'Paystack test secret key', re: /\bsk_test_[A-Za-z0-9]{16,}/ },
  { name: 'Resend API key', re: /\bre_[A-Za-z0-9]{20,}/ },
  { name: 'MongoDB connection string with a password', re: /mongodb(?:\+srv)?:\/\/[^\s:@/'"<>]+:(?!<|\$|\{|password|yourpassword|xxxx)[^\s@/'"<>]{4,}@/i },
  { name: 'Private key block', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { name: 'GitHub token', re: /\b(?:ghp|gho|ghs|github_pat)_[A-Za-z0-9_]{20,}/ },
  { name: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'Hard-coded JWT secret', re: /JWT_SECRET\s*=\s*(?!<|\$|\{|change|your|replace|example)[A-Za-z0-9+/_-]{24,}/ },
];

export function findSecrets(text) {
  const hits = [];
  text.split('\n').forEach((line, i) => {
    for (const r of RULES) if (r.re.test(line)) hits.push({ line: i + 1, rule: r.name });
  });
  return hits;
}

// Test files hold deliberately fake keys to prove the scanner and the redaction code work.
const SKIP = /(^|\/)(tests\/.*|package-lock\.json|.*\.(png|jpe?g|webp|ico|pdf|zip|woff2?))$/i;

function main() {
  const files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter((f) => f && !SKIP.test(f));
  let bad = 0;
  for (const f of files) {
    let text;
    try { text = readFileSync(f, 'utf8'); } catch { continue; }
    for (const h of findSecrets(text)) { console.error(`${f}:${h.line}  ${h.rule}`); bad++; }
  }
  if (bad) { console.error(`\n${bad} possible secret(s) found. Remove them, rotate the key, and keep keys in Render only.`); process.exit(1); }
  console.log(`Secret scan clean (${files.length} files checked).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();

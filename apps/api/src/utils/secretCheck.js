// Spots a signing secret that was copied from an example or is too simple to be random. Anyone who knows the secret can forge a sign-in.
const EXAMPLE = /change-?me|replace-?(me|this)|your-?(jwt-?)?secret|example/i;

export function weakSecret(secret) {
  const s = String(secret ?? '');
  if (EXAMPLE.test(s)) return 'JWT_SECRET is still an example value';
  if (new Set(s).size < 8) return 'JWT_SECRET is too simple to be random';
  return null;
}

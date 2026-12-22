// Makes sure src/environments/supabase.config.ts exists before a build.
//
// The file is git-ignored so project keys never reach GitHub. On a fresh
// clone or a hosting service it is written from the SUPABASE_URL and
// SUPABASE_KEY environment variables; with neither set, the app builds but shows
// that it isn't connected to a database. An existing file is never touched.
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'environments', 'supabase.config.ts');
if (existsSync(target)) process.exit(0);

const url = process.env.SUPABASE_URL ?? '';
const key = process.env.SUPABASE_KEY ?? '';
if (key.startsWith('sb_secret_') || /service_role/.test(Buffer.from(key.split('.')[1] ?? '', 'base64').toString())) {
  console.error('SUPABASE_KEY must be the publishable (anon) key, never the secret / service_role key.');
  process.exit(1);
}
writeFileSync(target, `// Written by scripts/ensure-supabase-config.mjs. Git-ignored.\nexport const supabaseConfig = {\n  url: ${JSON.stringify(url)},\n  key: ${JSON.stringify(key)},\n};\n`);
console.log(url ? 'Wrote supabase.config.ts from environment variables.' : 'No Supabase keys set: the app will show that it isn’t connected to a database.');

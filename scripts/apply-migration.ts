import { db } from '../src/lib/db';
import * as fs from 'fs';

async function main() {
  const sql = fs.readFileSync('rls_policies.sql', 'utf8');
  // PG adapter doesn't support multiple queries in one string sometimes
  const statements = sql.split(';').map(s => s.trim()).filter(s => s.length > 0);
  
  for (const statement of statements) {
    if (statement.startsWith('--')) continue; // Skip full comment blocks
    console.log('Executing:', statement.split('\n')[0]);
    await db.$executeRawUnsafe(statement);
  }
  console.log('Migration applied!');
}

main().catch(console.error).finally(() => process.exit(0));

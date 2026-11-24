import * as fs from 'node:fs';
import { auth } from '../src/lib/auth';

async function testSession() {
  const state = JSON.parse(fs.readFileSync('e2e/.auth/user.json', 'utf8'));
  const cookieHeader = state.cookies.map((c: { name: string; value: string }) => `${c.name}=${c.value}`).join('; ');
  
  console.log('Testing session with cookie:', cookieHeader);
  const headers = new Headers();
  headers.set('cookie', cookieHeader);
  headers.set('origin', 'http://localhost:3000');
  headers.set('host', 'localhost:3000');

  try {
    const session = await auth.api.getSession({ headers });
    console.log('Session result:', session);
  } catch (err) {
    console.error('Session error:', err);
  }
}

testSession().catch(console.error);

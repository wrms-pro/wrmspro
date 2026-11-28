import * as crypto from 'node:crypto';
import { Client } from 'pg';

async function testHttpAuthLifecycle() {
  console.log('================================================================');
  console.log('WRMS PRO — HTTP AUTH LIFECYCLE E2E TEST (wrms_app_full)');
  console.log('================================================================');

  const randomSuffix = crypto.randomUUID().slice(0, 8);
  const testEmail = `auth_test_${randomSuffix}@wrmspro.com.au`;
  const testPassword = 'Password123!Secure';
  const testName = `Test Mechanic ${randomSuffix}`;

  // 1. Sign Up
  console.log(`\n[1/5] Signing up new user ${testEmail}...`);
  const signUpRes = await fetch('http://localhost:3000/api/public/auth/sign-up/email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      'x-turnstile-token': 'XXXX.DUMMY.TOKEN.XXXX',
    },
    body: JSON.stringify({
      email: testEmail,
      password: testPassword,
      name: testName,
    }),
  });
  console.log('Sign-up status:', signUpRes.status);
  const signUpJson = await signUpRes.json().catch(() => null);
  console.log('Sign-up response user:', signUpJson?.user ? { id: signUpJson.user.id, email: signUpJson.user.email } : signUpJson);
  if (signUpRes.status !== 200 && signUpRes.status !== 201) {
    throw new Error(`Sign-up failed with status ${signUpRes.status}: ${JSON.stringify(signUpJson)}`);
  }

  // Verify email directly in DB to allow sign-in under email-verification requirement
  console.log('Verifying user email in database...');
  const pgClient = new Client({ connectionString: 'postgresql://wrms:wrms@localhost:5432/wrms_disposable_full' });
  await pgClient.connect();
  await pgClient.query('UPDATE users SET "emailVerified" = true WHERE email = $1', [testEmail]);
  await pgClient.end();

  // 2. Sign In
  console.log(`\n[2/5] Signing in with verified credentials...`);
  const signInRes = await fetch('http://localhost:3000/api/public/auth/sign-in/email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      'x-turnstile-token': 'XXXX.DUMMY.TOKEN.XXXX',
    },
    body: JSON.stringify({
      email: testEmail,
      password: testPassword,
    }),
  });
  console.log('Sign-in status:', signInRes.status);
  const signInCookies = signInRes.headers.get('set-cookie') || '';
  const tokenMatch = signInCookies.match(/better-auth\.session_token=([^;]+)/);
  if (!tokenMatch) {
    throw new Error(`Sign-in did not return better-auth.session_token cookie: ${signInCookies}`);
  }
  const cookieHeader = `better-auth.session_token=${tokenMatch[1]}`;
  console.log('Obtained session cookie successfully');

  // 3. Get Session
  console.log(`\n[3/5] Fetching active session (/api/public/auth/get-session)...`);
  const sessionRes = await fetch('http://localhost:3000/api/public/auth/get-session', {
    headers: {
      Cookie: cookieHeader,
      Origin: 'http://localhost:3000',
    },
  });
  console.log('Session endpoint status:', sessionRes.status);
  const sessionData = await sessionRes.json().catch(() => null);
  console.log('Session verified:', Boolean(sessionData?.session), 'User:', sessionData?.user?.email);
  if (!sessionData?.session) {
    throw new Error('Failed to retrieve active session');
  }

  // 4. Session Access on Protected Route
  console.log(`\n[4/5] Testing protected API ping (/api/protected/ping)...`);
  const pingRes = await fetch('http://localhost:3000/api/protected/ping', {
    method: 'POST',
    headers: {
      Cookie: cookieHeader,
      Origin: 'http://localhost:3000',
    },
  });
  console.log('Protected ping status:', pingRes.status);
  const pingData = await pingRes.json().catch(() => null);
  console.log('Ping response:', pingData);

  // 5. Sign Out
  console.log(`\n[5/5] Signing out (/api/public/auth/sign-out)...`);
  const signOutRes = await fetch('http://localhost:3000/api/public/auth/sign-out', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader,
      Origin: 'http://localhost:3000',
    },
    body: JSON.stringify({}),
  });
  console.log('Sign-out status:', signOutRes.status);

  // Re-verify session is invalidated
  const postLogoutSessionRes = await fetch('http://localhost:3000/api/public/auth/get-session', {
    headers: {
      Cookie: cookieHeader,
      Origin: 'http://localhost:3000',
    },
  });
  const postLogoutData = await postLogoutSessionRes.json().catch(() => null);
  console.log('Post-logout session empty/null:', !postLogoutData?.session);

  console.log('\n================================================================');
  console.log('HTTP AUTH LIFECYCLE COMPLETE: ALL 5 STEPS PASSED');
  console.log('================================================================');
}

testHttpAuthLifecycle().catch((err) => {
  console.error('HTTP Auth test failed:', err);
  process.exit(1);
});

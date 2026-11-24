import * as fs from 'node:fs';

async function main() {
  const state = JSON.parse(fs.readFileSync('e2e/.auth/user.json', 'utf8'));
  const cookieHeader = state.cookies.map((c: { name: string; value: string }) => `${c.name}=${c.value}`).join('; ');
  
  console.log('Testing /api/protected/ping...');
  const pingRes = await fetch('http://localhost:3000/api/protected/ping', {
    method: 'POST',
    headers: {
      Cookie: cookieHeader,
      Origin: 'http://localhost:3000',
    },
  });
  console.log('Ping status:', pingRes.status);
  const pingJson = await pingRes.json().catch(() => null);
  console.log('Ping JSON:', pingJson);

  console.log('\nTesting /settings/work-order-statuses...');
  const pageRes = await fetch('http://localhost:3000/settings/work-order-statuses', {
    headers: {
      Cookie: cookieHeader,
    },
    redirect: 'manual',
  });
  console.log('Page status:', pageRes.status);
  console.log('Location:', pageRes.headers.get('location'));
  const html = await pageRes.text();
  console.log('HTML contains "Work Order Statuses":', html.includes('Work Order Statuses'));
}

main().catch(console.error);

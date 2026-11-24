import { chromium } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';

async function capture() {
  const screenshotDir = path.resolve(process.cwd(), 'docs/screenshots');
  if (!fs.existsSync(screenshotDir)) {
    fs.mkdirSync(screenshotDir, { recursive: true });
  }

  const browser = await chromium.launch();
  
  // 1. Unauthenticated sign-in screenshot
  const unauthContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    locale: 'en-AU',
    timezoneId: 'Australia/Sydney',
  });
  const unauthPage = await unauthContext.newPage();
  await unauthPage.goto('http://localhost:3000/auth/sign-in', { waitUntil: 'networkidle' });
  const signInPath = path.join(screenshotDir, 'auth-sign-in.png');
  await unauthPage.screenshot({ path: signInPath, fullPage: true });
  console.log(`Saved sign-in screenshot to ${signInPath}`);
  await unauthContext.close();

  // 2. Authenticated dashboard screenshot
  const authContext = await browser.newContext({
    storageState: 'e2e/.auth/user.json',
    viewport: { width: 1280, height: 800 },
    locale: 'en-AU',
    timezoneId: 'Australia/Sydney',
  });
  const authPage = await authContext.newPage();
  await authPage.goto('http://localhost:3000/dashboard', { waitUntil: 'networkidle' });
  const dashboardPath = path.join(screenshotDir, 'auth-dashboard.png');
  await authPage.screenshot({ path: dashboardPath, fullPage: true });
  console.log(`Saved dashboard screenshot to ${dashboardPath}`);
  await authContext.close();

  await browser.close();
  console.log('Real browser screenshots successfully captured!');
}

capture().catch((err) => {
  console.error('Screenshot capture failed:', err);
  process.exit(1);
});

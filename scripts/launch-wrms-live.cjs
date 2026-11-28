const { chromium } = require('playwright');
const path = require('path');

async function main() {
  console.log('Launching WRMS Pro Workshop App in Chromium...');
  const browser = await chromium.launch({
    headless: false,
    args: ['--start-maximized']
  });
  
  const authFile = path.resolve(__dirname, '../e2e/.auth/user.json');
  const context = await browser.newContext({
    storageState: authFile,
    viewport: null,
  });

  const page = await context.newPage();
  await page.goto('http://localhost:3000/dashboard');
  console.log('WRMS Pro is now open on your screen at http://localhost:3000/dashboard (Alpha Motors Workshop)!');
  
  // Wait until user closes the browser
  await new Promise(resolve => browser.on('disconnected', resolve));
  console.log('Browser closed.');
}

main().catch(console.error);

import { chromium, type Page } from '@playwright/test';
import * as fs from 'node:fs';
import * as path from 'node:path';

interface RouteSpec {
  id: string;
  name: string;
  path: string;
  auth: boolean;
  category: 'Marketing & Public' | 'Workshop Core' | 'Operations & Bay' | 'Financial & Quotes' | 'Settings & Compliance';
}

const ROUTES: RouteSpec[] = [
  // ── Marketing & Public ───────────────────────────────────────────
  { id: '01-marketing-home', name: 'WRMS Pro Landing Page', path: '/', auth: false, category: 'Marketing & Public' },
  { id: '02-pricing-hub', name: 'Australian Pricing Hub', path: '/pricing', auth: false, category: 'Marketing & Public' },
  { id: '03-australian-use-cases', name: 'Australian Workshop Use Cases', path: '/use-cases', auth: false, category: 'Marketing & Public' },
  { id: '04-public-booking-portal', name: 'Customer Online Booking Portal', path: '/book/org-alpha', auth: false, category: 'Marketing & Public' },
  { id: '05-auth-sign-in', name: 'Secure Authentication Sign-In', path: '/auth/sign-in', auth: false, category: 'Marketing & Public' },
  { id: '06-terms-of-service', name: 'Australian Terms of Service', path: '/terms', auth: false, category: 'Marketing & Public' },
  { id: '07-privacy-policy', name: 'Privacy & Data Protection Policy', path: '/privacy', auth: false, category: 'Marketing & Public' },

  // ── Workshop Core ────────────────────────────────────────────────
  { id: '08-workshop-dashboard', name: 'Workshop Operations Dashboard', path: '/dashboard', auth: true, category: 'Workshop Core' },
  { id: '09-work-orders-list', name: 'Work Orders Management', path: '/work-orders', auth: true, category: 'Workshop Core' },
  { id: '10-customer-directory', name: 'Customer Directory & History', path: '/customers', auth: true, category: 'Workshop Core' },
  { id: '11-vehicle-fleet', name: 'Vehicle Fleet & Odometers (km)', path: '/vehicles', auth: true, category: 'Workshop Core' },
  { id: '12-quotes-estimates', name: 'Quotes & Repair Estimates', path: '/quotes', auth: true, category: 'Workshop Core' },

  // ── Operations & Bay ─────────────────────────────────────────────
  { id: '13-work-board-kanban', name: 'Technician Work Board (Kanban)', path: '/work-board', auth: true, category: 'Operations & Bay' },
  { id: '14-parts-inventory', name: 'Parts Inventory & Stock Levels', path: '/inventory', auth: true, category: 'Operations & Bay' },
  { id: '15-vehicle-inspections', name: 'Vehicle Safety Inspections', path: '/inspections', auth: true, category: 'Operations & Bay' },
  { id: '16-bay-calendar', name: 'Bay & Hoist Scheduling Calendar', path: '/calendar', auth: true, category: 'Operations & Bay' },
  { id: '17-technician-timesheets', name: 'Technician Timesheets & Hours', path: '/timesheets', auth: true, category: 'Operations & Bay' },
  { id: '18-tyre-hotel-storage', name: 'Tyre Hotel Rack Storage', path: '/tire-hotel', auth: true, category: 'Operations & Bay' },

  // ── Financial & Quotes ───────────────────────────────────────────
  { id: '19-invoicing-billing', name: 'Invoices & Billing (AUD + 10% GST)', path: '/billing', auth: true, category: 'Financial & Quotes' },
  { id: '20-labor-presets', name: 'Standard Labor Rates & Presets', path: '/labor-presets', auth: true, category: 'Financial & Quotes' },
  { id: '21-reports-analytics', name: 'Workshop Revenue & Performance Reports', path: '/reports', auth: true, category: 'Financial & Quotes' },

  // ── Settings & Compliance ────────────────────────────────────────
  { id: '22-settings-general', name: 'General Workshop Profile Settings', path: '/settings', auth: true, category: 'Settings & Compliance' },
  { id: '23-settings-warranty', name: 'ACL Warranty Configuration', path: '/settings/warranty', auth: true, category: 'Settings & Compliance' },
  { id: '24-settings-team', name: 'Team & Role-Based Access Control', path: '/settings/team', auth: true, category: 'Settings & Compliance' },
  { id: '25-service-reminders', name: 'Automated Service Reminders', path: '/reminders', auth: true, category: 'Settings & Compliance' },
  { id: '26-customer-messaging', name: 'Multi-Channel Customer Messaging', path: '/messages', auth: true, category: 'Settings & Compliance' },
  { id: '27-security-audit-log', name: 'System Security Audit Log', path: '/audit-log', auth: true, category: 'Settings & Compliance' },
];

async function run() {
  console.log('================================================================');
  console.log('WRMS PRO — FULL 27-PAGE VISUAL AUDIT & SHOWCASE ENGINE');
  console.log('================================================================\n');

  const localDir = path.resolve(process.cwd(), 'docs/screenshots/showcase');
  const artifactDir = 'C:\\Users\\yadav\\.gemini\\antigravity\\brain\\4eebf352-5062-407b-9d1e-f87b98320edc\\showcase';

  fs.mkdirSync(localDir, { recursive: true });
  fs.mkdirSync(artifactDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });

  // 1. Unauthenticated context
  const unauthContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    locale: 'en-AU',
    timezoneId: 'Australia/Sydney',
  });

  // 2. Authenticated context (Alpha Motors Workshop Owner)
  const authContext = await browser.newContext({
    storageState: 'e2e/.auth/user.json',
    viewport: { width: 1440, height: 900 },
    locale: 'en-AU',
    timezoneId: 'Australia/Sydney',
  });

  const results: Array<{
    id: string;
    name: string;
    path: string;
    category: string;
    status: number;
    title: string;
    h1: string;
    consoleErrors: string[];
    screenshotLocal: string;
    screenshotArtifact: string;
    success: boolean;
  }> = [];

  for (const route of ROUTES) {
    const context = route.auth ? authContext : unauthContext;
    const page = await context.newPage();
    const consoleErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        // Ignore known harmless browser noise
        if (!text.includes('favicon.ico') && !text.includes('Failed to load resource')) {
          consoleErrors.push(text);
        }
      }
    });

    page.on('pageerror', (err) => {
      consoleErrors.push(err.message);
    });

    const targetUrl = `http://localhost:3000${route.path}`;
    process.stdout.write(`[${route.id}] Loading ${route.name} (${targetUrl})... `);

    let status = 0;
    let title = '';
    let h1 = '';

    try {
      const response = await page.goto(targetUrl, {
        waitUntil: 'networkidle',
        timeout: 20000,
      });

      status = response ? response.status() : 0;

      // Allow 800ms for animations and layout settling
      await page.waitForTimeout(800);

      title = await page.title();
      const h1El = page.locator('h1').first();
      if (await h1El.count() > 0) {
        h1 = (await h1El.innerText()).trim().replace(/\s+/g, ' ');
      }

      const screenshotFilename = `${route.id}.png`;
      const localPath = path.join(localDir, screenshotFilename);
      const artifactPath = path.join(artifactDir, screenshotFilename);

      await page.screenshot({ path: localPath, fullPage: false });
      fs.copyFileSync(localPath, artifactPath);

      const isSuccess = status === 200 && consoleErrors.length === 0;
      console.log(`HTTP ${status} OK — Title: "${title}" (H1: "${h1 || 'N/A'}") [Errors: ${consoleErrors.length}]`);

      results.push({
        id: route.id,
        name: route.name,
        path: route.path,
        category: route.category,
        status,
        title,
        h1,
        consoleErrors,
        screenshotLocal: localPath,
        screenshotArtifact: artifactPath,
        success: isSuccess,
      });
    } catch (err: any) {
      console.log(`FAILED: ${err.message}`);
      results.push({
        id: route.id,
        name: route.name,
        path: route.path,
        category: route.category,
        status: 0,
        title: 'Error',
        h1: 'Error',
        consoleErrors: [err.message],
        screenshotLocal: '',
        screenshotArtifact: '',
        success: false,
      });
    } finally {
      await page.close();
    }
  }

  await unauthContext.close();
  await authContext.close();
  await browser.close();

  // Save summary JSON
  const summaryJson = JSON.stringify(results, null, 2);
  fs.writeFileSync(path.join(localDir, 'results.json'), summaryJson);
  fs.writeFileSync(path.join(artifactDir, 'results.json'), summaryJson);

  const passedCount = results.filter((r) => r.status === 200).length;
  console.log('\n================================================================');
  console.log(`SHOWCASE AUDIT COMPLETED: ${passedCount}/${ROUTES.length} ROUTES RETURNED HTTP 200`);
  console.log(`Screenshots saved to docs/screenshots/showcase/ and artifact directory.`);
  console.log('================================================================');
}

run().catch((err) => {
  console.error('Fatal showcase audit error:', err);
  process.exit(1);
});

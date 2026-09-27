const fs = require('fs');
const path = require('path');

// Only a deployment build bakes secrets into files. A local `npm run build`
// used to run this too, rewriting the tracked src/lib/env.ts with every
// production secret in the developer's .env -- and that copy was committed and
// pushed. Locally Next reads .env itself, so nothing here is needed. GitHub CI
// builds too, but holds no production secrets and must not need them.
const isDeployBuild = Boolean(process.env.AWS_APP_ID || process.env.AWS_BRANCH);
if (!isDeployBuild) {
  console.log('[SKIP] Not an Amplify build: leaving .env.production and src/lib/env.ts untouched.');
  process.exit(0);
}

// Try loading from .env if Amplify generated it
try {
  require('dotenv').config();
} catch (e) {
  // Ignored if dotenv is missing
}

const dbUrl = process.env.DATABASE_URL || process.env.database_url || '';

if (!dbUrl) {
  console.error("[ERROR] DATABASE_URL is missing or empty in the build environment!");
  console.error("Failing the build to prevent deploying an application without a database connection.");
  process.exit(1);
}

// In CI / Amplify build, ensure DATABASE_URL is not pointing to localhost
if (process.env.CI || process.env.AWS_BRANCH || process.env.AWS_APP_ID) {
  if (dbUrl.includes("127.0.0.1") || dbUrl.includes("localhost")) {
    console.error("[ERROR] DATABASE_URL is pointing to localhost!");
    console.error("Failing the build because this is a production deployment.");
    process.exit(1);
  }
}

// Print safe metadata
try {
  const parsed = new URL(dbUrl);
  console.log("[SUCCESS] DATABASE_URL validation passed:");
  console.log(`   - present: true`);
  console.log(`   - protocol: ${parsed.protocol.replace(':', '')}`);
  console.log(`   - hostname: <redacted> (length: ${parsed.hostname.length})`);
  console.log(`   - port: ${parsed.port || 'default'}`);
} catch (e) {
  console.error("[ERROR] DATABASE_URL is not a valid URL format.");
  process.exit(1);
}

const keys = [
  'DATABASE_URL', 'NEXT_PUBLIC_APP_URL', 'BETTER_AUTH_SECRET',
  'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET', 'STRIPE_STARTER_PRICE_ID', 'STRIPE_SMALL_PRICE_ID',
  'STRIPE_TEAM_PRICE_ID', 'STRIPE_LARGE_PRICE_ID', 'STRIPE_EXTRA_USER_PRICE_ID',
  'STRIPE_SMS_PRICE_ID', 'S3_BUCKET_NAME', 'S3_REGION', 'STORAGE_DRIVER',
  'NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY',
  'AMPLIFY_AWS_ACCESS_KEY_ID', 'AMPLIFY_AWS_SECRET_ACCESS_KEY',
  'NODE_TLS_REJECT_UNAUTHORIZED', 'WRMS_MODE',
  // Amplify console variables reach the Lambda runtime only through this
  // list. Without these two, WRMS_CRON_MODE=external could not be set, so
  // every warm container kept ticking the per-minute jobs against a 5-slot
  // pool -- see src/lib/cron/jobs.ts and docs/operations/scheduled-jobs.md.
  'WRMS_CRON_MODE', 'CRON_SECRET',
  // Opt-in delivery of files by signed storage URL, an S3-compatible
  // endpoint, and CSP enforcement -- see the files route and security-headers.
  'STORAGE_SIGNED_REDIRECT', 'S3_ENDPOINT', 'CSP_ENFORCE',
  // Set in the Amplify console but never passed on, so the upload route read
  // it as unset and direct-to-S3 uploads stayed off in production.
  'STORAGE_DIRECT_UPLOAD',
  // Test/live switch and the yearly prices (annual billing is offered only
  // once all four plan prices are set).
  'STRIPE_MODE',
  'STRIPE_STARTER_ANNUAL_PRICE_ID', 'STRIPE_SMALL_ANNUAL_PRICE_ID',
  'STRIPE_TEAM_ANNUAL_PRICE_ID', 'STRIPE_LARGE_ANNUAL_PRICE_ID',
  'STRIPE_EXTRA_USER_ANNUAL_PRICE_ID',
  // Set by Amplify for each build. Settings → About shows it as the build the
  // workshop is running, so support can tell which release someone is on.
  'AWS_COMMIT_ID'
];

let envProd = '';
let envTsEntries = [];

keys.forEach(k => {
  let val = process.env[k] || process.env[k.toLowerCase()] || '';
  // NODE_TLS_REJECT_UNAUTHORIZED used to default to '0' here, which switched
  // off certificate verification for every outbound HTTPS call the server
  // makes -- Stripe, Google OAuth, SES, SMTP, webhooks -- on every production
  // build that did not set it. Postgres has its own `ssl` setting in
  // src/lib/db.ts and never needed this. It is now written only when an
  // environment sets it deliberately.
  if (val) {
    // Safely write to .env.production without Bash interpolation issues
    envProd += `${k}=${JSON.stringify(val)}\n`;
    envTsEntries.push(`  ${JSON.stringify(k)}: ${JSON.stringify(val)}`);
  }
});

fs.writeFileSync('.env.production', envProd);
console.log('[SUCCESS] Successfully generated .env.production with required variables.');

// The generated file carries DATABASE_URL and BETTER_AUTH_SECRET as literals,
// so anything that imports it carries them too. `server-only` makes a client
// import a build error rather than a silent leak of the database password into
// JavaScript served to every visitor. It has to be emitted here, because this
// script overwrites src/lib/env.ts on every build.
const envTsContent = `// Auto-generated by scripts/generate-env.js at build time
import 'server-only'

export const generatedEnv: Record<string, string> = {
${envTsEntries.join(',\n')}
};

// Immediately populate process.env for AWS Amplify SSR Lambda compute runtime
if (typeof process !== 'undefined' && process.env) {
  for (const [key, val] of Object.entries(generatedEnv)) {
    if (val && !process.env[key]) {
      process.env[key] = val;
    }
  }
}
`;

const envTsPath = path.join(__dirname, '..', 'src', 'lib', 'env.ts');
fs.writeFileSync(envTsPath, envTsContent);
console.log('[SUCCESS] Successfully generated src/lib/env.ts with required variables.');

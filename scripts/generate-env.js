const fs = require('fs');
const path = require('path');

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

if (dbUrl.includes("127.0.0.1") || dbUrl.includes("localhost")) {
  console.error("[ERROR] DATABASE_URL is pointing to localhost!");
  console.error("Failing the build because this is a production deployment.");
  process.exit(1);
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
  'NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY'
];

let envProd = '';

keys.forEach(k => {
  const val = process.env[k] || process.env[k.toLowerCase()] || '';
  if (val) {
    // Safely write to .env.production without Bash interpolation issues
    // Using JSON.stringify ensures proper escaping for dotenv
    envProd += `${k}=${JSON.stringify(val)}\n`;
  }
});

fs.writeFileSync('.env.production', envProd);

console.log('[SUCCESS] Successfully generated .env.production with required variables.');

import * as fs from 'fs';

const missing = [
  'APP_VERSION', 'RELEASE_NOTES_URL', 'VERCEL_URL', 'BACKUP_HEARTBEAT_TOKEN', 
  'CRON_SECRET', 'POSTHOG_KEY', 'POSTHOG_HOST', 'NEXT_PUBLIC_WRMS_PRO_COM_URL', 
  'WEBHOOKS_ALLOW_PRIVATE_TARGETS', 'WRMS_MODE', 'AUDIT_LOG_RETENTION_DAYS', 
  'WEBHOOK_DELIVERY_RETENTION_DAYS', 'DEMO_MODE', 'DEMO_USER_EMAIL', 
  'DEMO_USER_PASSWORD', 'SMTP_FROM_EMAIL', 'SMTP_HOST', 'SMTP_PORT', 
  'SMTP_USER', 'SMTP_PASS', 'SMTP_SECURE', 'SMTP_REJECT_UNAUTHORIZED', 
  'LOG_LEVEL', 'LOG_FORMAT', 'STORAGE_DRIVER', 'STRIPE_MODE', 
  'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_PRO_PRICE_ID', 
  'STRIPE_ENTERPRISE_PRICE_ID', 'ENCRYPTION_KEY'
];

let content = '\n# Generated missing vars\n';
for (const v of missing) {
  content += `${v}=""\n`;
}

fs.appendFileSync('.env.example', content, 'utf8');
console.log('Appended missing variables to .env.example');

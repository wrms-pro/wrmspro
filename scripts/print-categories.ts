import fs from 'node:fs';

const data = JSON.parse(fs.readFileSync('actions-inventory-reconciliation.json', 'utf8'));

console.log('=== 22 EXEMPT ACTIONS (skipSubscriptionCheck: true) ===');
data.filter((a: any) => a.classification === 'Exempt Non-Operational Action').forEach((a: any) => {
  console.log(`- [${a.name}] (${a.file}) | Mutates: ${a.mutatesWhat} | Reason: ${a.exemptionReason}`);
});

console.log('\n=== 14 PLATFORM ADMIN ACTIONS ===');
data.filter((a: any) => a.classification === 'Platform Admin Action').forEach((a: any) => {
  console.log(`- [${a.name}] (${a.file}) | Mutates: ${a.mutatesWhat}`);
});

console.log('\n=== 9 PUBLIC / PRE-AUTH ACTIONS ===');
data.filter((a: any) => a.classification === 'Public / Pre-Auth Action').forEach((a: any) => {
  console.log(`- [${a.name}] (${a.file}) | Mutates: ${a.mutatesWhat}`);
});

console.log('\n=== 16 INTERNAL HELPERS ===');
data.filter((a: any) => a.classification === 'Internal Utility / Helper').forEach((a: any) => {
  console.log(`- [${a.name}] (${a.file}) | Mutates: ${a.mutatesWhat}`);
});

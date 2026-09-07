import * as fs from 'fs';
const schema = fs.readFileSync('prisma/schema.prisma', 'utf8');
const lines = schema.split('\n');
const nullableOrgIds = lines.filter(l => l.includes('organizationId') && l.includes('String?'));
console.log('Nullable org ids:', nullableOrgIds);

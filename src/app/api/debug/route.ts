import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { generatedEnv } from '@/lib/env';
import { Pool } from 'pg';

export const dynamic = 'force-dynamic';

export async function GET() {
  const url = process.env.DATABASE_URL || generatedEnv.DATABASE_URL || '';
  let safeUrl = '';
  try {
    const u = new URL(url);
    safeUrl = `${u.protocol}//${u.username}:***@${u.hostname}:${u.port || 5432}${u.pathname}`;
  } catch (e: any) {
    safeUrl = `Invalid URL: ${e.message}`;
  }

  const results: Record<string, any> = {
    safeUrl,
    envLength: url.length,
    processEnvKeys: Object.keys(process.env).filter(k => k.includes('DATA') || k.includes('AUTH') || k.includes('URL') || k.includes('PG')),
  };

  // Test 1: Direct node-postgres Pool
  try {
    let cleanUrl = url;
    if (cleanUrl.includes('sslmode=')) {
      cleanUrl = cleanUrl.replace(/([&?]sslmode=[^&]+)/g, '');
    }
    const pool = new Pool({
      connectionString: cleanUrl,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 5000,
    });
    const pgRes = await pool.query('SELECT 1 as direct_pg');
    results.directPg = { success: true, rows: pgRes.rows };
    await pool.end();
  } catch (err: any) {
    results.directPg = {
      success: false,
      name: err.name,
      message: err.message,
      code: err.code,
      stack: err.stack,
    };
  }

  // Test 2: Singleton db
  try {
    const res = await db.$queryRaw`SELECT 1 as singleton`;
    results.singletonDb = { success: true, rows: res };
  } catch (err: any) {
    results.singletonDb = {
      success: false,
      name: err.name,
      message: err.message,
      meta: err.meta,
      stack: err.stack,
    };
  }

  return NextResponse.json(results, { status: results.directPg.success ? 200 : 500 });
}


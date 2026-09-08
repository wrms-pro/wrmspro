import { NextResponse } from 'next/server';
import { Pool } from 'pg';
import { generatedEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';

export async function GET() {
  const url = process.env.DATABASE_URL || generatedEnv.DATABASE_URL || '';
  let connectionString = url;
  if (connectionString.includes('sslmode=')) {
    connectionString = connectionString.replace(/([&?]sslmode=[^&]+)/g, '');
  }

  const isRemoteDb =
    connectionString &&
    !connectionString.includes("localhost") &&
    !connectionString.includes("127.0.0.1");

  const pool = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 5000,
    ...(isRemoteDb ? { ssl: { rejectUnauthorized: false } } : {}),
  });

  try {
    const res = await pool.query('SELECT 1 as val');
    return NextResponse.json({ success: true, val: res.rows[0].val, urlLength: url.length });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message, stack: err.stack, urlLength: url.length }, { status: 500 });
  } finally {
    await pool.end();
  }
}

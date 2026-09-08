import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const res = await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ db: 'ok', queryResult: res, env: Object.keys(process.env).filter(k => process.env[k]) });
  } catch (err: any) {
    return NextResponse.json({ error: err.message, stack: err.stack, env: Object.keys(process.env) }, { status: 500 });
  }
}

import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { generatedEnv } from '@/lib/env';

export const dynamic = 'force-dynamic'

export async function GET() {
  const envDebug = {
    processEnvUrl: process.env.DATABASE_URL || '<empty>',
    processEnvUrlLength: process.env.DATABASE_URL?.length,
    generatedEnvUrl: generatedEnv.DATABASE_URL || '<empty>',
    generatedEnvUrlLength: generatedEnv.DATABASE_URL?.length,
  };

  try {
    const res = await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ db: 'ok', queryResult: res, envDebug });
  } catch (err: any) {
    return NextResponse.json({ error: err.message, stack: err.stack, envDebug }, { status: 500 });
  }
}

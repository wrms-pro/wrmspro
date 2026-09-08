import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const res = await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ success: true, db: res });
  } catch (err: any) {
    let engineExists = false;
    try {
      const files = fs.readdirSync(path.join(process.cwd(), 'node_modules', '@prisma', 'client'));
      engineExists = files.some(f => f.includes('engine'));
    } catch {
      //
    }
    
    return NextResponse.json({
      errorName: err.name,
      errorMessage: err.message,
      errorStack: err.stack,
      envHasDbUrl: !!process.env.DATABASE_URL,
      cwd: process.cwd(),
      engineExists
    });
  }
}

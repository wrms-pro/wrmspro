import { NextResponse } from 'next/server';
import { generatedEnv } from '@/lib/env';

export async function GET() {
  return NextResponse.json({
    generatedEnv: generatedEnv,
    processEnvKeys: Object.keys(process.env).filter(k => k.includes('DATABASE') || k.includes('AUTH') || k.includes('URL')),
    databaseUrlValue: process.env.DATABASE_URL,
    betterAuthSecretValue: process.env.BETTER_AUTH_SECRET,
  });
}

import { PrismaClient } from "@prisma/client";
import { logger } from "@/lib/logger";
import { generatedEnv } from "./env";

const log = logger.child({ component: "db" });

// AWS Amplify Next.js 14 SSR Lambda workaround:
// Inject generated environment variables into process.env
Object.entries(generatedEnv).forEach(([key, val]) => {
  if (val && !process.env[key]) {
    process.env[key] = val;
  }
});

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient() {
  try {
    const fs = require('fs');
    const path = require('path');
    const dotenv = require('dotenv');
    
    // AWS Amplify Lambda runtime can have different cwds.
    const possiblePaths = [
      path.join(process.cwd(), '.env.production'),
      path.join(process.cwd(), '.next', 'standalone', '.env.production'),
      path.join(process.cwd(), '..', '.env.production')
    ];
    
    for (const envPath of possiblePaths) {
      if (fs.existsSync(envPath)) {
        dotenv.config({ path: envPath });
        console.log('Successfully loaded .env.production from:', envPath);
        break;
      }
    }
  } catch (e) {
    console.warn('Could not load .env.production dynamically:', e);
  }

  let connectionString = process.env.DATABASE_URL || generatedEnv.DATABASE_URL || '';
  if (connectionString.includes('sslmode=')) {
    connectionString = connectionString.replace(/([&?]sslmode=[^&]+)/g, '');
  }

  const isRemoteDb =
    connectionString &&
    !connectionString.includes("localhost") &&
    !connectionString.includes("127.0.0.1");

  console.log('Using native Prisma Client with direct URL connection');
  return new PrismaClient({
    datasources: {
      db: {
        url: connectionString
      }
    },
    log: process.env.NODE_ENV === "development" ? ["query", "error", "warn"] : ["error"],
  });
}

export const db = globalForPrisma.prisma ?? createPrismaClient();

globalForPrisma.prisma = db;


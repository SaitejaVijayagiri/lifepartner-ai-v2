import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';

const connectionString = process.env.DATABASE_URL;

// Supabase requires SSL. The pg Pool needs explicit SSL config — 
// NODE_TLS_REJECT_UNAUTHORIZED=0 alone does NOT apply to the pg Pool adapter.
const pool = new Pool({
    connectionString,
    max: parseInt(process.env.DB_POOL_MAX || '15', 10),
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 10000,
    statement_timeout: 15000,
    keepAlive: true,
    allowExitOnIdle: false,
    ssl: process.env.NODE_ENV === 'production'
        ? { rejectUnauthorized: false }
        : false
});

export { pool }; // Export pool for health checks

const adapter = new PrismaPg(pool);

export const prisma = new PrismaClient({ adapter });

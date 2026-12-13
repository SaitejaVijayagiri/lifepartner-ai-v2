// MUST be first: load env vars before any imports read process.env
import dotenv from 'dotenv';
dotenv.config();
import crypto from 'crypto';

// Global Process Safety Guards (installed early to catch any startup exceptions)
process.on('unhandledRejection', (reason, promise) => {
    console.error('⚠️ Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (err) => {
    console.error('⚠️ Uncaught Exception during startup or execution:', err);
});

// SECURITY: Strict TLS certificate verification is enforced in production.
// Do NOT disable NODE_TLS_REJECT_UNAUTHORIZED globally as it opens outbound HTTPS calls to MITM attacks.

// SECURITY: Fail fast in production if critical secrets are missing — never run with a static hardcoded fallback
if (!process.env.JWT_SECRET) {
    if (process.env.NODE_ENV === 'production' && !process.env.JEST_WORKER_ID) {
        throw new Error('CRITICAL SECURITY ERROR: JWT_SECRET environment variable must be set in production.');
    }
    console.warn('⚠️ JWT_SECRET not set in non-production environment; using ephemeral random secret for this process.');
    process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
}

import express from 'express';
import cors from 'cors';
import cron from 'node-cron';
import cookieParser from 'cookie-parser';
import { generateBlogPost } from './services/blogGenerator';
// import { pool, checkDbConnection } from './db'; -> Removed

import authRoutes from './routes/auth';
import profileRoutes from './routes/profile';
import matchRoutes from './routes/matches';
import interactionRoutes from './routes/interactions';
import chatRoutes from './routes/chat';
import gameRoutes from './routes/games';
import paymentRoutes from './routes/payments';
import walletRoutes from './routes/wallet';
import aiRoutes from './routes/ai';
import notificationRoutes from './routes/notifications';
import reportRoutes from './routes/reports';
import adminRoutes from './routes/admin';
import blogRoutes from './routes/blog';
import migrateRoutes from './routes/migrate';
import photoRoutes from './routes/photo';
import eventRoutes from './routes/events';
import webhookRoutes from './routes/webhooks';
import dateRoutes from './routes/dates';
import instantsRoutes from './routes/instants';
import analyticsRoutes from './routes/analytics';
import { initAngelTimer } from './services/angelTimer';
import path from 'path';


import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { withCronLock } from './utils/cronLock';
import {
    closeRedis,
    createRedisRateLimitStore,
    isRedisConfigured,
    isRedisReady
} from './services/redisClient';

export const app = express();
app.disable('x-powered-by');
app.use(compression());
app.use(cookieParser());
app.set('trust proxy', true);

const PORT = parseInt(process.env.PORT || '8080', 10);

const extractClientIp = (req: any): string => (
    req.headers['cf-connecting-ip'] ||
    req.headers['x-real-ip'] ||
    (typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0].trim() : null) ||
    req.ip ||
    '127.0.0.1'
);

const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 2500,
    keyGenerator: extractClientIp,
    store: createRedisRateLimitStore('lp:rl:global:'),
    passOnStoreError: true,
    skip: (req) => req.path === '/health' || req.path === '/healthz' || req.path === '/' || req.method === 'OPTIONS',
    standardHeaders: true,
    legacyHeaders: false,
    validate: false,
    message: "Too many requests from this IP, please try again later."
});

const authLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 200,
    keyGenerator: extractClientIp,
    store: createRedisRateLimitStore('lp:rl:auth:'),
    passOnStoreError: true,
    standardHeaders: true,
    legacyHeaders: false,
    validate: false,
});

const contactLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 30,
    keyGenerator: extractClientIp,
    store: createRedisRateLimitStore('lp:rl:contact:'),
    passOnStoreError: true,
    validate: false,
    message: "Too many contact requests, please try again later."
});

const ALLOWED_ORIGINS = [
    'https://lifepartnerai.in',
    'https://www.lifepartnerai.in',
    'http://localhost:3000',
    'capacitor://localhost',
    'http://localhost',
    'https://localhost',
    'http://localhost:3005',
    'http://localhost:3006',
    'http://localhost:4200',
    ...(process.env.EXTRA_ALLOWED_ORIGINS ? process.env.EXTRA_ALLOWED_ORIGINS.split(',').map(o => o.trim()) : [])
];

function isAllowedOrigin(origin?: string): boolean {
    if (!origin) return true;
    if (ALLOWED_ORIGINS.includes(origin)) return true;
    try {
        const parsed = new URL(origin);
        if (parsed.protocol === 'https:') {
            if (parsed.hostname === 'lifepartnerai.in' || parsed.hostname.endsWith('.lifepartnerai.in')) {
                return true;
            }
            if (parsed.hostname.endsWith('.vercel.app')) {
                return true;
            }
        }
        if (
            process.env.NODE_ENV !== 'production' &&
            parsed.protocol === 'http:' &&
            (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
        ) {
            return true;
        }
    } catch {
        return false;
    }
    return false;
}

app.use(cors({
    origin: function (origin, callback) {
        if (isAllowedOrigin(origin)) {
            return callback(null, true);
        }
        console.warn(`[CORS] Blocked request from origin: ${origin}`);
        return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
    exposedHeaders: ['Content-Range', 'Accept-Ranges', 'Content-Length']
}));

app.use(globalLimiter);

// Parse request bodies FIRST — logger must come after so req.body is populated
// Capture rawBody buffer for Cashfree webhook signature verification
app.use(express.json({ 
    limit: '50mb',
    verify: (req: any, _res, buf) => {
        req.rawBody = buf;
    }
}));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Global Request Logger — lightweight non-blocking logger
app.use((req, res, next) => {
    if (process.env.NODE_ENV !== 'production') {
        console.log(`📨 [${req.method}] ${req.url}`);
    }
    next();
});

// Serve uploads with 7-day browser caching for fast image loading
app.use('/uploads', express.static('uploads', {
    maxAge: '7d',
    etag: true,
    immutable: true
}));

app.use('/ai', aiRoutes);

app.get('/', (req, res) => {
    res.send('Life Partner AI Backend is Running (Production Mode)');
});

// Liveness probe endpoint for Cloud Run
app.get(['/healthz', '/livez'], (req, res) => {
    res.status(200).send('OK');
});

// Health Check endpoint — tests DB connectivity
app.get('/health', async (req, res) => {
    let dbStatus = 'connected';
    let dbError = null;
    try {
        await prisma.$queryRaw`SELECT 1`;
    } catch (e: any) {
        dbStatus = 'connecting';
        dbError = e?.message || String(e);
    }
    res.status(200).json({
        status: 'ok',
        db: dbStatus,
        redis: isRedisConfigured() ? (isRedisReady() ? 'connected' : 'connecting') : 'disabled',
        error: dbError,
        googleOAuthConfigured: Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()),
        env: process.env.NODE_ENV,
        timestamp: new Date().toISOString()
    });
});

app.use('/auth', authLimiter, authRoutes);
app.use('/profile', profileRoutes);
app.use('/matches', matchRoutes);
app.use('/interactions/contact', contactLimiter);
app.use('/interactions', interactionRoutes);
app.use('/messages', chatRoutes);
app.use('/games', gameRoutes);
app.use('/payments', paymentRoutes);
app.use('/notifications', notificationRoutes);
app.use('/reports', reportRoutes);
app.use('/admin', adminRoutes);
app.use('/wallet', walletRoutes);
app.use('/calls', require('./routes/calls').default || require('./routes/calls'));
app.use('/verification', require('./routes/verification').default || require('./routes/verification'));
app.use('/blog', blogRoutes);
// SECURITY: /migrate is a one-time route — disabled in production to prevent abuse.
// Re-enable only locally when running pending migrations.
if (process.env.NODE_ENV !== 'production') {
    app.use('/migrate', migrateRoutes);
    console.log('⚠️  /migrate route enabled (non-production mode)');
}
app.use('/photo', photoRoutes);     // Image proxy — bypasses India ISP Supabase DNS block
app.use('/events', eventRoutes);    // Meet Spots feature
app.use('/dates', dateRoutes);      // 1-on-1 Meet Dates feature
app.use('/instants', instantsRoutes);  // Instants View-Once Snaps
app.use('/api/instants', instantsRoutes); // API fallback
app.use('/analytics', analyticsRoutes); // User drop-off & telemetry analytics
app.use('/api/analytics', analyticsRoutes);
app.use('/webhooks', webhookRoutes); // Webhook receiver for Resend

// Debug Environment on Startup
console.log("------------------------------------------------");
console.log("🚀 Server Starting...");
console.log(`📧 EMAIL_FROM: '${process.env.EMAIL_FROM}'`);
console.log(`🔑 RESEND_KEY: '${process.env.RESEND_API_KEY ? process.env.RESEND_API_KEY.substring(0, 5) + '...' : 'MISSING'}'`);
console.log("------------------------------------------------");

import { prisma } from './prisma';

const { createServer } = require('http');
const { initSocket, closeSocketServer } = require('./socket');

export const httpServer = createServer(app);
// Keep-alive > 60s prevents HTTP 502 race conditions behind Google Cloud Load Balancing
httpServer.keepAliveTimeout = 65000;
httpServer.headersTimeout = 66000;
initSocket(httpServer);

const shouldListen = require.main === module || !process.env.JEST_WORKER_ID;
if (shouldListen) {
    httpServer.listen(PORT, '0.0.0.0', () => {
        console.log(`🚀 LifePartner Backend running on port ${PORT} at 0.0.0.0`);
        prisma.$connect()
            .then(async () => {
                console.log("✅ Prisma Connected (Schema Verified)");

                // Start Angel Timer
                initAngelTimer();

                // Start Witty Push Notifications Cron
                const { initWittyNotificationsCron } = require('./services/wittyNotifications');
                initWittyNotificationsCron();

                // Start Female Match Reminders Cron
                const { initFemaleMatchRemindersCron } = require('./services/femaleMatchReminders');
                initFemaleMatchRemindersCron();

                // Start Weekly Curated Top Matches Cron (Sundays at 10 AM)
                const { initWeeklyCuratedMatchesCron } = require('./services/weeklyCuratedMatches');
                initWeeklyCuratedMatchesCron();

                // ⏰ Auto-cleanup expired stories (guarded across Cloud Run replicas)
                const { cleanupExpiredStories } = require('./services/storyCleanup');
                const bootCleanupTimer = setTimeout(() => {
                    withCronLock('story_cleanup_boot', 300, async () => {
                        const cnt = await cleanupExpiredStories();
                        if (cnt > 0) console.log(`[StoryCleanup] Purged expired stories for ${cnt} profiles at boot.`);
                    }).catch((err: any) => console.error("[StoryCleanup] Initial cleanup error:", err));
                }, 15000);
                if (typeof bootCleanupTimer.unref === 'function') bootCleanupTimer.unref();
                cron.schedule('0 * * * *', async () => {
                    try {
                        await withCronLock('story_cleanup_hourly', 3400, async () => {
                            const cnt = await cleanupExpiredStories();
                            if (cnt > 0) console.log(`[CRON] Cleaned up expired stories for ${cnt} profiles.`);
                        });
                    } catch (err) {
                        console.error("[CRON] Story cleanup error:", err);
                    }
                });
                console.log("⏰ Hourly Story Expiration Cleanup Scheduled.");

                // ⏰ Start Daily SEO Blog Generation (guarded across Cloud Run replicas)
                cron.schedule('0 12 * * *', async () => {
                    try {
                        await withCronLock('daily_seo_blog', 43200, async () => {
                            console.log("[CRON] Running Daily SEO Blog Generator for Indian & Global Matrimony...");
                            await generateBlogPost();
                            console.log("[CRON] Successfully generated daily SEO blog post.");
                        });
                    } catch (error) {
                        console.error("[CRON] Failed to generate daily blog:", error);
                    }
                });
                console.log("⏰ Daily Blog Generation Cron Job Scheduled for 12:00 PM.");
            })
            .catch((e: any) => {
                console.error("❌ Prisma Connection Warning (will retry on incoming queries):", e?.message || e);
            });
    });
}

// Global Process Safety Guards
process.on('unhandledRejection', (reason, promise) => {
    console.error('⚠️ Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (err) => {
    console.error('⚠️ Uncaught Exception:', err);
});

// Graceful Cloud Run / container shutdown (cleans distributed presence, sockets, Redis, and DB pool)
if (!process.env.JEST_WORKER_ID) {
    let isShuttingDown = false;
    const shutdownGracefully = async (signal: string) => {
        if (isShuttingDown) return;
        isShuttingDown = true;
        console.log(`🛑 Received ${signal}; draining HTTP, Socket.IO, Redis, and PostgreSQL connections...`);

        const forceExitTimer = setTimeout(() => {
            console.warn('⚠️ Graceful shutdown timeout reached; forcing exit.');
            process.exit(0);
        }, 8000);
        if (typeof forceExitTimer.unref === 'function') forceExitTimer.unref();

        try {
            await closeSocketServer();
        } catch {}

        await Promise.race([
            new Promise<void>((resolve) => httpServer.close(() => resolve())),
            new Promise<void>((resolve) => setTimeout(resolve, 2500))
        ]);

        await Promise.allSettled([
            closeRedis(),
            prisma.$disconnect()
        ]);

        console.log('✅ Graceful shutdown complete.');
        process.exit(0);
    };

    process.on('SIGTERM', () => { void shutdownGracefully('SIGTERM'); });
    process.on('SIGINT', () => { void shutdownGracefully('SIGINT'); });
}

import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma } from '../prisma';
import { onCacheInvalidation, publishCacheInvalidation } from '../services/redisClient';

interface CachedAuthUser {
    is_banned: boolean | null;
    is_deactivated: boolean | null;
    deactivated_until: Date | null;
    is_verified: boolean | null;
    passwordChangedAt?: number | null;
    expiresAt: number;
}

const AUTH_CACHE_MAX = 5000;
const AUTH_CACHE_TTL_MS = 15 * 1000;
const authStatusCache = new Map<string, CachedAuthUser>();

onCacheInvalidation((msg) => {
    if (msg.target === 'auth') {
        if (msg.op === 'delete' && msg.key) authStatusCache.delete(msg.key);
        else if (msg.op === 'clear') authStatusCache.clear();
    }
});

export function invalidateAuthCache(userId?: string | null) {
    if (!userId) return;
    authStatusCache.delete(userId);
    publishCacheInvalidation({ target: 'auth', op: 'delete', key: userId });
}

async function getAuthUserStatus(userId: string) {
    const useCache = !process.env.JEST_WORKER_ID;
    const now = Date.now();
    if (useCache) {
        const hit = authStatusCache.get(userId);
        if (hit && hit.expiresAt > now) {
            return hit;
        }
        if (hit) authStatusCache.delete(userId);
    }

    const user = await prisma.users.findUnique({
        where: { id: userId },
        select: { is_banned: true, is_deactivated: true, deactivated_until: true, is_verified: true }
    });

    let passwordChangedAt: number | null = null;
    if (user && typeof (prisma as any).profiles?.findUnique === 'function') {
        try {
            const prof = await prisma.profiles.findUnique({
                where: { user_id: userId },
                select: { metadata: true }
            });
            const rawTs = Number((prof?.metadata as any)?.password_changed_at || 0);
            if (Number.isFinite(rawTs) && rawTs > 0) passwordChangedAt = rawTs;
        } catch (_) {}
    }

    const enriched: CachedAuthUser | null = user ? { ...user, passwordChangedAt, expiresAt: now + AUTH_CACHE_TTL_MS } : null;
    if (useCache && enriched) {
        if (authStatusCache.size >= AUTH_CACHE_MAX) {
            const oldestKey = authStatusCache.keys().next().value;
            if (oldestKey) authStatusCache.delete(oldestKey);
        }
        authStatusCache.set(userId, enriched);
    }
    return enriched;
}

export const authenticateToken = (req: any, res: Response, next: NextFunction) => {
    let token = req.cookies?.token;
    if (!token) {
        const authHeader = req.headers['authorization'];
        if (authHeader) {
            token = authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : authHeader;
        }
    }

    if (!token) return res.sendStatus(401);

    // JWT_SECRET guaranteed by startup guard in server.ts (throws if missing)
    const secret = process.env.JWT_SECRET!;
    jwt.verify(token, secret, { algorithms: ['HS256'] }, async (err: any, decoded: any) => {
        if (err) return res.sendStatus(401);
        
        try {
            const user = await getAuthUserStatus(decoded.userId);

            if (!user) return res.sendStatus(401);
            if (user.is_banned) {
                return res.status(403).json({ error: "Your account is banned." });
            }
            if (user.passwordChangedAt && typeof decoded?.iat === 'number' && decoded.iat < user.passwordChangedAt) {
                return res.status(401).json({ error: "Session invalidated after password change. Please sign in again." });
            }
            if (user.is_verified === false) {
                return res.status(403).json({ error: "Please verify your email via OTP before continuing.", requiresVerification: true });
            }

            if (user.is_deactivated) {
                const now = new Date();
                if (user.deactivated_until && now > new Date(user.deactivated_until)) {
                    // Auto-reactivate user if the 15-day period has passed
                    await prisma.users.update({
                        where: { id: decoded.userId },
                        data: { is_deactivated: false, deactivated_until: null }
                    });
                    invalidateAuthCache(decoded.userId);
                } else {
                    return res.status(403).json({ error: "Your account is temporarily deactivated." });
                }
            }

            req.user = decoded;
            next();
        } catch (dbErr) {
            console.error("Auth middleware db check failed", dbErr);
            return res.sendStatus(500);
        }
    });
};

export const authenticateOptional = (req: any, res: Response, next: NextFunction) => {
    let token = req.cookies?.token;
    if (!token) {
        const authHeader = req.headers['authorization'];
        token = authHeader && authHeader.split(' ')[1];
    }

    if (!token) {
        req.user = undefined;
        return next();
    }

    // JWT_SECRET guaranteed by startup guard in server.ts (throws if missing)
    const secret = process.env.JWT_SECRET!;
    jwt.verify(token, secret, { algorithms: ['HS256'] }, async (err: any, decoded: any) => {
        if (err) {
            // If token is invalid (expired), treat as guest instead of 401 blocking
            req.user = undefined;
            return next();
        }

        try {
            const user = await getAuthUserStatus(decoded.userId);

            if (!user || user.is_banned || user.is_verified === false) {
                req.user = undefined;
            } else if (user.is_deactivated) {
                const now = new Date();
                if (user.deactivated_until && now > new Date(user.deactivated_until)) {
                    await prisma.users.update({
                        where: { id: decoded.userId },
                        data: { is_deactivated: false, deactivated_until: null }
                    });
                    invalidateAuthCache(decoded.userId);
                    req.user = decoded;
                } else {
                    req.user = undefined;
                }
            } else {
                req.user = decoded;
            }
        } catch (dbErr) {
            req.user = undefined;
        }
        next();
    });
};

// NOTE: requireAdmin has been removed from this file.
// Use the adminAuth middleware from middleware/adminAuth.ts instead.
// That middleware performs a proper DB lookup for is_admin status, since
// the JWT payload only contains { userId } \u2014 not the is_admin flag.

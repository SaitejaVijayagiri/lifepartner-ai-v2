import express from 'express';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
// import { pool } from '../db';
import { prisma } from '../prisma';
import { Resend } from 'resend';
import validateEmail from 'deep-email-validator';
import { authenticateToken, invalidateAuthCache } from '../middleware/auth';
import { trackGrowthEvent, parseTrafficSource, detectRequestPlatform, recordDailyUserActive } from '../services/growthAnalytics';
import { autoEnrollAndroidTester } from '../services/betaTesters';
import { EmailService } from '../services/email';
import { EmailTracker } from '../services/emailTracker';
import { normalizeGender, isFemaleUser } from '../utils/gender';
import { normalizeReferralCodeInput, resolveReferrerId } from '../utils/referral';
import { getRedisClient, isRedisReady } from '../services/redisClient';

const DEFAULT_GOOGLE_CLIENT_ID = '326304538770-5tskm10njnb8e5kkh1gdp4as7sb7km9b.apps.googleusercontent.com';

const OTP_MAX_ATTEMPTS = 5;
const OTP_LOCK_WINDOW_MS = 10 * 60 * 1000;
const EMAIL_VERIFICATION_OTP_EXPIRY_MS = 30 * 60 * 1000; // 30 mins (tolerates temporary Gmail deferrals)
const OTP_REUSE_MIN_REMAINING_MS = 5 * 60 * 1000; // Reuse still-valid OTP so delayed emails stay usable
const otpFailureMap = new Map<string, { count: number; lockedUntil: number }>();

function resolveReusableOtp(existingCode?: string | null, existingExpiresAt?: Date | string | null): {
    otp: string;
    otpExpiresAt: Date;
    rotated: boolean;
} {
    const cleanExisting = typeof existingCode === 'string' ? existingCode.trim() : '';
    if (/^\d{6}$/.test(cleanExisting) && existingExpiresAt) {
        const expMs = new Date(existingExpiresAt).getTime();
        if (Number.isFinite(expMs) && expMs - Date.now() >= OTP_REUSE_MIN_REMAINING_MS) {
            return { otp: cleanExisting, otpExpiresAt: new Date(expMs), rotated: false };
        }
    }
    return {
        otp: generateSecureOtp(),
        otpExpiresAt: new Date(Date.now() + EMAIL_VERIFICATION_OTP_EXPIRY_MS),
        rotated: true
    };
}

function generateSecureOtp(): string {
    return crypto.randomInt(100000, 1000000).toString();
}

function sanitizeUtmField(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim() ? value.trim().slice(0, 80) : undefined;
}

async function getOtpLockRemainingSec(key: string): Promise<number> {
    if (isRedisReady()) {
        try {
            const ttl = await getRedisClient()!.ttl(`lp:otp_lock:${key}`);
            if (ttl > 0) return ttl;
        } catch (_) {}
    }
    const entry = otpFailureMap.get(key);
    if (!entry) return 0;
    const remainingMs = entry.lockedUntil - Date.now();
    if (remainingMs <= 0) {
        if (entry.lockedUntil > 0) otpFailureMap.delete(key);
        return 0;
    }
    return Math.ceil(remainingMs / 1000);
}

async function recordOtpFailure(key: string): Promise<{ lockedFor: number; remainingAttempts: number }> {
    const lockWindowSec = Math.ceil(OTP_LOCK_WINDOW_MS / 1000);
    if (isRedisReady()) {
        try {
            const client = getRedisClient()!;
            const failKey = `lp:otp_fail:${key}`;
            const lockKey = `lp:otp_lock:${key}`;
            const nextCount = await client.incr(failKey);
            if (nextCount === 1) {
                await client.expire(failKey, lockWindowSec);
            }
            if (nextCount >= OTP_MAX_ATTEMPTS) {
                await client.set(lockKey, '1', 'EX', lockWindowSec);
                await client.del(failKey);
                otpFailureMap.set(key, { count: nextCount, lockedUntil: Date.now() + OTP_LOCK_WINDOW_MS });
                return { lockedFor: lockWindowSec, remainingAttempts: 0 };
            }
            return { lockedFor: 0, remainingAttempts: Math.max(0, OTP_MAX_ATTEMPTS - nextCount) };
        } catch (_) {}
    }
    if (otpFailureMap.size > 5000) {
        const now = Date.now();
        for (const [k, v] of otpFailureMap.entries()) {
            if (v.lockedUntil > 0 && v.lockedUntil <= now) otpFailureMap.delete(k);
        }
        if (otpFailureMap.size > 5000) otpFailureMap.clear();
    }
    const current = otpFailureMap.get(key) || { count: 0, lockedUntil: 0 };
    const nextCount = current.count + 1;
    const lockedUntil = nextCount >= OTP_MAX_ATTEMPTS ? Date.now() + OTP_LOCK_WINDOW_MS : 0;
    otpFailureMap.set(key, { count: nextCount, lockedUntil });
    return {
        lockedFor: lockedUntil > 0 ? lockWindowSec : 0,
        remainingAttempts: Math.max(0, OTP_MAX_ATTEMPTS - nextCount)
    };
}

function clearOtpFailures(key: string): void {
    otpFailureMap.delete(key);
    if (isRedisReady()) {
        const client = getRedisClient()!;
        client.del(`lp:otp_fail:${key}`, `lp:otp_lock:${key}`).catch(() => {});
    }
}

async function generateUniqueReferralCode(tx: any, rawName?: string | null): Promise<string> {
    const safeName = rawName || 'LP';
    const baseName = safeName.replace(/[^a-zA-Z]/g, '').substring(0, 4).toUpperCase() || 'LP';
    for (let attempt = 0; attempt < 3; attempt++) {
        const suffix = crypto.randomBytes(3).toString('hex').toUpperCase(); // 6 chars => <=10 total
        const candidate = `${baseName}${suffix}`;
        if (typeof tx?.users?.findUnique === 'function') {
            const existing = await tx.users.findUnique({ where: { referral_code: candidate } });
            if (!existing) return candidate;
        } else {
            return candidate;
        }
    }
    return `LP${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

const router = express.Router();
const resend = new Resend(process.env.RESEND_API_KEY || 're_123_mock');

// JWT_SECRET is guaranteed to be set — server.ts throws at startup if missing
const JWT_SECRET = process.env.JWT_SECRET!;

const TOKEN_EXPIRY = '365d';
const COOKIE_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;

// Helper: Generate Token
const generateToken = (userId: string) => {
    return jwt.sign({ userId }, JWT_SECRET, { expiresIn: TOKEN_EXPIRY });
};

// Helper: Set HttpOnly Cookie
const setTokenCookie = (res: express.Response, token: string) => {
    res.cookie('token', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
        maxAge: COOKIE_MAX_AGE_MS // Persistent session until explicit logout (1-year sliding)
    });
};

router.post('/logout', (req, res) => {
    res.clearCookie('token', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    });
    res.json({ success: true, message: "Logged out" });
});

// 1. Register with Instant Verification
router.post('/register', async (req, res) => {
    try {
        const rawEmail = req.body.email;
        const email = rawEmail ? String(rawEmail).trim().toLowerCase() : undefined;
        const rawPhone = req.body.phone;
        const phone = (typeof rawPhone === 'string' || typeof rawPhone === 'number')
            ? (String(rawPhone).trim() || undefined)
            : undefined;
        const { password, full_name, age, gender, location_name } = req.body;

        // Clean & parse demographic values
        const parsedAge = age ? parseInt(String(age), 10) : undefined;
        const validAge = (parsedAge && !isNaN(parsedAge) && parsedAge >= 18 && parsedAge <= 99) ? parsedAge : undefined;
        const cleanGender = normalizeGender(gender);
        const cleanIntent = req.body?.intent && String(req.body.intent).trim().toLowerCase() === 'dating' ? 'dating' : 'matrimony';

        // 1. Validation
        if ((!email && !phone) || !password) {
            return res.status(400).json({ error: "Email/Phone and Password required" });
        }
        if (typeof password !== 'string' || password.length < 6) {
            return res.status(400).json({ error: "Password must be at least 6 characters long." });
        }

        // 1.5 Deterministic Email Validation (Regex + Disposable Domain Blocker)
        // NOTE: Live DNS MX and mailcheck typo validators are intentionally disabled because
        // container DNS timeouts and regional/academic domains (.co.in, .ac.in, .org.in) caused false rejections.
        if (email) {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(email)) {
                return res.status(400).json({ error: "Please enter a valid email address." });
            }

            const { isDisposableEmail } = require('../utils/disposableEmailBlocker');
            if (isDisposableEmail(email)) {
                return res.status(400).json({ error: "Please use a valid, non-disposable email address." });
            }

            const isSuppressedEmail = await EmailTracker.getInstance().isSuppressed(email);
            if (isSuppressedEmail) {
                return res.status(400).json({ error: "This email address previously bounced and cannot receive verification emails. Please use a valid, active email address." });
            }
        }

        const targetEmail = email;

        // 2. Check existence (case-insensitive email lookup)
        const existingUser = await prisma.users.findFirst({
            where: {
                OR: [
                    ...(email ? [{ email: { equals: email, mode: 'insensitive' as const } }] : []),
                    ...(phone ? [{ phone }] : [])
                ]
            }
        });

        if (existingUser) {
            const isMatchingPassword = (password && existingUser.password_hash && existingUser.password_hash !== 'google_auth_placeholder')
                ? await bcrypt.compare(password, existingUser.password_hash)
                : false;

            if (existingUser.is_deactivated) {
                try {
                    const prof = await prisma.profiles.findUnique({ where: { user_id: existingUser.id }, select: { metadata: true } });
                    if ((prof?.metadata as any)?.safety_quarantined) {
                        return res.status(403).json({ error: "Your account has been suspended for safety review. Contact safety@lifepartnerai.in." });
                    }
                } catch {}
            }

            // Self-Healing / Idempotent Retry Logic (unverified accounts ONLY):
            // Never auto-verify or issue a session token without email OTP verification.
            if (!existingUser.is_verified && isMatchingPassword && !existingUser.is_banned) {
                console.log(`♻️ Unverified registration retry (sending OTP) for user: ${email || phone}`);

                const passwordHash = existingUser.password_hash;
                // Preserve existing normalized gender so idempotent retries cannot escalate privileges or flip gender to Female VIP
                const existingGenderNormalized = normalizeGender(existingUser.gender) || (existingUser.gender ? String(existingUser.gender).trim() : null);
                const resolvedGender = existingGenderNormalized || cleanGender || null;
                const resolvedAge = existingUser.age || validAge || null;

                let existingProf: any = null;
                let prevMeta: any = {};
                try {
                    existingProf = await prisma.profiles.findUnique({ where: { user_id: existingUser.id } });
                    prevMeta = (existingProf?.metadata as any) || {};
                } catch {}

                const retryReferredById = (!existingUser.referred_by && prevMeta?.onboarding_completed !== true && req.body.referralCode)
                    ? await resolveReferrerId(prisma, req.body.referralCode, existingUser.id)
                    : null;

                const retryEmail = existingUser.email || email;
                const retryWaitSec = retryEmail ? getOtpDispatchRemainingSec(`resend:${retryEmail}`) : 0;
                const shouldDispatchOtp = Boolean(retryEmail) && retryWaitSec === 0;
                const reused = shouldDispatchOtp
                    ? resolveReusableOtp(existingUser.otp_code, existingUser.otp_expires_at)
                    : null;
                const otp = reused?.otp;
                const otpExpiresAt = reused?.otpExpiresAt;
                if (retryEmail && shouldDispatchOtp) {
                    markOtpDispatched(`resend:${retryEmail}`);
                    if (reused?.rotated) {
                        clearOtpFailures(`verify:${retryEmail}`);
                    }
                }

                const updatedUser = await prisma.users.update({
                    where: { id: existingUser.id },
                    data: {
                        email: retryEmail,
                        phone: existingUser.phone || phone,
                        password_hash: passwordHash,
                        full_name: full_name || existingUser.full_name,
                        age: resolvedAge,
                        gender: resolvedGender,
                        location_name: location_name || existingUser.location_name || undefined,
                        is_verified: false,
                        is_deactivated: false,
                        deactivated_until: null,
                        ...(otp ? { otp_code: otp, otp_expires_at: otpExpiresAt } : {}),
                        ...(retryReferredById ? { referred_by: retryReferredById } : {})
                    },
                    select: { id: true, email: true, full_name: true, gender: true, age: true, is_premium: true, coins: true }
                });

                // Ensure profile row exists and has gender/age/country synced WITHOUT falsely skipping full onboarding
                try {
                    const signupCountry = (location_name && String(location_name).trim() && String(location_name).trim().toLowerCase() !== 'worldwide')
                        ? String(location_name).trim()
                        : undefined;
                    await prisma.profiles.upsert({
                        where: { user_id: existingUser.id },
                        create: {
                            user_id: existingUser.id,
                            metadata: {
                                ...(resolvedGender ? { gender: resolvedGender } : {}),
                                ...(resolvedAge ? { age: resolvedAge } : {}),
                                ...(signupCountry ? { location: { country: signupCountry } } : {}),
                                intent: cleanIntent,
                                last_seen_at: new Date().toISOString(),
                                last_active_at: new Date().toISOString(),
                                onboarding_completed: false
                            },
                            photos: [],
                            stories: [],
                            reels: []
                        },
                        update: {
                            metadata: {
                                ...prevMeta,
                                ...(resolvedGender ? { gender: resolvedGender } : {}),
                                ...(resolvedAge ? { age: resolvedAge } : {}),
                                ...(signupCountry && !prevMeta.location?.country ? { location: { ...(prevMeta.location || {}), country: signupCountry } } : {}),
                                intent: prevMeta.intent || cleanIntent,
                                last_seen_at: new Date().toISOString(),
                                last_active_at: new Date().toISOString(),
                                onboarding_completed: Boolean(prevMeta.onboarding_completed === true)
                            }
                        }
                    });
                } catch (profErr) {
                    console.warn("Self-healing profile upsert warning:", profErr);
                }

                if (retryEmail && otp) {
                    const emailResult = await EmailService.sendVerificationOtpEmail(
                        retryEmail,
                        updatedUser.full_name || full_name || 'there',
                        otp,
                        true
                    );
                    if (!emailResult.sent) {
                        clearOtpDispatchCooldown(`resend:${retryEmail}`);
                        return res.status(502).json({
                            error: "We couldn't send a verification email to that address. Please double-check your email and try again."
                        });
                    }
                }

                return res.json({
                    success: true,
                    requiresVerification: true,
                    otpDispatched: shouldDispatchOtp,
                    retryAfter: shouldDispatchOtp ? 60 : retryWaitSec,
                    userId: updatedUser.id,
                    user: {
                        id: updatedUser.id,
                        name: updatedUser.full_name,
                        gender: updatedUser.gender,
                        age: updatedUser.age,
                        is_premium: false,
                        coins: updatedUser.coins || 0,
                        is_verified: false
                    },
                    email: retryEmail,
                    message: shouldDispatchOtp
                        ? "Verification code sent to your email. Please enter it to activate your account."
                        : "Please enter the verification code sent to your email to activate your account."
                });
            }

            return res.status(400).json({ error: "User already exists. Please Sign In instead." });
        }

        // Require explicit gender for all new registrations so accounts never enter with null/guessed gender
        if (!cleanGender) {
            return res.status(400).json({ error: "Please select your gender (Female or Male)." });
        }

        // 3. Hash Password & Generate Email Verification OTP
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password, salt);
        const otp = generateSecureOtp();
        const otpExpiresAt = new Date(Date.now() + EMAIL_VERIFICATION_OTP_EXPIRY_MS); // 30 mins

        // 4. Transaction: Insert Unverified User + Profile (VIP perks granted only after OTP verification)
        const newUser = await prisma.$transaction(async (tx: any) => {
            // Referral Logic (supports bare code and LP- prefixed profile ID)
            const referredByUserId = await resolveReferrerId(tx, req.body.referralCode);
            if (referredByUserId) {
                console.log(`🤝 Referred by: ${referredByUserId}`);
            }

            // Generate Self Referral Code (collision-safe)
            const myReferralCode = await generateUniqueReferralCode(tx, full_name);

            const user = await tx.users.create({
                data: {
                    email,
                    phone,
                    password_hash: passwordHash,
                    full_name,
                    age: validAge || null,
                    gender: cleanGender || null,
                    location_name,
                    otp_code: otp,
                    otp_expires_at: otpExpiresAt,
                    is_verified: false,
                    referral_code: myReferralCode,
                    referred_by: referredByUserId,
                    free_direct_messages: 3,
                    coins: 0,
                    is_premium: false
                },
                select: { id: true, email: true, full_name: true, gender: true, age: true, is_premium: true, coins: true }
            });

            // Initialize profile row immediately so joins, recommendations, and campaigns never omit this user
            const signupCountry = (location_name && String(location_name).trim() && String(location_name).trim().toLowerCase() !== 'worldwide')
                ? String(location_name).trim()
                : undefined;
            const cleanUtmSource = sanitizeUtmField(req.body?.utm_source);
            const cleanUtmMedium = sanitizeUtmField(req.body?.utm_medium);
            const cleanTrafficSource = parseTrafficSource(req.body?.referrer, req.body?.utm_source, req.body?.utm_medium);
            await tx.profiles.create({
                data: {
                    user_id: user.id,
                    metadata: {
                        ...(cleanGender ? { gender: cleanGender } : {}),
                        ...(validAge ? { age: validAge } : {}),
                        ...(signupCountry ? { location: { country: signupCountry } } : {}),
                        ...(cleanUtmSource ? { utm_source: cleanUtmSource } : {}),
                        ...(cleanUtmMedium ? { utm_medium: cleanUtmMedium } : {}),
                        ...(cleanTrafficSource ? { traffic_source: cleanTrafficSource } : {}),
                        intent: cleanIntent,
                        last_seen_at: new Date().toISOString(),
                        last_active_at: new Date().toISOString(),
                        onboarding_completed: false
                    },
                    photos: [],
                    stories: [],
                    reels: []
                }
            });

            if (referredByUserId) {
                console.log(`🤝 Referral logged for User ${user.id} -> Referrer ${referredByUserId} (Pending Verification & Onboarding)`);
            }

            return user;
        });

        // 5. Send Email Verification OTP before issuing any JWT token or activating perks
        if (targetEmail) {
            markOtpDispatched(`resend:${targetEmail}`);
            clearOtpFailures(`verify:${targetEmail}`);
            const emailResult = await EmailService.sendVerificationOtpEmail(
                targetEmail,
                full_name || 'there',
                otp,
                false
            );
            if (!emailResult.sent) {
                clearOtpDispatchCooldown(`resend:${targetEmail}`);
                return res.status(502).json({
                    error: "We couldn't send a verification email to that address. Please double-check your email and try again."
                });
            }
        }

        // 6. Do NOT issue JWT/cookie until the user verifies their email via POST /auth/verify-otp
        res.json({
            success: true,
            requiresVerification: true,
            otpDispatched: Boolean(targetEmail),
            retryAfter: targetEmail ? 60 : 0,
            userId: newUser.id,
            user: {
                id: newUser.id,
                name: newUser.full_name,
                gender: newUser.gender,
                age: newUser.age,
                is_premium: false,
                coins: 0,
                is_verified: false
            },
            isNewUser: true,
            requiresOnboarding: true,
            email: targetEmail,
            message: "Verification code sent to your email. Please enter it to activate your account."
        });

    } catch (error: any) {
        if (error?.code === 'P2002') {
            return res.status(400).json({ error: "User already exists. Please Sign In instead." });
        }
        console.error("Registration Error:", error);
        res.status(500).json({ error: 'Registration failed', details: error.message });
    }
});


// 2. Verify OTP
router.post('/verify-otp', async (req, res) => {
    try {
        const { email, otp } = req.body;
        const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
        if (!normalizedEmail) {
            return res.status(400).json({ error: "Email is required" });
        }

        // Find user + profile metadata in a single query
        const user = await prisma.users.findFirst({
            where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
            select: {
                id: true,
                email: true,
                otp_code: true,
                otp_expires_at: true,
                is_verified: true,
                is_banned: true,
                is_premium: true,
                is_admin: true,
                coins: true,
                location_name: true,
                avatar_url: true,
                full_name: true,
                gender: true,
                age: true,
                profiles: { select: { metadata: true } }
            }
        });

        if (!user) return res.status(404).json({ error: "User not found" });
        if (user.is_banned) return res.status(403).json({ error: "Your account is banned." });

        const otpLockKey = `verify:${normalizedEmail}`;
        const lockRemaining = await getOtpLockRemainingSec(otpLockKey);
        if (lockRemaining > 0) {
            return res.status(429).json({ error: `Too many invalid OTP attempts. Please try again in ${lockRemaining}s.`, retryAfter: lockRemaining });
        }

        // Validate OTP strictly (never bypass based on is_verified alone)
        const submittedOtp = typeof otp === 'string' || typeof otp === 'number' ? String(otp).replace(/\D/g, '').trim() : '';
        if (!submittedOtp || !user.otp_code || String(user.otp_code).trim() !== submittedOtp) {
            const { lockedFor, remainingAttempts } = await recordOtpFailure(otpLockKey);
            if (lockedFor > 0) {
                return res.status(429).json({ error: `Too many invalid OTP attempts. Please try again in ${lockedFor}s.`, retryAfter: lockedFor });
            }
            return res.status(400).json({
                error: remainingAttempts > 0
                    ? `Invalid code. ${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} remaining.`
                    : "Invalid OTP",
                remainingAttempts
            });
        }
        if (user.otp_expires_at && new Date().getTime() > new Date(user.otp_expires_at).getTime()) {
            return res.status(400).json({ error: "OTP expired. Please tap Resend for a new code." });
        }
        clearOtpFailures(otpLockKey);

        // Update User & grant Female VIP perks ONLY after email ownership is proven via OTP
        const wasAlreadyVerified = Boolean(user.is_verified);
        const isFemale = isFemaleUser(user);
        const grantFemaleVip = !wasAlreadyVerified && isFemale;
        const resolvedCoins = grantFemaleVip ? Math.max(user.coins || 0, 100) : (user.coins || 0);

        await prisma.users.update({
            where: { id: user.id },
            data: {
                is_verified: true,
                otp_code: null,
                otp_expires_at: null,
                is_deactivated: false,
                deactivated_until: null,
                ...(grantFemaleVip ? { is_premium: true, free_direct_messages: 999999, coins: resolvedCoins } : {})
            }
        });
        invalidateAuthCache(user.id);

        // Reuse profile metadata fetched with user (fallback only if missing on mock)
        const verifyPlatform = detectRequestPlatform(req, req.body?.platform);
        let verifyMeta: any = (user as any)?.profiles?.metadata || {};
        if (!(user as any)?.profiles && typeof (prisma as any)?.profiles?.findUnique === 'function') {
            try {
                const prof = await prisma.profiles.findUnique({ where: { user_id: user.id }, select: { metadata: true } });
                verifyMeta = (prof?.metadata as any) || {};
            } catch {}
        }

        if (!wasAlreadyVerified) {
            EmailService.sendWelcomeEmail(user.email || normalizedEmail, user.full_name || 'User').catch(console.error);
            trackGrowthEvent('registration_completed', {
                userId: user.id,
                gender: user.gender || verifyMeta.gender || null,
                country: user.location_name || verifyMeta.location?.country || null,
                trafficSource: verifyMeta.traffic_source || parseTrafficSource(undefined, verifyMeta.utm_source, verifyMeta.utm_medium),
                metadata: { method: 'email_otp', platform: verifyPlatform }
            }).catch(() => {});
            recordDailyUserActive(user.id, verifyPlatform, 'register', user.gender || verifyMeta.gender || null).catch(() => {});
            if (verifyPlatform === 'android' && (user.email || normalizedEmail)) {
                autoEnrollAndroidTester({ email: user.email || normalizedEmail, name: user.full_name }).catch(() => {});
            }
        }
        try { require('./profile').clearFeaturedCache(); } catch (_) {}

        const hasAge = Boolean(user.age || verifyMeta.age || verifyMeta.dob);
        const hasGender = Boolean(user.gender || verifyMeta.gender);
        const isCompleted = Boolean(
            verifyMeta.onboarding_completed === true ||
            (verifyMeta.onboarding_completed !== false && (verifyMeta.bio || verifyMeta.aboutMe) && hasAge && hasGender)
        );

        // Return Token
        const token = generateToken(user.id);
        setTokenCookie(res, token);
        res.json({
            success: true,
            token,
            userId: user.id,
            requiresOnboarding: !isCompleted,
            user: {
                id: user.id,
                name: user.full_name,
                full_name: user.full_name,
                gender: user.gender,
                age: user.age,
                is_premium: isFemale ? true : Boolean(user.is_premium),
                coins: resolvedCoins,
                is_admin: Boolean(user.is_admin),
                is_verified: true,
                avatar_url: user.avatar_url || null
            }
        });

    } catch (e) {
        console.error("Verify Error", e);
        res.status(500).json({ error: "Verification validation failed" });
    }
});

// 3. Login (Updated to check verification)
router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        // Enhanced validation
        if (!email || !password) {
            return res.status(400).json({ error: "Email and password are required" });
        }

        const emailNormalized = email.trim().toLowerCase();

        // Log login attempt (without password)
        console.log(`🔐 Login attempt for: ${emailNormalized}`);

        const user = await prisma.users.findFirst({
            where: {
                OR: [
                    { email: { equals: emailNormalized, mode: 'insensitive' as const } },
                    { phone: emailNormalized }
                ]
            },
            include: {
                profiles: { select: { metadata: true } }
            }
        });

        if (!user) {
            console.log(`❌ Login failed: User not found - ${email}`);
            return res.status(404).json({ error: "User not found" });
        }

        console.log(`👤 User found: ${user.full_name} (Admin: ${user.is_admin})`);

        const validPassword = await bcrypt.compare(password, user.password_hash);
        if (!validPassword) {
            console.log(`❌ Login failed: Invalid password for ${email}`);
            return res.status(400).json({ error: "Invalid email or password" });
        }

        if (user.is_banned) {
            console.log(`❌ Login failed: Banned user attempted login - ${email}`);
            return res.status(403).json({ error: "Your account is banned." });
        }

        if (user.is_deactivated) {
            const loginMeta = (user.profiles?.metadata as any) || {};
            if (loginMeta.safety_quarantined) {
                return res.status(403).json({ error: "Your account has been suspended for safety review. Contact safety@lifepartnerai.in." });
            }
            console.log(`🔄 Reactivating deactivated user: ${user.email}`);
            await prisma.users.update({
                where: { id: user.id },
                data: { is_deactivated: false, deactivated_until: null }
            });
            user.is_deactivated = false;
            user.deactivated_until = null;
        }

        // Require email OTP verification before allowing password login
        if (!user.is_verified) {
            const verifyEmailTarget = (user.email || emailNormalized).trim().toLowerCase();
            const isSuppressedEmail = await EmailTracker.getInstance().isSuppressed(verifyEmailTarget);
            if (isSuppressedEmail) {
                return res.status(403).json({
                    error: "This email address bounced and cannot be verified. Please register with a valid, active email address."
                });
            }

            const waitSec = getOtpDispatchRemainingSec(`resend:${verifyEmailTarget}`);
            let otpDispatched = false;
            if (waitSec === 0) {
                const { otp, otpExpiresAt, rotated } = resolveReusableOtp(user.otp_code, user.otp_expires_at);
                if (rotated) {
                    clearOtpFailures(`verify:${verifyEmailTarget}`);
                }
                markOtpDispatched(`resend:${verifyEmailTarget}`);
                await prisma.users.update({
                    where: { id: user.id },
                    data: { otp_code: otp, otp_expires_at: otpExpiresAt }
                });
                const sendRes = await EmailService.sendVerificationOtpEmail(
                    verifyEmailTarget,
                    user.full_name || 'there',
                    otp,
                    true
                );
                if (sendRes.sent) {
                    otpDispatched = true;
                } else {
                    clearOtpDispatchCooldown(`resend:${verifyEmailTarget}`);
                }
            }

            console.log(`🔒 Blocked unverified login & requested OTP for: ${verifyEmailTarget} (dispatched: ${otpDispatched})`);
            return res.status(403).json({
                error: "Please verify your email via OTP before signing in.",
                requiresVerification: true,
                otpDispatched,
                retryAfter: otpDispatched ? 60 : waitSec,
                email: verifyEmailTarget
            });
        }

        console.log(`✅ Login successful: ${email} (Admin: ${user.is_admin})`);
        const token = generateToken(user.id);
        setTokenCookie(res, token);

        // Track last_seen_at in profile metadata for re-engagement campaign accuracy
        const meta = (user.profiles?.metadata as any) || {};
        if (typeof prisma.profiles?.update === 'function') {
            prisma.profiles.update({
                where: { user_id: user.id },
                data: { metadata: { ...meta, last_seen_at: new Date().toISOString() } }
            }).catch(e => console.error('last_seen_at update failed (non-blocking):', e));
        }
        const resolvedGender = user.gender || meta.gender || null;
        const loginPlatform = detectRequestPlatform(req, req.body?.platform);
        recordDailyUserActive(user.id, loginPlatform, 'password_login', resolvedGender).catch(() => {});
        if (loginPlatform === 'android' && user.email) {
            autoEnrollAndroidTester({ email: user.email, name: user.full_name }).catch(() => {});
        }
        const resolvedAge = user.age || meta.age || null;
        const hasAge = Boolean(resolvedAge || meta.dob);
        const hasGender = Boolean(resolvedGender);
        const isCompleted = Boolean(
            meta.onboarding_completed === true || 
            (meta.onboarding_completed !== false && (meta.bio || meta.aboutMe) && hasAge && hasGender)
        );
        const requiresOnboarding = !isCompleted;

        // Ensure Female Queen VIP perks are always active
        const isLoginFemale = normalizeGender(resolvedGender) === 'Female';
        if (isLoginFemale && (!user.is_premium || (user.free_direct_messages ?? 0) < 999999)) {
            prisma.users.update({
                where: { id: user.id },
                data: { is_premium: true, free_direct_messages: 999999, coins: Math.max(user.coins || 0, 100) }
            }).catch(() => {});
        }
        
        res.json({ 
            token, 
            userId: user.id, 
            user: {
                id: user.id,
                name: user.full_name,
                gender: resolvedGender,
                age: resolvedAge,
                is_admin: user.is_admin,
                is_premium: isLoginFemale ? true : user.is_premium
            },
            requiresOnboarding 
        });

    } catch (error: any) {
        console.error("Login Error:", error);
        // SECURITY: Never expose stack traces to clients — they reveal internal paths and logic
        res.status(500).json({ error: "Login failed. Please try again." });
    }
});

const OTP_DISPATCH_COOLDOWN_MS = 60 * 1000;
const otpDispatchCooldownMap = new Map<string, number>();

function getOtpDispatchRemainingSec(key: string): number {
    const now = Date.now();
    const last = otpDispatchCooldownMap.get(key);
    if (!last || now - last >= OTP_DISPATCH_COOLDOWN_MS) return 0;
    return Math.ceil((OTP_DISPATCH_COOLDOWN_MS - (now - last)) / 1000);
}

function markOtpDispatched(key: string): void {
    const now = Date.now();
    if (otpDispatchCooldownMap.size > 5000) {
        for (const [k, ts] of otpDispatchCooldownMap.entries()) {
            if (now - ts >= OTP_DISPATCH_COOLDOWN_MS) otpDispatchCooldownMap.delete(k);
        }
    }
    otpDispatchCooldownMap.set(key, now);
}

function clearOtpDispatchCooldown(key: string): void {
    otpDispatchCooldownMap.delete(key);
}

function checkOtpDispatchCooldown(key: string): number {
    const remaining = getOtpDispatchRemainingSec(key);
    if (remaining > 0) return remaining;
    markOtpDispatched(key);
    return 0;
}

// 4. Resend OTP Route
router.post('/resend-otp', async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) return res.status(400).json({ error: "Email required" });
        const emailNormalized = email.trim().toLowerCase();

        const isSuppressedEmail = await EmailTracker.getInstance().isSuppressed(emailNormalized);
        if (isSuppressedEmail) {
            return res.status(400).json({
                error: "This email address previously bounced and cannot receive emails. Please register with a different email address."
            });
        }

        // 1. Check User existence & status BEFORE consuming cooldown
        const user = await prisma.users.findFirst({
            where: { email: { equals: emailNormalized, mode: 'insensitive' as const } },
            select: { id: true, full_name: true, is_verified: true, otp_code: true, otp_expires_at: true }
        });

        if (!user) return res.status(404).json({ error: "User not found" });
        if (user.is_verified) return res.json({ success: true, alreadyVerified: true, message: "User already verified" });

        const retryAfter = getOtpDispatchRemainingSec(`resend:${emailNormalized}`);
        if (retryAfter > 0) {
            return res.status(429).json({ error: `Please wait ${retryAfter}s before requesting another OTP.`, retryAfter });
        }

        // 2. Reuse still-valid OTP (>=5 min remaining) so delayed emails never break verification
        const { otp, otpExpiresAt, rotated } = resolveReusableOtp(user.otp_code, user.otp_expires_at);
        if (rotated) {
            clearOtpFailures(`verify:${emailNormalized}`);
        }
        markOtpDispatched(`resend:${emailNormalized}`);

        // 3. Update DB
        await prisma.users.update({
            where: { id: user.id },
            data: { otp_code: otp, otp_expires_at: otpExpiresAt }
        });

        // 4. Send Email (never log plaintext OTPs in production)
        if (process.env.NODE_ENV !== 'production') {
            console.log(`🔐 RESENT OTP dispatched for ${emailNormalized} (rotated: ${rotated})`);
        }

        const emailResult = await EmailService.sendVerificationOtpEmail(
            emailNormalized,
            user.full_name || 'there',
            otp,
            true
        );
        if (!emailResult.sent) {
            clearOtpDispatchCooldown(`resend:${emailNormalized}`);
            return res.status(502).json({
                error: "We couldn't send a verification email to that address. Please check the email and try again."
            });
        }

        res.json({
            success: true,
            retryAfter: 60,
            message: rotated ? "A new verification code has been sent." : "Your verification code has been resent."
        });

    } catch (e) {
        console.error("Resend OTP Error", e);
        res.status(500).json({ error: "Failed to resend OTP" });
    }
});

// 5. Forgot Password - Send OTP
router.post('/forgot-password', async (req, res) => {
    try {
        const { email } = req.body;
        if (!email) return res.status(400).json({ error: "Email required" });

        const emailNormalized = email.trim().toLowerCase();

        const retryAfter = checkOtpDispatchCooldown(`forgot:${emailNormalized}`);
        if (retryAfter > 0) {
            return res.status(429).json({ error: `Please wait ${retryAfter}s before requesting another reset code.` });
        }

        // 1. Check User exists (case-insensitive)
        const user = await prisma.users.findFirst({
            where: { email: { equals: emailNormalized, mode: 'insensitive' as const } },
            select: { id: true, full_name: true }
        });

        if (!user) {
            // Security: Don't reveal user existence, but log internally
            console.warn(`⚠️ Forgot Password: User not found for email '${email}'`);
            return res.json({ success: true, message: "If account exists, OTP sent." });
        }

        // 2. Generate OTP
        const otp = generateSecureOtp();
        const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 mins
        clearOtpFailures(`reset:${emailNormalized}`);

        // 3. Save OTP (Re-using otp_code fields)
        await prisma.users.update({
            where: { id: user.id },
            data: { otp_code: otp, otp_expires_at: otpExpiresAt }
        });

        // 4. Send Email (never log plaintext OTPs in production)
        if (process.env.NODE_ENV !== 'production') {
            console.log(`🔐 RESET OTP dispatched for ${email}`);
        }

        try {
            const apiKey = process.env.RESEND_API_KEY;

            if (apiKey && !apiKey.toLowerCase().includes('mock')) {
                // Non-blocking: Send in background
                resend.emails.send({
                    from: process.env.EMAIL_FROM || 'LifePartner AI Safety <security@lifepartnerai.in>',
                    to: email,
                    subject: 'Reset your LifePartner AI Password',
                    text: `Hello,\n\nWe received a request to reset your password. Use the code below to proceed.\n\n${otp}\n\nThis code expires in 10 minutes.\n\nIf you didn't request a password reset, please ignore this email.`,
                    html: `
                        <div style="font-family: 'Helvetica Neue', Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #fff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
                            <div style="background: linear-gradient(135deg, #E11D48 0%, #4F46E5 100%); padding: 30px; text-align: center;">
                                <h1 style="color: white; margin: 0; font-size: 24px; font-weight: bold;">LifePartner AI</h1>
                                <p style="color: rgba(255,255,255,0.9); margin-top: 5px; font-size: 14px;">Security Alert</p>
                            </div>
                            <div style="padding: 40px 30px; text-align: center;">
                                <h2 style="color: #1e293b; margin-bottom: 20px; font-size: 20px;">Reset Your Password</h2>
                                <p style="color: #64748b; margin-bottom: 30px; line-height: 1.6;">
                                    We received a request to reset your password. Use the code below to proceed.
                                </p>
                                <div style="background-color: #f1f5f9; padding: 20px; border-radius: 8px; font-size: 32px; font-weight: bold; color: #E11D48; letter-spacing: 5px; margin-bottom: 30px; display: inline-block;">
                                    ${otp}
                                </div>
                                <p style="color: #94a3b8; font-size: 12px; margin-top: 20px;">
                                    If you didn't request a password reset, please ignore this email or contact support if you're concerned.
                                </p>
                            </div>
                            <div style="background-color: #f8fafc; padding: 20px; text-align: center; border-top: 1px solid #e2e8f0;">
                                <p style="color: #94a3b8; font-size: 12px; margin: 0;">© ${new Date().getFullYear()} LifePartner AI. All rights reserved.</p>
                            </div>
                        </div>
                    `
                }).then(({ data, error }) => {
                    if (error) console.error("❌ Forgot PW Email Error (Background):", error);
                    else console.log(`✅ Reset OTP sent (Background): ${data?.id}`);
                }).catch(err => console.error("❌ Email Exception:", err));

            } else {
                console.warn(`⚠️ Reset Email skipped: missing/mock key.`);
            }
        } catch (emailErr) {
            console.error("Email Setup Exception:", emailErr);
        }

        res.json({ success: true, message: "OTP sent" });

    } catch (e: any) {
        console.error("Forgot PW Error", e);
        res.status(500).json({ error: `Request failed: ${e.message || e}` });
    }
});

// 6. Reset Password - Verify OTP & Change PW
router.post('/reset-password', async (req, res) => {
    try {
        const { email, otp, newPassword } = req.body;
        if (!email || !otp || !newPassword) return res.status(400).json({ error: "Missing fields" });
        if (typeof newPassword !== 'string' || newPassword.length < 6) {
            return res.status(400).json({ error: "Password must be at least 6 characters long" });
        }

        const emailNormalized = email.trim().toLowerCase();
        const resetLockKey = `reset:${emailNormalized}`;
        const resetLockSec = await getOtpLockRemainingSec(resetLockKey);
        if (resetLockSec > 0) {
            return res.status(429).json({ error: `Too many invalid reset OTP attempts. Please try again in ${resetLockSec}s.` });
        }

        // 1. Validate User & OTP (case-insensitive email)
        const user = await prisma.users.findFirst({
            where: { email: { equals: emailNormalized, mode: 'insensitive' as const } },
            select: { id: true, otp_code: true, otp_expires_at: true }
        });

        if (!user) return res.status(400).json({ error: "Invalid request" });

        if (!user.otp_code || String(user.otp_code).trim() !== String(otp).trim()) {
            const { lockedFor, remainingAttempts } = await recordOtpFailure(resetLockKey);
            if (lockedFor > 0) {
                return res.status(429).json({ error: `Too many invalid reset OTP attempts. Please try again in ${lockedFor}s.`, retryAfter: lockedFor });
            }
            return res.status(400).json({
                error: remainingAttempts > 0
                    ? `Invalid OTP. ${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} remaining.`
                    : "Invalid OTP",
                remainingAttempts
            });
        }
        if (user.otp_expires_at && new Date().getTime() > user.otp_expires_at.getTime()) return res.status(400).json({ error: "OTP Expired" });
        clearOtpFailures(resetLockKey);

        // 2. Hash New Password
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(newPassword, salt);

        // 3. Update DB
        // Security Fix: Entering a valid reset password OTP implicitly verifies their email ownership
        await prisma.users.update({
            where: { id: user.id },
            data: {
                password_hash: passwordHash,
                otp_code: null,
                otp_expires_at: null,
                is_verified: true
            }
        });

        // Zero-migration JWT revocation: stamp password_changed_at (unix seconds) so any
        // previously issued JWTs are immediately rejected across all Cloud Run replicas.
        try {
            const changedAtSec = Math.floor(Date.now() / 1000);
            const prof = await prisma.profiles.findUnique({
                where: { user_id: user.id },
                select: { metadata: true }
            });
            const nextMeta = { ...((prof?.metadata as any) || {}), password_changed_at: changedAtSec };
            if (prof) {
                await prisma.profiles.update({
                    where: { user_id: user.id },
                    data: { metadata: nextMeta }
                });
            }
            invalidateAuthCache(user.id);
        } catch (_) {}

        res.json({ success: true, message: "Password updated successfully" });

    } catch (e) {
        console.error("Reset PW Error", e);
        res.status(500).json({ error: "Reset failed" });
    }
});

router.post('/send-otp', async (req, res) => {
    // Keeping old route for compatibility if needed, but it's mostly replaced by register flow
    res.json({ success: true, message: "Use /register for new accounts" });
});

// GET /token - Renews both JWT token and HttpOnly cookie for persistent sessions across Web & Mobile
router.get('/token', authenticateToken, (req: any, res) => {
    const token = generateToken(req.user.userId);
    setTokenCookie(res, token);
    res.json({ token, userId: req.user.userId });
});

// 7. Google Auth Code Exchange
router.post('/google', async (req, res) => {
    try {
        const {
            code,
            gender: pendingGender,
            age: pendingAge,
            intent: pendingIntent,
            country: pendingCountry,
            referralCode: rawRefCode,
            referrer: rawReferrer,
            utm_source: rawUtmSource,
            utm_medium: rawUtmMedium
        } = req.body;
        if (typeof code !== 'string' || !code.trim()) {
            return res.status(400).json({ error: 'Authorization code is required.' });
        }
        const parsedGoogleAge = pendingAge ? parseInt(String(pendingAge), 10) : undefined;
        const validGoogleAge = (parsedGoogleAge && !isNaN(parsedGoogleAge) && parsedGoogleAge >= 18 && parsedGoogleAge <= 99) ? parsedGoogleAge : undefined;
        const cleanGoogleGender = normalizeGender(pendingGender);
        const cleanGoogleIntent = pendingIntent && String(pendingIntent).trim().toLowerCase() === 'dating' ? 'dating' : 'matrimony';
        const cleanGoogleCountry = (typeof pendingCountry === 'string' && pendingCountry.trim() && pendingCountry.trim() !== 'Worldwide')
            ? pendingCountry.trim()
            : undefined;
        const cleanRefCode = normalizeReferralCodeInput(rawRefCode);

        const cleanGoogleClientId = process.env.GOOGLE_CLIENT_ID?.trim() || DEFAULT_GOOGLE_CLIENT_ID;
        const cleanGoogleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
        const ALLOWED_REDIRECT_URIS = new Set([
            'https://www.lifepartnerai.in/auth/callback/google',
            'https://lifepartnerai.in/auth/callback/google',
            'https://lifepartner-ai.vercel.app/auth/callback/google',
            'http://localhost:3000/auth/callback/google',
            'http://localhost:3005/auth/callback/google',
            ...(process.env.GOOGLE_REDIRECT_URI?.trim() ? [process.env.GOOGLE_REDIRECT_URI.trim()] : []),
        ]);
        const defaultRedirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() || 'https://www.lifepartnerai.in/auth/callback/google';
        const candidateRedirectUri = typeof req.body.redirect_uri === 'string' ? req.body.redirect_uri.trim() : '';
        const resolvedRedirectUri = candidateRedirectUri && ALLOWED_REDIRECT_URIS.has(candidateRedirectUri)
            ? candidateRedirectUri
            : defaultRedirectUri;

        if (!cleanGoogleClientSecret) {
            console.error('[Google OAuth] GOOGLE_CLIENT_SECRET is missing in server environment.');
            return res.status(503).json({
                error: 'Google Sign-In is temporarily unavailable on the server. Please use Email Sign-Up or try again shortly.'
            });
        }

        // 1. Exchange Code for Tokens
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                code,
                client_id: cleanGoogleClientId,
                client_secret: cleanGoogleClientSecret,
                redirect_uri: resolvedRedirectUri,
                grant_type: 'authorization_code'
            })
        });

        const tokens = await tokenRes.json();
        if (tokens.error) {
            console.error('[Google OAuth Token Exchange Error]', {
                error: tokens.error,
                error_description: tokens.error_description,
                clientIdPrefix: cleanGoogleClientId.slice(0, 18),
                redirectUri: resolvedRedirectUri
            });
            if (tokens.error === 'invalid_client' || String(tokens.error_description || '').toLowerCase().includes('oauth client was not found')) {
                return res.status(503).json({
                    error: 'Google Sign-In is temporarily misconfigured on the server. Please use Email Sign-Up right above or try again shortly.'
                });
            }
            throw new Error(tokens.error_description || tokens.error);
        }

        // 2. Get User Profile
        const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
            headers: { Authorization: `Bearer ${tokens.access_token}` }
        });
        const profile = await profileRes.json();
        if (profile.verified_email === false) {
            return res.status(400).json({ error: 'Please verify your Google account email before signing in.' });
        }

        // 3. Upsert User
        const email = profile.email ? String(profile.email).trim().toLowerCase() : undefined;
        const googleId = profile.id;
        const name = profile.name || (email ? email.split('@')[0] : 'Member');
        const picture = profile.picture;

        // Check if user exists by google_id OR email (case-insensitive)
        let user = await prisma.users.findFirst({
            where: {
                OR: [
                    ...(googleId ? [{ google_id: googleId }] : []),
                    ...(email ? [{ email: { equals: email, mode: 'insensitive' as const } }] : [])
                ]
            }
        });

        const isNewUser = !user;

        if (user) {
            if (user.is_banned) {
                console.log(`❌ Google Login failed: Banned user - ${email}`);
                return res.status(403).json({ error: "Your account is banned." });
            }

            if (user.is_deactivated) {
                const existingProfCheck = await prisma.profiles.findUnique({ where: { user_id: user.id }, select: { metadata: true } });
                if ((existingProfCheck?.metadata as any)?.safety_quarantined) {
                    return res.status(403).json({ error: "Your account has been suspended for safety review. Contact safety@lifepartnerai.in." });
                }
                console.log(`🔄 Google Login: Reactactivating deactivated user - ${email}`);
                await prisma.users.update({
                    where: { id: user.id },
                    data: { is_deactivated: false, deactivated_until: null }
                });
                user.is_deactivated = false;
                user.deactivated_until = null;
            }

            // NEVER overwrite an existing user gender, and never guess gender from name.
            // Missing gender remains unset until explicitly selected during onboarding.
            const existingGender = user.gender;
            const finalGender = existingGender || cleanGoogleGender || undefined;
            const isFemale = normalizeGender(finalGender) === 'Female';

            let existingProf: any = null;
            let prevMeta: any = {};
            try {
                existingProf = await prisma.profiles.findUnique({ where: { user_id: user.id } });
                prevMeta = (existingProf?.metadata as any) || {};
            } catch {}

            const existingGoogleRefId = (!user.referred_by && prevMeta?.onboarding_completed !== true && cleanRefCode)
                ? await resolveReferrerId(prisma, cleanRefCode, user.id)
                : null;

            // Update existing
            user = await prisma.users.update({
                where: { id: user.id },
                data: {
                    google_id: googleId,
                    is_verified: true,
                    ...(finalGender ? { gender: finalGender } : {}),
                    ...(!user.age && validGoogleAge ? { age: validGoogleAge } : {}),
                    ...(!user.avatar_url && picture ? { avatar_url: picture } : {}),
                    ...(existingGoogleRefId ? { referred_by: existingGoogleRefId } : {}),
                    ...(isFemale ? { is_premium: true, free_direct_messages: 999999, coins: Math.max(user.coins || 0, 100) } : {})
                }
            });

            // Ensure profile row exists for existing user
            try {
                const effGender = finalGender || prevMeta.gender;
                const effAge = user.age || validGoogleAge || prevMeta.age;
                const existingPhotos = Array.isArray(existingProf?.photos) ? (existingProf.photos as any[]) : [];
                const photoToUse = user.avatar_url || picture;
                const newPhotos = existingPhotos.length === 0 && photoToUse ? [photoToUse] : existingPhotos;
                await prisma.profiles.upsert({
                    where: { user_id: user.id },
                    create: {
                        user_id: user.id,
                        raw_prompt: '',
                        photos: photoToUse ? [photoToUse] : [],
                        metadata: {
                            ...(effGender ? { gender: effGender } : {}),
                            ...(effAge ? { age: effAge } : {}),
                            last_seen_at: new Date().toISOString(),
                            onboarding_completed: false
                        }
                    },
                    update: {
                        ...(newPhotos.length > 0 ? { photos: newPhotos } : {}),
                        metadata: {
                            ...prevMeta,
                            ...(effGender ? { gender: effGender } : {}),
                            ...(effAge ? { age: effAge } : {}),
                            ...(cleanGoogleCountry && !prevMeta.location?.country ? { location: { ...(prevMeta.location || {}), country: cleanGoogleCountry } } : {}),
                            intent: prevMeta.intent || cleanGoogleIntent,
                            last_seen_at: new Date().toISOString(),
                            onboarding_completed: Boolean(prevMeta.onboarding_completed === true)
                        }
                    }
                });
            } catch (profErr) {
                console.warn("Google login profile upsert warning:", profErr);
            }
        } else {
            // Create new — only persist gender explicitly selected in the UI.
            // If unset (e.g. Google login button on /login), leave null so onboarding requires explicit choice.
            const resolvedGender = cleanGoogleGender || null;
            const isFemale = resolvedGender === 'Female';

            user = await prisma.$transaction(async (tx: any) => {
                const referredByUserId = await resolveReferrerId(tx, cleanRefCode);
                if (referredByUserId) {
                    console.log(`🤝 [Google OAuth] Referred by: ${referredByUserId}`);
                }
                const myReferralCode = await generateUniqueReferralCode(tx, name);
                const newUser = await tx.users.create({
                    data: {
                        full_name: name,
                        email,
                        google_id: googleId,
                        is_verified: true,
                        password_hash: 'google_auth_placeholder',
                        avatar_url: picture,
                        referral_code: myReferralCode,
                        referred_by: referredByUserId,
                        gender: resolvedGender,
                        age: validGoogleAge || null,
                        ...(cleanGoogleCountry ? { location_name: cleanGoogleCountry } : {}),
                        free_direct_messages: isFemale ? 999999 : 3,
                        coins: isFemale ? 100 : 0,
                        is_premium: isFemale ? true : false
                    }
                });
                // Init Profile with onboarding_completed: false so user is prompted to upload photos and complete onboarding
                const cleanGoogleUtmSource = sanitizeUtmField(rawUtmSource);
                const cleanGoogleUtmMedium = sanitizeUtmField(rawUtmMedium);
                await tx.profiles.create({
                    data: {
                        user_id: newUser.id,
                        raw_prompt: '',
                        photos: picture ? [picture] : [],
                        metadata: {
                            ...(resolvedGender ? { gender: resolvedGender } : {}),
                            ...(validGoogleAge ? { age: validGoogleAge } : {}),
                            ...(cleanGoogleCountry ? { location: { country: cleanGoogleCountry } } : {}),
                            ...(cleanGoogleUtmSource ? { utm_source: cleanGoogleUtmSource } : {}),
                            ...(cleanGoogleUtmMedium ? { utm_medium: cleanGoogleUtmMedium } : {}),
                            intent: cleanGoogleIntent,
                            last_seen_at: new Date().toISOString(),
                            onboarding_completed: false
                        }
                    }
                });
                return newUser;
            });
        }

        // 4. Generate Token
        const token = generateToken(user!.id);

        // Check if onboarding is needed
        const userProfile = await prisma.profiles.findUnique({
            where: { user_id: user!.id },
            select: { metadata: true, photos: true }
        });
        const googleMeta = (userProfile?.metadata as any) || {};
        const googlePlatform = detectRequestPlatform(req, req.body?.platform);
        if (isNewUser) {
            try { require('./profile').clearFeaturedCache(); } catch (_) {}
            trackGrowthEvent('registration_completed', {
                userId: user!.id,
                gender: (user as any).gender || googleMeta.gender || null,
                country: cleanGoogleCountry || (user as any).location_name || null,
                trafficSource: parseTrafficSource(rawReferrer, rawUtmSource || (cleanRefCode ? 'referral' : undefined), rawUtmMedium),
                metadata: { method: 'google_oauth', platform: googlePlatform, referred: Boolean((user as any).referred_by) }
            }).catch(() => {});
        }
        recordDailyUserActive(user!.id, googlePlatform, 'google_oauth', (user as any).gender || googleMeta.gender || null).catch(() => {});
        if (googlePlatform === 'android' && user?.email) {
            autoEnrollAndroidTester({ email: user.email, name: user.full_name }).catch(() => {});
        }
        const googleHasAge = Boolean((user as any).age || googleMeta.age || googleMeta.dob);
        const googleHasGender = Boolean((user as any).gender || googleMeta.gender);
        const googleHasCity = Boolean((user as any).city || googleMeta.location?.city);
        const userPhotos = Array.isArray(userProfile?.photos) ? userProfile.photos : [];
        const hasRealPhotos = userPhotos.length > 0 && !userPhotos.every((p: any) => typeof p === 'string' && p.includes('googleusercontent.com'));

        const requiresOnboarding = Boolean(
            isNewUser ||
            googleMeta.onboarding_completed === false ||
            (!googleMeta.onboarding_completed && (!googleHasAge || !googleHasGender || !googleHasCity || !hasRealPhotos))
        );

        const googleResolvedGender = (user as any).gender || googleMeta.gender || null;
        const isGoogleFemale = normalizeGender(googleResolvedGender) === 'Female';

        setTokenCookie(res, token);
        res.json({
            success: true,
            token,
            userId: user!.id,
            user: {
                id: user!.id,
                name: user!.full_name,
                gender: googleResolvedGender,
                age: (user as any).age || googleMeta.age || null,
                avatar_url: (user as any).avatar_url || picture || null,
                is_premium: isGoogleFemale ? true : ((user as any).is_premium || false),
                coins: (user as any).coins || 0
            },
            isNewUser,
            requiresOnboarding
        });

    } catch (e: any) {
        console.error("Google Auth Error", e);
        res.status(500).json({ error: e.message || "Google Login Failed" });
    }
});

export default router;

import express from 'express';
import { prisma } from '../prisma';
import { authenticateToken, invalidateAuthCache } from '../middleware/auth';
import { adminAuth } from '../middleware/adminAuth';
import { EmailService } from '../services/email';
import { EmailTracker } from '../services/emailTracker';
import { invalidateUserMatchCache } from './matches';
import { clearFeaturedCache } from './profile';
import { deleteFromR2 } from '../services/r2Storage';
import { withCronLock } from '../utils/cronLock';
import { getApprovedVerificationUserIds, hasMetadataIdVerification, isUserIdVerified } from '../utils/idVerification';
import {
    getTestersWithDailyLoginStats,
    parseTesterEmails,
    upsertBetaTesters,
    updateBetaTesterStatus,
    deleteBetaTester,
    normalizeTesterStatus
} from '../services/betaTesters';

const router = express.Router();

// Protect all admin routes
router.use(authenticateToken);
router.use(adminAuth);

// GET /stats - Dashboard Overview & Analytics
router.get('/stats', async (req, res) => {
    try {
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        const [
            totalUsers,
            femaleUsers,
            explicitMaleUsers,
            premiumUsers,
            totalRevenue,
            totalRevenueUSD,
            premiumRevenue,
            coinRevenue,
            pendingReports,
            recentUsersRaw
        ] = await Promise.all([
            prisma.users.count(),
            prisma.users.count({
                where: {
                    OR: [
                        { gender: { equals: 'female', mode: 'insensitive' } },
                        { gender: { equals: 'Female' } }
                    ]
                }
            }),
            prisma.users.count({
                where: {
                    OR: [
                        { gender: { equals: 'male', mode: 'insensitive' } },
                        { gender: { equals: 'Male' } }
                    ]
                }
            }),
            prisma.users.count({ where: { is_premium: true } }),
            prisma.transactions.aggregate({
                _sum: { amount: true },
                where: {
                    status: 'SUCCESS',
                    currency: 'INR',
                    type: { in: ['SUBSCRIPTION', 'COINS', 'DEPOSIT', 'BOOST'] }
                }
            }),
            prisma.transactions.aggregate({
                _sum: { amount: true },
                where: {
                    status: 'SUCCESS',
                    currency: 'USD',
                    type: { in: ['SUBSCRIPTION', 'COINS', 'DEPOSIT', 'BOOST'] }
                }
            }),
            prisma.transactions.aggregate({
                _sum: { amount: true },
                where: { status: 'SUCCESS', currency: 'INR', type: 'SUBSCRIPTION' }
            }),
            prisma.transactions.aggregate({
                _sum: { amount: true },
                where: {
                    status: 'SUCCESS',
                    currency: 'INR',
                    OR: [{ type: 'COINS' }, { type: 'DEPOSIT' }]
                }
            }),
            prisma.reports.count({
                where: { status: { equals: 'pending', mode: 'insensitive' } }
            }),
            prisma.users.findMany({
                where: { created_at: { gte: thirtyDaysAgo } }, orderBy: { created_at: 'desc' }, take: 5000,
                select: { created_at: true, gender: true }
            })
        ]);

        const maleUsers = explicitMaleUsers;
        const unspecifiedUsers = Math.max(0, totalUsers - femaleUsers - maleUsers);
        const femalePercentage = totalUsers > 0 ? Math.round((femaleUsers / totalUsers) * 100) : 0;
        const recentUsers = recentUsersRaw || [];

        const chartDataMap: Record<string, { date: string, users: number, male: number, female: number }> = {};
        for (let i = 30; i >= 0; i--) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            const dateStr = d.toISOString().split('T')[0];
            chartDataMap[dateStr] = { date: dateStr, users: 0, male: 0, female: 0 };
        }

        recentUsers.forEach(u => {
            if (!u.created_at) return;
            const dateStr = new Date(u.created_at).toISOString().split('T')[0];
            if (chartDataMap[dateStr]) {
                chartDataMap[dateStr].users++;
                if (u.gender?.toLowerCase() === 'male') chartDataMap[dateStr].male++;
                if (u.gender?.toLowerCase() === 'female') chartDataMap[dateStr].female++;
            }
        });

        res.json({
            totalUsers,
            femaleUsers,
            maleUsers,
            unspecifiedUsers,
            femalePercentage,
            premiumUsers,
            totalRevenue: totalRevenue._sum.amount || 0,
            totalRevenueUSD: totalRevenueUSD._sum.amount || 0,
            premiumRevenue: premiumRevenue._sum.amount || 0,
            coinRevenue: coinRevenue._sum.amount || 0,
            pendingReports,
            chartData: Object.values(chartDataMap)
        });
    } catch (err) {
        console.error("Stats Error:", err);
        res.status(500).json({ error: 'Failed to fetch stats' });
    }
});

// GET /photos-pending - Fetch users whose current profile photo has not yet been approved
router.get('/photos-pending', async (req, res) => {
    try {
        const users = await prisma.users.findMany({
            where: { avatar_url: { not: null } },
            orderBy: { created_at: 'desc' },
            take: 80,
            select: {
                id: true,
                full_name: true,
                email: true,
                avatar_url: true,
                created_at: true,
                profiles: { select: { metadata: true } }
            }
        });
        const pending = users
            .filter((u: any) => {
                const meta = (u.profiles?.metadata as any) || {};
                return meta.photo_moderation_status !== 'approved';
            })
            .slice(0, 40)
            .map(({ profiles, ...rest }: any) => rest);
        res.json(pending);
    } catch (err) {
        console.error("Photos Error:", err);
        res.status(500).json({ error: 'Failed to fetch photos' });
    }
});

// POST /moderate-photo - Approve or Reject a photo
router.post('/moderate-photo', async (req: any, res) => {
    try {
        const { userId, action } = req.body || {};
        if (!userId || typeof userId !== 'string' || (action !== 'approve' && action !== 'reject')) {
            return res.status(400).json({ error: "userId (string) and action ('approve' | 'reject') are required" });
        }

        const adminId = req.user?.userId || 'unknown';
        const user = await prisma.users.findUnique({ where: { id: userId }, include: { profiles: true } });
        if (!user) return res.status(404).json({ error: 'User not found' });

        let metadata: any = user.profiles?.metadata || {};
        if (typeof metadata === 'string') {
            try { metadata = JSON.parse(metadata); } catch { metadata = {}; }
        }

        if (action === 'approve') {
            metadata.photo_moderation_status = 'approved';
            metadata.photo_moderated_at = new Date().toISOString();
            metadata.photo_moderated_by = adminId;
            if (user.profiles) {
                await prisma.profiles.update({ where: { user_id: userId }, data: { metadata } });
            }
            console.log(`[ADMIN_AUDIT] admin=${adminId} action=moderate_photo_approve target=${userId}`);
            return res.json({ success: true, action: 'approve' });
        }

        // Reject: purge R2 objects so flagged media cannot stay publicly accessible
        const urlsToPurge: string[] = [];
        if (typeof user.avatar_url === 'string') urlsToPurge.push(user.avatar_url);
        if (Array.isArray(user.profiles?.photos)) {
            for (const p of user.profiles.photos as any[]) {
                if (typeof p === 'string') urlsToPurge.push(p);
                else if (p?.url && typeof p.url === 'string') urlsToPurge.push(p.url);
            }
        }
        for (const u of urlsToPurge) {
            const match = u.match(/(?:profiles|avatars|stories)\/[^\?#\s]+/);
            if (match && (u.includes('r2.dev') || u.includes('r2.cloudflarestorage.com') || u.includes('/photo/r2/'))) {
                deleteFromR2(match[0]).catch(() => {});
            }
        }

        metadata.photos = [];
        metadata.photo_moderation_status = 'rejected';
        metadata.photo_moderated_at = new Date().toISOString();
        metadata.photo_moderated_by = adminId;

        await prisma.users.update({ where: { id: userId }, data: { avatar_url: null } });
        invalidateUserMatchCache(userId);
        clearFeaturedCache();
        if (user.profiles) {
            await prisma.profiles.update({ where: { user_id: userId }, data: { photos: [], metadata } });
        }
        console.log(`[ADMIN_AUDIT] admin=${adminId} action=moderate_photo_reject target=${userId} purgedUrls=${urlsToPurge.length}`);

        if (process.env.RESEND_API_KEY && user.email) {
            const { Resend } = require('resend');
            const resend = new Resend(process.env.RESEND_API_KEY);
            const firstName = EmailService.escapeHtml(user.full_name ? user.full_name.split(' ')[0] : 'there');
            await resend.emails.send({
                from: process.env.EMAIL_FROM || 'LifePartner AI <hello@lifepartnerai.in>',
                to: user.email,
                subject: 'Action Required: Profile Photo Update',
                html: `
                    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                        <h2 style="color: #E11D48;">Hi ${firstName},</h2>
                        <p>We're dedicated to keeping LifePartner AI a safe and authentic community.</p>
                        <p>Your recent profile photo was flagged by our moderation team because it does not clearly show your face, or it contains prohibited content (like scenery, text, or celebrities).</p>
                        <p><strong>To continue using the platform and getting matches, please upload a clear, authentic photo of yourself.</strong></p>
                        <a href="${process.env.FRONTEND_URL || 'https://www.lifepartnerai.in'}/dashboard" style="display:inline-block; padding:10px 20px; background:#E11D48; color:white; text-decoration:none; border-radius:5px; margin-top:20px;">Update My Photo</a>
                    </div>
                `
            }).catch((mailErr: any) => console.warn('[Moderate Photo Email Warn]:', mailErr?.message || mailErr));
        }

        res.json({ success: true, action: 'reject' });
    } catch (err) {
        console.error("Moderate Photo Error:", err);
        res.status(500).json({ error: 'Failed to moderate photo' });
    }
});

// GET /users - List Users with Pagination & Search
router.get('/users', async (req, res) => {
    try {
        const { search, page = 1, limit = 20 } = req.query;
        // Secure against DoS by capping limit to 100
        const safeLimit = Number.isFinite(Number(limit)) ? Math.min(Math.max(1, Math.floor(Number(limit))), 100) : 20;
        const skip = (Math.max(1, Number.isFinite(Number(page)) ? Math.floor(Number(page)) : 1) - 1) * safeLimit;

        const where: any = {};

        if (search) {
            const s = String(search);
            where.OR = [
                { full_name: { contains: s, mode: 'insensitive' } },
                { email: { contains: s, mode: 'insensitive' } },
                { phone: { contains: s, mode: 'insensitive' } }
            ];
        }

        if (req.query.isPremium === 'true') {
            where.is_premium = true;
        }

        const users = await prisma.users.findMany({
            where,
            orderBy: { created_at: 'desc' },
            take: safeLimit,
            skip: skip,
            select: {
                id: true,
                full_name: true,
                email: true,
                phone: true,
                gender: true,
                created_at: true,
                is_premium: true,
                is_banned: true,
                is_admin: true,
                coins: true,
                referral_code: true,
                referred_by: true,
                is_verified: true,
                premium_expiry: true,
                profiles: { select: { metadata: true } }
            }
        });

        const approvedIds = await getApprovedVerificationUserIds(users.map(u => u.id));
        // Map full_name to name to match previous API if strict
        const result = users.map(u => {
            const isIdVerified = approvedIds.has(u.id) || hasMetadataIdVerification(u.profiles?.metadata);
            const { profiles, ...rest } = u;
            return { ...rest, name: u.full_name, is_id_verified: isIdVerified, isIdVerified };
        });
        res.json(result);

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to fetch users' });
    }
});

// GET /users/:id - Get User Details
router.get('/users/:id', async (req, res) => {
    try {
        const { id } = req.params;

        const user = await prisma.users.findUnique({
            where: { id },
            select: { id: true, full_name: true, email: true, phone: true, gender: true, age: true, city: true, district: true, state: true, location_name: true, avatar_url: true, is_verified: true, is_premium: true, premium_expiry: true, is_banned: true, is_deactivated: true, deactivated_until: true, is_admin: true, coins: true, is_boosted: true, boost_expires_at: true, referral_code: true, referred_by: true, created_at: true, profiles: true, reports_reports_reported_idTousers: true }
        });

        if (!user) return res.status(404).json({ error: 'User not found' });

        // Likes received count & true selfie/ID verification check
        const [likesReceived, isIdVerified] = await Promise.all([
            prisma.interactions.count({
                where: { to_user_id: id, type: 'LIKE' }
            }),
            isUserIdVerified(user.id, user.profiles?.metadata)
        ]);

        res.json({
            ...user,
            is_id_verified: isIdVerified,
            isIdVerified,
            is_email_verified: Boolean(user.is_verified),
            reports: user.reports_reports_reported_idTousers, // Relation name from introspection
            likes_received: likesReceived,
            profile: user.profiles || {}
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to fetch user details' });
    }
});

// POST /ban - Ban or Unban User
router.post('/ban', async (req: any, res) => {
    try {
        const { userId, ban } = req.body;
        const adminId = req.user?.userId || 'unknown';
        if (!userId || typeof userId !== 'string' || typeof ban !== 'boolean') {
            return res.status(400).json({ error: 'userId (string) and ban (boolean) are required' });
        }
        if (String(userId) === String(adminId)) {
            return res.status(400).json({ error: 'Cannot ban your own admin account' });
        }

        const targetUser = await prisma.users.findUnique({ where: { id: userId }, select: { is_admin: true } });
        if (!targetUser) {
            return res.status(404).json({ error: 'User not found' });
        }
        if (targetUser.is_admin && ban) {
            return res.status(403).json({ error: 'Cannot ban another admin account' });
        }

        await prisma.users.update({
            where: { id: userId },
            data: { is_banned: ban }
        });

        invalidateAuthCache(userId);
        invalidateUserMatchCache(userId);
        clearFeaturedCache();
        console.log(`[ADMIN_AUDIT] admin=${adminId} action=${ban ? 'ban_user' : 'unban_user'} target=${userId}`);
        res.json({ success: true, message: `User ${ban ? 'banned' : 'unbanned'} successfully` });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to update ban status' });
    }
});

// GET /reports - List Reports
router.get('/reports', async (req, res) => {
    try {
        const reports = await prisma.reports.findMany({
            orderBy: { created_at: 'desc' },
            take: 50,
            include: {
                users_reports_reported_idTousers: { select: { full_name: true } },
                users_reports_reporter_idTousers: { select: { full_name: true } }
            }
        });

        const result = reports.map(r => ({
            id: r.id,
            reason: r.reason,
            details: r.details,
            created_at: r.created_at,
            status: r.status,
            reported_name: r.users_reports_reported_idTousers?.full_name || 'Unknown User',
            reporter_name: r.users_reports_reporter_idTousers?.full_name || 'Unknown User',
            target_id: r.reported_id
        }));

        res.json(result);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to fetch reports' });
    }
});

// POST /resolve-report
const ALLOWED_REPORT_STATUSES = new Set(['pending', 'reviewed', 'resolved', 'dismissed']);
router.post('/resolve-report', async (req: any, res) => {
    try {
        const { reportId, status } = req.body || {};
        const normalizedStatus = typeof status === 'string' ? status.trim().toLowerCase() : '';
        if (!reportId || typeof reportId !== 'string' || !ALLOWED_REPORT_STATUSES.has(normalizedStatus)) {
            return res.status(400).json({
                error: `reportId and valid status (${Array.from(ALLOWED_REPORT_STATUSES).join(', ')}) are required`
            });
        }
        await prisma.reports.update({
            where: { id: reportId },
            data: { status: normalizedStatus }
        });
        console.log(`[ADMIN_AUDIT] admin=${req.user?.userId || 'unknown'} action=resolve_report report=${reportId} status=${normalizedStatus}`);
        res.json({ success: true, status: normalizedStatus });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to update report' });
    }
});

// GET /transactions - Revenue Report
router.get('/transactions', async (req, res) => {
    try {
        const { page = 1, limit = 50, type } = req.query;
        // Secure against DoS by capping limit to 100
        const safeLimit = Number.isFinite(Number(limit)) ? Math.min(Math.max(1, Math.floor(Number(limit))), 100) : 20;
        const skip = (Math.max(1, Number.isFinite(Number(page)) ? Math.floor(Number(page)) : 1) - 1) * safeLimit;

        const where: any = {};
        if (type) where.type = type;

        const transactions = await prisma.transactions.findMany({
            where,
            orderBy: { created_at: 'desc' },
            take: safeLimit,
            skip,
            include: {
                users: { select: { full_name: true, email: true } }
            }
        });

        const result = transactions.map(t => ({
            ...t,
            full_name: t.users?.full_name,
            email: t.users?.email
        }));

        res.json(result);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to fetch transactions' });
    }
});

// POST /send-campaign - Flexible email campaign launcher
// Body: { type: 'onboarding' | 'reengagement' | 'invite' | 'all', inviteEmails?: string[] }
//
// PERFORMANCE FIX: The previous implementation awaited all email sends inline, blocking the
// Node.js event loop for minutes when user bases are large (~8 emails/sec * thousands of users).
// Now responds immediately with 202 Accepted and runs the job in the background.
const ALLOWED_CAMPAIGN_TYPES = new Set(['all', 'onboarding', 'reengagement', 'view_teasers', 'invite', 'witty_reengagement']);
const DAILY_CAMPAIGN_EMAIL_CAP = 10;
const isEmailOptedOut = (meta: any): boolean => Boolean(meta?.email_opt_out || meta?.email_unsubscribed || meta?.marketing_emails_enabled === false);
let isCampaignRunning = false;

router.post('/send-campaign', async (req: any, res) => {
    const { type = 'all', inviteEmails = [] } = req.body || {};
    if (typeof type !== 'string' || !ALLOWED_CAMPAIGN_TYPES.has(type)) {
        return res.status(400).json({ error: `Invalid campaign type. Allowed: ${Array.from(ALLOWED_CAMPAIGN_TYPES).join(', ')}` });
    }
    if (isCampaignRunning) {
        return res.status(409).json({ error: 'A campaign is already running in the background. Please wait for it to finish.' });
    }
    isCampaignRunning = true;
    const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

    // Respond immediately — client gets an instant acknowledgement
    res.status(202).json({
        success: true,
        message: `Campaign '${type}' queued and running in the background.`,
        type
    });

    console.log(`[ADMIN_AUDIT] admin=${req.user?.userId || 'unknown'} action=send_campaign type=${type}`);
    // Run asynchronously under distributed lock so Cloud Run replicas never double-send campaigns
    void withCronLock('admin_send_campaign', 900, async () => {
        const result: any = { type };
        try {
            /* ── Onboarding Reminder ── */
            if (type === 'onboarding' || type === 'all') {
                const users = await prisma.users.findMany({
                    where: { is_banned: false },
                    take: 2500,
                    select: { id: true, email: true, full_name: true, profiles: { select: { user_id: true, raw_prompt: true, photos: true, metadata: true } } }
                });
                const notOnboarded = users.filter((u: any) => {
                    const meta = (u.profiles?.metadata as any) || {};
                    if (isEmailOptedOut(meta)) return false;
                    if (!u.profiles) return true;
                    const hasPhotos = Array.isArray(u.profiles.photos) && u.profiles.photos.length > 0;
                    const hasBio = Boolean(u.profiles.raw_prompt || meta.bio);
                    return !meta.onboarding_completed && !(hasPhotos && hasBio);
                });
                const emailTrackerOnb = EmailTracker.getInstance();
                let dailySentOnb = await emailTrackerOnb.getDailyCampaignSentCount();
                let onboardingSent = 0;
                for (const user of notOnboarded) {
                    if (dailySentOnb >= DAILY_CAMPAIGN_EMAIL_CAP) {
                        console.log(`[Campaign] Onboarding halted at daily cap (${DAILY_CAMPAIGN_EMAIL_CAP}) to protect OTP quota.`);
                        break;
                    }
                    if (!user.email || (await emailTrackerOnb.isSuppressed(user.email))) continue;
                    await EmailService.sendOnboardingReminderEmail(user.email, user.full_name || 'there');
                    await emailTrackerOnb.recordCampaignSent(user.email, 'onboarding', 'Finish your LifePartner AI profile');
                    dailySentOnb++;
                    onboardingSent++;
                    await sleep(120); // Rate-limit: ~8 emails/sec
                }
                result.onboarding_sent = onboardingSent;
                console.log(`[Campaign] Onboarding: sent ${onboardingSent}/${notOnboarded.length} reminders`);
            }

            /* ── Re-engagement (inactive 7+ days) ── */
            if (type === 'reengagement' || type === 'all') {
                const INACTIVE_DAYS = 7;
                const cutoff = new Date();
                cutoff.setDate(cutoff.getDate() - INACTIVE_DAYS);

                const users = await prisma.users.findMany({
                    where: { is_banned: false, profiles: { isNot: null } },
                    take: 2500,
                    select: { id: true, email: true, full_name: true, created_at: true, profiles: { select: { metadata: true } } }
                });

                const inactive = users.filter((u: any) => {
                    const meta = (u.profiles?.metadata as any) || {};
                    const lastSeen = meta.last_seen_at ? new Date(meta.last_seen_at) : (u.created_at ? new Date(u.created_at) : null);
                    return !isEmailOptedOut(meta) && lastSeen && lastSeen < cutoff;
                });

                const emailTrackerReeng = EmailTracker.getInstance();
                let dailySentReeng = await emailTrackerReeng.getDailyCampaignSentCount();
                let reengSent = 0;
                for (const user of inactive) {
                    if (dailySentReeng >= DAILY_CAMPAIGN_EMAIL_CAP) {
                        console.log(`[Campaign] Re-engagement halted at daily cap (${DAILY_CAMPAIGN_EMAIL_CAP}) to protect OTP quota.`);
                        break;
                    }
                    if (!user.email || (await emailTrackerReeng.isSuppressed(user.email))) continue;
                    const meta = (user.profiles?.metadata as any) || {};
                    const lastSeen = meta.last_seen_at ? new Date(meta.last_seen_at) : new Date(user.created_at!);
                    const days = Math.floor((Date.now() - lastSeen.getTime()) / (1000 * 60 * 60 * 24));
                    await EmailService.sendReEngagementEmail(user.email, user.full_name || 'there', days);
                    await emailTrackerReeng.recordCampaignSent(user.email, 'reengagement', 'New matches waiting on LifePartner AI');
                    dailySentReeng++;
                    reengSent++;
                    await sleep(120);
                }
                result.reengagement_sent = reengSent;
                console.log(`[Campaign] Re-engagement: sent ${reengSent}/${inactive.length} emails`);
            }

            /* ── Somebody Viewed You Teaser (Push Notifications Only) ── */
            if (type === 'view_teasers' || type === 'all') {
                const OneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
                
                // Find all users who received views in the last 24h
                const recentViews = await prisma.interactions.findMany({
                    where: { 
                        type: 'VIEW', 
                        created_at: { gte: OneDayAgo } 
                    },
                    take: 5000,
                    include: {
                        users_interactions_from_user_idTousers: { select: { city: true, location_name: true } }
                    }
                });

                // Group views by recipient
                const viewsByRecipient: Record<string, { count: number, locations: string[] }> = {};
                for (const view of recentViews) {
                    const toId = view.to_user_id;
                    if (!toId) continue;
                    
                    if (!viewsByRecipient[toId]) {
                        viewsByRecipient[toId] = { count: 0, locations: [] };
                    }
                    viewsByRecipient[toId].count++;
                    
                    const fromUser = view.users_interactions_from_user_idTousers;
                    const loc = fromUser?.city || (fromUser?.location_name ? fromUser.location_name.split(',')[0] : null);
                    
                    if (loc && !viewsByRecipient[toId].locations.includes(loc)) {
                        viewsByRecipient[toId].locations.push(loc);
                    }
                }

                // Send push notification to each recipient
                const { NotificationService } = await import('../services/notification');
                
                let sentTeasers = 0;
                for (const [userId, stats] of Object.entries(viewsByRecipient)) {
                    if (stats.count > 0) {
                        const countStr = stats.count === 1 ? 'Somebody' : `${stats.count} people`;
                        let message = `${countStr} viewed your profile today! 👀`;
                        
                        // Add city personalization if available
                        if (stats.locations.length > 0) {
                             message = `${countStr} (including someone from ${stats.locations[0]}) viewed your profile today! 👀`;
                        }
                        message += ' Open the app to see who.';

                        // Send push securely
                        await NotificationService.getInstance().sendToUser(
                            userId,
                            'New Profile Views',
                            message,
                            { type: 'view_teaser', screen: 'visitors' }
                        );
                        
                        sentTeasers++;
                        await sleep(100); // Rate-limiting bounds
                    }
                }
                
                result.view_teasers_sent = sentTeasers;
                console.log(`[Campaign] View Teasers: sent ${sentTeasers} push notifications`);
            }

            /* ── Invite external / non-registered emails ── */
            if (type === 'invite' || (Array.isArray(inviteEmails) && inviteEmails.length > 0)) {
                const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                const rawEmails: string[] = Array.isArray(inviteEmails) ? inviteEmails : [];
                const emailTrackerInv = EmailTracker.getInstance();
                let dailySentInv = await emailTrackerInv.getDailyCampaignSentCount();
                let invitesSent = 0;
                for (const rawEmail of rawEmails) {
                    if (dailySentInv >= DAILY_CAMPAIGN_EMAIL_CAP) {
                        console.log(`[Campaign] Invites halted at daily cap (${DAILY_CAMPAIGN_EMAIL_CAP}).`);
                        break;
                    }
                    const cleanEmail = String(rawEmail || '').trim().toLowerCase();
                    if (!emailRegex.test(cleanEmail) || (await emailTrackerInv.isSuppressed(cleanEmail))) continue;
                    await EmailService.sendInviteEmail(cleanEmail, req.user?.name);
                    await emailTrackerInv.recordCampaignSent(cleanEmail, 'invite', 'Invite to LifePartner AI');
                    dailySentInv++;
                    invitesSent++;
                    await sleep(120);
                }
                result.invites_sent = invitesSent;
                console.log(`[Campaign] Invites: sent ${invitesSent}/${rawEmails.length} emails`);
            }

            /* ── Swiggy/Zomato Style Witty Push Notifications ── */
            if (type === 'witty_reengagement' || type === 'all') {
                const { sendWittyNotifications } = require('../services/wittyNotifications');
                await sendWittyNotifications();
                result.witty_reengagement_sent = true;
            }
 
            console.log('[Campaign] Completed:', result);
        } catch (err) {
            console.error('[Campaign] Background job failed:', err);
        } finally {
            isCampaignRunning = false;
        }
    }).finally(() => {
        isCampaignRunning = false;
    });
});

// GET /testers - List closed beta testers with 14-day daily login & Android activity breakdown
router.get('/testers', async (req, res) => {
    try {
        const rawDays = Number(req.query.days);
        const days = Number.isFinite(rawDays) && rawDays >= 1 ? Math.min(30, Math.round(rawDays)) : 14;
        const report = await getTestersWithDailyLoginStats(days);
        res.json({
            success: true,
            count: report.testers.length,
            testers: report.testers,
            summary: report.summary
        });
    } catch (e: any) {
        console.error("Admin Testers Error", e);
        res.status(500).json({ error: "Failed to fetch testers" });
    }
});

// POST /testers - Add one or more closed beta testers directly into persistent PostgreSQL storage
router.post('/testers', async (req, res) => {
    try {
        const { emails, email, name, status } = req.body || {};
        const rawInput = emails !== undefined ? emails : email;
        if (!rawInput || (Array.isArray(rawInput) && rawInput.length === 0)) {
            return res.status(400).json({ error: "Please provide at least one tester email address." });
        }

        const { valid, invalid } = parseTesterEmails(rawInput);
        if (valid.length === 0) {
            return res.status(400).json({
                error: "No valid email addresses found.",
                invalid
            });
        }

        const cleanStatus = normalizeTesterStatus(status);
        const cleanName = name ? String(name).trim() : 'Admin Manual Entry';
        const result = await upsertBetaTesters(
            valid.map(v => ({ email: v, name: cleanName, status: cleanStatus, source: 'admin_manual' })),
            'admin_manual'
        );

        const report = await getTestersWithDailyLoginStats(14);
        res.json({
            success: true,
            added: result.added,
            existing: result.existing,
            invalid,
            count: report.testers.length,
            testers: report.testers,
            summary: report.summary
        });
    } catch (e: any) {
        console.error("Admin Add Testers Error", e);
        res.status(500).json({ error: "Failed to add testers" });
    }
});

// POST /testers/status - Update tester Play Console status
router.post('/testers/status', async (req, res) => {
    try {
        const { id, email, status } = req.body || {};
        if (!status) return res.status(400).json({ error: "Missing status" });
        if (!id && !email) return res.status(400).json({ error: "Missing id or email" });

        await updateBetaTesterStatus({ id, email, status });
        res.json({ success: true, status: normalizeTesterStatus(status) });
    } catch (e: any) {
        console.error("Admin Tester Status Error", e);
        res.status(500).json({ error: "Failed to update status" });
    }
});

// DELETE /testers - Remove tester by id or email
router.delete('/testers', async (req, res) => {
    try {
        const id = req.query.id ? String(req.query.id) : undefined;
        const email = req.query.email ? String(req.query.email) : undefined;
        if (!id && !email) {
            return res.status(400).json({ error: "id or email is required" });
        }

        await deleteBetaTester({ id, email });
        res.json({ success: true });
    } catch (e: any) {
        console.error("Admin Delete Tester Error", e);
        res.status(500).json({ error: "Failed to delete tester" });
    }
});

router.delete('/testers/:id', async (req, res) => {
    try {
        const id = req.params.id;
        const email = req.query.email ? String(req.query.email) : undefined;
        await deleteBetaTester({ id, email });
        res.json({ success: true });
    } catch (e: any) {
        console.error("Admin Delete Tester Error", e);
        res.status(500).json({ error: "Failed to delete tester" });
    }
});

export default router;


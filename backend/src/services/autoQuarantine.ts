import { prisma } from '../prisma';

/**
 * Checks whether a reported user has accumulated reports from >= 3 distinct
 * reporters within the past 30 days. If so (and the target is not an admin),
 * automatically quarantines the account for 30 days and invalidates auth/match caches.
 */
export async function checkAndApplyAutoQuarantine(reportedId: string): Promise<boolean> {
    if (!reportedId) return false;
    try {
        const reportsModel = (prisma as any)?.reports;
        const usersModel = (prisma as any)?.users;
        if (!reportsModel || typeof reportsModel.findMany !== 'function') return false;

        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const recentReports = await reportsModel.findMany({
            where: {
                reported_id: reportedId,
                created_at: { gte: thirtyDaysAgo },
            },
            select: { reporter_id: true },
            take: 500,
        });

        const distinctReporters = new Set(
            (recentReports || []).map((r: any) => r?.reporter_id).filter(Boolean)
        );
        if (distinctReporters.size < 3 || !usersModel || typeof usersModel.update !== 'function') {
            return false;
        }

        const targetUser = typeof usersModel.findUnique === 'function'
            ? await Promise.resolve(
                usersModel.findUnique({ where: { id: reportedId }, select: { is_admin: true } })
            ).catch(() => null)
            : null;
        if (targetUser?.is_admin) return false;

        await usersModel.update({
            where: { id: reportedId },
            data: {
                is_deactivated: true,
                deactivated_until: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            },
        });

        // Mark explicit moderation quarantine flag so offender cannot self-reactivate on login
        try {
            const existingProf = await prisma.profiles.findUnique({
                where: { user_id: reportedId },
                select: { metadata: true },
            });
            const prevMeta = (existingProf?.metadata as any) || {};
            await prisma.profiles.upsert({
                where: { user_id: reportedId },
                create: {
                    user_id: reportedId,
                    metadata: { safety_quarantined: true, quarantined_at: new Date().toISOString() },
                    photos: [],
                    stories: [],
                    reels: [],
                },
                update: {
                    metadata: { ...prevMeta, safety_quarantined: true, quarantined_at: new Date().toISOString() },
                },
            });
        } catch {}

        try {
            const { invalidateAuthCache } = require('../middleware/auth');
            const { matchCache } = require('../routes/matches');
            invalidateAuthCache?.(reportedId);
            matchCache?.clear();
        } catch {}

        return true;
    } catch (err) {
        console.warn('[autoQuarantine] Auto-quarantine check warning:', err);
        return false;
    }
}

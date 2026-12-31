import cron from 'node-cron';
import { prisma } from '../prisma';
import { NotificationService } from './notification';
import { resolveUserTimezone, isValidTimezone, DEFAULT_TIMEZONE } from './timezoneHelper';
import { withCronLock } from '../utils/cronLock';

export const NEW_YEAR_CAMPAIGN_KEY = 'new_year_2027';
export const NEW_YEAR_TARGET_YEAR = 2027;
// Active UTC window spanning earliest global midnight (UTC+14: 2026-12-31T10:00Z)
// through end of latest global Jan 1 (UTC-12: 2027-01-02T12:00Z + 2h buffer).
const CAMPAIGN_WINDOW_START_MS = Date.parse('2026-12-31T10:00:00Z');
const CAMPAIGN_WINDOW_END_MS = Date.parse('2027-01-02T14:00:00Z');

export function isWithinNewYearCampaignWindow(now: Date = new Date()): boolean {
    const ms = now.getTime();
    return ms >= CAMPAIGN_WINDOW_START_MS && ms <= CAMPAIGN_WINDOW_END_MS;
}

export function getLocalCalendarDate(timezone: string, date: Date = new Date()): { year: number; month: number; day: number; hour: number } {
    const tz = isValidTimezone(timezone) ? timezone : DEFAULT_TIMEZONE;
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        hour12: false,
    }).formatToParts(date);

    const map: Record<string, number> = {};
    for (const p of parts) {
        if (p.type === 'year' || p.type === 'month' || p.type === 'day' || p.type === 'hour') {
            map[p.type] = parseInt(p.value, 10);
        }
    }
    return {
        year: map.year || date.getUTCFullYear(),
        month: map.month || (date.getUTCMonth() + 1),
        day: map.day || date.getUTCDate(),
        hour: map.hour === 24 ? 0 : (map.hour ?? date.getUTCHours()),
    };
}

/**
 * Returns true strictly when it is January 1, 2027 in the user's local timezone.
 */
export function isLocalNewYear2027(timezone: string, date: Date = new Date()): boolean {
    const local = getLocalCalendarDate(timezone, date);
    return local.year === NEW_YEAR_TARGET_YEAR && local.month === 1 && local.day === 1;
}

function formatFirstName(fullName?: string | null): string {
    const raw = (fullName || '').trim().split(/\s+/)[0] || '';
    if (!raw || raw.length < 2) return '';
    return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

export function buildNewYearMessage(fullName?: string | null): { title: string; body: string } {
    const firstName = formatFirstName(fullName);
    const title = firstName
        ? `Happy New Year 2027, ${firstName}!`
        : 'Happy New Year 2027!';
    const body =
        'Wishing you joy, good health, and meaningful connections in 2027. Thank you for being part of the LifePartner AI community.';
    return { title, body };
}

export interface NewYearDispatchStats {
    skippedOutsideWindow: boolean;
    evaluated: number;
    sent: number;
    skippedAlreadySent: number;
    skippedNotYetMidnight: number;
    skippedOptOut: number;
    failed: number;
    byTimezone: Record<string, number>;
}

/**
 * Dispatches personalized, MNC-standard New Year 2027 wishes strictly on Jan 1, 2027
 * in each user's respective local timezone, with per-user exactly-once idempotency.
 *
 * Uses in-app notification + FCM/OneSignal/WebPush + Socket.io (does NOT consume
 * transactional Resend OTP email quota).
 */
export async function runNewYear2027WishCampaign(now: Date = new Date()): Promise<NewYearDispatchStats> {
    const stats: NewYearDispatchStats = {
        skippedOutsideWindow: false,
        evaluated: 0,
        sent: 0,
        skippedAlreadySent: 0,
        skippedNotYetMidnight: 0,
        skippedOptOut: 0,
        failed: 0,
        byTimezone: {},
    };

    if (!isWithinNewYearCampaignWindow(now)) {
        stats.skippedOutsideWindow = true;
        return stats;
    }

    // Load set of user IDs who already received this campaign (idempotent across restarts/replicas)
    const alreadySentIds = new Set<string>();
    const existingRows = await prisma.notifications.findMany({
        where: {
            type: 'system_announcement',
            created_at: { gte: new Date(CAMPAIGN_WINDOW_START_MS) },
        },
        select: { user_id: true, data: true },
    });
    for (const row of existingRows || []) {
        const data = (row?.data as Record<string, any>) || {};
        if (row?.user_id && data.campaign === NEW_YEAR_CAMPAIGN_KEY) {
            alreadySentIds.add(String(row.user_id));
        }
    }

    const ns = NotificationService.getInstance();
    let io: any = null;
    try {
        io = require('../socket').getIO();
    } catch {
        io = null;
    }

    const BATCH_SIZE = 500;
    let cursorId: string | undefined;

    while (true) {
        const users = await prisma.users.findMany({
            take: BATCH_SIZE,
            ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
            orderBy: { id: 'asc' },
            where: {
                is_banned: false,
                OR: [
                    { is_deactivated: false },
                    { is_deactivated: null },
                ],
            },
            select: {
                id: true,
                full_name: true,
                city: true,
                state: true,
                location_name: true,
                profiles: {
                    select: {
                        metadata: true,
                        location_name: true,
                    },
                },
            },
        });

        if (!users || users.length === 0) break;
        cursorId = users[users.length - 1].id;

        for (const user of users) {
            stats.evaluated += 1;

            if (alreadySentIds.has(user.id)) {
                stats.skippedAlreadySent += 1;
                continue;
            }

            const meta = (user.profiles?.metadata as Record<string, any>) || {};
            if (meta.marketing_opt_out === true || meta.new_year_2027_sent_at) {
                if (meta.new_year_2027_sent_at) {
                    stats.skippedAlreadySent += 1;
                } else {
                    stats.skippedOptOut += 1;
                }
                continue;
            }

            const timezone = resolveUserTimezone(user);
            if (!isLocalNewYear2027(timezone, now)) {
                stats.skippedNotYetMidnight += 1;
                continue;
            }

            const { title, body } = buildNewYearMessage(user.full_name);

            try {
                const dbNotification = await prisma.notifications.create({
                    data: {
                        user_id: user.id,
                        type: 'system_announcement',
                        message: title,
                        data: {
                            campaign: NEW_YEAR_CAMPAIGN_KEY,
                            body,
                            localTimezone: timezone,
                            url: '/dashboard?tab=matches',
                            clicked: false,
                        },
                    },
                });
                alreadySentIds.add(user.id);

                // Push notification (respects user's push opt-out preference)
                if (meta.push_notifications_enabled !== false) {
                    await ns.sendToUser(user.id, title, body, {
                        type: 'system_announcement',
                        campaign: NEW_YEAR_CAMPAIGN_KEY,
                        screen: 'matches',
                        url: '/dashboard?tab=matches',
                        notificationId: dbNotification.id,
                    }).catch(() => {});
                }

                // Live Socket.io notification for currently online users
                if (io) {
                    try {
                        io.to(user.id).emit('notification:new', {
                            id: dbNotification.id,
                            type: 'system_announcement',
                            campaign: NEW_YEAR_CAMPAIGN_KEY,
                            message: title,
                            body,
                            timestamp: new Date(),
                        });
                    } catch {
                        // Non-blocking
                    }
                }

                stats.sent += 1;
                stats.byTimezone[timezone] = (stats.byTimezone[timezone] || 0) + 1;

                // Gentle throttle to avoid bursting downstream push gateways
                if (process.env.JEST_WORKER_ID === undefined) {
                    await new Promise((r) => setTimeout(r, 60));
                }
            } catch (err: any) {
                stats.failed += 1;
                console.error(`[NewYear2027] Failed for user ${user.id}:`, err?.message || err);
            }
        }

        if (users.length < BATCH_SIZE) break;
    }

    if (stats.sent > 0 || stats.failed > 0) {
        console.log(
            `[NewYear2027] Sent=${stats.sent} AlreadySent=${stats.skippedAlreadySent} WaitingForMidnight=${stats.skippedNotYetMidnight} OptOut=${stats.skippedOptOut} Failed=${stats.failed} ByTZ=${JSON.stringify(stats.byTimezone)}`
        );
    }

    return stats;
}

export function initNewYear2027WishCron() {
    // Runs every 5 minutes (at :01,:06,:11... to avoid colliding with :00/:02/:05 crons).
    // Automatically becomes a zero-DB no-op outside the Dec 31 – Jan 2 UTC window.
    cron.schedule('1-59/5 * * * *', async () => {
        if (!isWithinNewYearCampaignWindow(new Date())) return;
        await withCronLock('new_year_2027_wish', 240, async () => {
            await runNewYear2027WishCampaign(new Date());
        });
    });
    console.log('🎉 Timezone-Aware New Year 2027 Wish Cron Scheduled (auto-expires Jan 2, 2027 UTC).');
}

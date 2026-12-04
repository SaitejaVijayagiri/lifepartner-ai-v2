import { prisma } from '../prisma';
import {
    detectRequestPlatform,
    ensureGrowthEventsTable,
    trackGrowthEvent
} from './growthAnalytics';

export type FeatureKey =
    | 'live_radar'
    | 'ai_search'
    | 'ai_spotlight'
    | 'match_request'
    | 'nearby_map'
    | 'chat_messaging'
    | 'gifts'
    | 'audio_video_calls'
    | 'speed_dating'
    | 'blind_chat'
    | 'verified_lounge'
    | 'stories'
    | 'instants'
    | 'kundli_astrology'
    | 'games'
    | 'love_guru'
    | 'meetups'
    | 'vibe_music'
    | 'profile_growth'
    | 'selfie_verification'
    | 'referrals'
    | 'monetization';

export type FeatureCategory =
    | 'Discovery'
    | 'Messaging'
    | 'Live & Video'
    | 'Social & Fun'
    | 'Trust & Profile'
    | 'Monetization';

export interface FeatureDefinition {
    key: FeatureKey;
    label: string;
    category: FeatureCategory;
    description: string;
}

export const FEATURE_CATALOG: FeatureDefinition[] = [
    {
        key: 'live_radar',
        label: 'Live Radar & Wave',
        category: 'Discovery',
        description: 'Browsing online/active-today singles and sending Live Waves'
    },
    {
        key: 'ai_search',
        label: 'AI Match Search',
        category: 'Discovery',
        description: 'Natural-language match searches and filter queries'
    },
    {
        key: 'ai_spotlight',
        label: 'AI Soulmate & Compatibility',
        category: 'Discovery',
        description: 'Daily #1 AI Match Spotlight, compatibility breakdowns, and PDF reports'
    },
    {
        key: 'match_request',
        label: 'Match Requests & Likes',
        category: 'Discovery',
        description: 'Sending interest requests, liking profiles, and accepting connections'
    },
    {
        key: 'nearby_map',
        label: 'Live Nearby Map',
        category: 'Discovery',
        description: 'Interactive map discovery and live location toggles'
    },
    {
        key: 'chat_messaging',
        label: '1-on-1 Chat & Direct Msg',
        category: 'Messaging',
        description: 'Sending chat messages, voice/media, reactions, and direct messages'
    },
    {
        key: 'gifts',
        label: 'Virtual Gifts',
        category: 'Messaging',
        description: 'Sending virtual gifts to matches'
    },
    {
        key: 'audio_video_calls',
        label: 'Audio & Video Calls',
        category: 'Live & Video',
        description: 'Initiating audio/video calls and missed-call buzzes'
    },
    {
        key: 'speed_dating',
        label: 'Speed Dating & Live Rooms',
        category: 'Live & Video',
        description: 'Joining speed dating sessions, live rooms, and date proposals'
    },
    {
        key: 'blind_chat',
        label: 'Anonymous Blind Chat',
        category: 'Live & Video',
        description: 'Anonymous stranger matching, chatting, and identity reveals'
    },
    {
        key: 'verified_lounge',
        label: 'Verified Lounge',
        category: 'Social & Fun',
        description: 'Visiting and chatting inside the Verified Community Lounge'
    },
    {
        key: 'stories',
        label: '24h Stories',
        category: 'Social & Fun',
        description: 'Posting, viewing, liking, and reacting to stories'
    },
    {
        key: 'instants',
        label: 'View-Once Instants',
        category: 'Social & Fun',
        description: 'Capturing, viewing, and replying to view-once Instant snaps'
    },
    {
        key: 'kundli_astrology',
        label: 'Kundli & Astrology',
        category: 'Discovery',
        description: 'Checking Vedic Gun Milan and horoscope compatibility'
    },
    {
        key: 'games',
        label: 'Icebreaker Games',
        category: 'Social & Fun',
        description: 'Starting and playing two-player compatibility games'
    },
    {
        key: 'love_guru',
        label: 'AI Love Guru & Icebreakers',
        category: 'Messaging',
        description: 'Asking Love Guru coach, generating icebreakers, and profile roasts'
    },
    {
        key: 'meetups',
        label: 'Meetups & Events',
        category: 'Social & Fun',
        description: 'Browsing, creating, and RSVPing to curated meetups'
    },
    {
        key: 'vibe_music',
        label: 'Vibe Music Jukebox',
        category: 'Social & Fun',
        description: 'Listening to tracks and syncing or sharing music in chat'
    },
    {
        key: 'profile_growth',
        label: 'Profile & Voice Bio',
        category: 'Trust & Profile',
        description: 'Editing profile details, photos, prompts, and voice bio'
    },
    {
        key: 'selfie_verification',
        label: 'Selfie Verification',
        category: 'Trust & Profile',
        description: 'Submitting live selfie verification for the Blue Badge'
    },
    {
        key: 'referrals',
        label: 'Invite & Earn Referrals',
        category: 'Trust & Profile',
        description: 'Viewing referral rewards and inviting friends'
    },
    {
        key: 'monetization',
        label: 'Coins, Boost & Premium',
        category: 'Monetization',
        description: 'Claiming streaks/sparks, boosting profile, coin store, and checkout'
    }
];

const VALID_FEATURE_SET = new Set<string>(FEATURE_CATALOG.map(f => f.key));
const FEATURE_MAP = new Map<FeatureKey, FeatureDefinition>(FEATURE_CATALOG.map(f => [f.key, f]));

const featureThrottleCache = new Map<string, number>();
const MAX_THROTTLE_ENTRIES = 25000;

export function normalizeFeatureKey(raw?: unknown): FeatureKey | null {
    if (typeof raw !== 'string') return null;
    const cleaned = raw.trim().toLowerCase().replace(/^feature:/, '');
    return VALID_FEATURE_SET.has(cleaned) ? (cleaned as FeatureKey) : null;
}

export interface TrackFeatureOptions {
    userId?: string | null;
    action?: string;
    platform?: 'android' | 'web';
    gender?: string | null;
    country?: string | null;
    sessionId?: string | null;
    req?: any;
    metadata?: Record<string, any>;
    throttleMs?: number;
}

/**
 * Persists user feature usage into `growth_events` as `feature:<key>` without blocking the request.
 * Repeated calls within `throttleMs` (default 60s) for the same user+feature+action are deduplicated.
 */
export async function trackFeatureActivity(
    feature: FeatureKey,
    opts: TrackFeatureOptions = {}
): Promise<void> {
    try {
        if (!VALID_FEATURE_SET.has(feature)) return;
        const cleanAction = (opts.action || 'use').trim().toLowerCase().slice(0, 60) || 'use';
        const throttleMs = opts.throttleMs ?? 60_000;
        const actorKey = opts.userId || opts.sessionId || 'anon';
        const cacheKey = `${actorKey}:${feature}:${cleanAction}`;
        const now = Date.now();

        if (throttleMs > 0) {
            const lastAt = featureThrottleCache.get(cacheKey);
            if (lastAt && (now - lastAt) < throttleMs) {
                return;
            }
            if (featureThrottleCache.size >= MAX_THROTTLE_ENTRIES) {
                const oldest = featureThrottleCache.keys().next().value;
                if (oldest) featureThrottleCache.delete(oldest);
            }
            featureThrottleCache.set(cacheKey, now);
        }

        const platform = opts.platform || (opts.req ? detectRequestPlatform(opts.req) : 'web');
        await trackGrowthEvent(`feature:${feature}`, {
            userId: opts.userId || null,
            sessionId: opts.sessionId || null,
            gender: opts.gender || null,
            country: opts.country || null,
            metadata: {
                ...(opts.metadata && typeof opts.metadata === 'object' ? opts.metadata : {}),
                feature,
                action: cleanAction,
                platform
            }
        });
    } catch {
        // Non-blocking analytics
    }
}

export interface ImprovementInsight {
    id: string;
    severity: 'high' | 'medium' | 'opportunity' | 'strength';
    area: string;
    metric: string;
    finding: string;
    recommendation: string;
}

export interface FeatureUsageItem {
    key: FeatureKey;
    label: string;
    category: FeatureCategory;
    description: string;
    totalEvents: number;
    uniqueUsers: number;
    adoptionRate: number;
    femaleUsers: number;
    maleUsers: number;
    androidUsers: number;
    webUsers: number;
    lastUsedAt: string | null;
    topActions: Array<{ action: string; count: number }>;
    healthStatus: 'Strong' | 'Moderate' | 'Underused' | 'No Tracked Activity';
}

export interface EngagedUserSummary {
    id: string;
    name: string;
    email: string | null;
    gender: string | null;
    isVerified: boolean;
    totalActions: number;
    distinctFeatures: number;
    featuresUsed: string[];
    usedAndroid: boolean;
    lastActiveAt: string | null;
}

export async function getFeatureAnalytics(
    range: '7d' | '30d' | '90d' | 'all' = '30d',
    userQuery?: string
) {
    await ensureGrowthEventsTable();

    const days = range === '7d' ? 7 : range === '90d' ? 90 : range === 'all' ? 3650 : 30;
    const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const cleanSearch = typeof userQuery === 'string' && userQuery.trim() ? userQuery.trim() : '';

    const safeQuery = async <T = any>(sql: string, params: any[] = []): Promise<T[]> => {
        if (typeof (prisma as any).$queryRawUnsafe !== 'function') return [];
        try {
            const rows = await prisma.$queryRawUnsafe<T[]>(sql, ...params);
            return Array.isArray(rows) ? rows : [];
        } catch {
            return [];
        }
    };

    const [
        totalUsers,
        usersWithPhotos,
        featureRows,
        actionRows,
        activeCohortRows,
        baselineMsgRows,
        baselineReqRows,
        baselineCallRows,
        baselineGameRows,
        baselineVerifyRows,
        baselineGiftRows,
        searchQualityRows,
        dropOffRows,
        lowFeedbackRows,
        engagedUserRows
    ] = await Promise.all([
        prisma.users.count().catch(() => 0),
        prisma.users.count({
            where: {
                avatar_url: { not: null },
                NOT: { avatar_url: { contains: 'dicebear' } }
            }
        }).catch(() => 0),
        safeQuery(`
            SELECT
                ge.event_name,
                COUNT(*)::int AS total_events,
                COUNT(DISTINCT ge.user_id)::int AS unique_users,
                COUNT(DISTINCT CASE WHEN LOWER(COALESCE(NULLIF(TRIM(u.gender), ''), NULLIF(TRIM(ge.gender), ''), '')) IN ('female', 'woman', 'women', 'f') THEN ge.user_id END)::int AS female_users,
                COUNT(DISTINCT CASE WHEN LOWER(COALESCE(NULLIF(TRIM(u.gender), ''), NULLIF(TRIM(ge.gender), ''), '')) IN ('male', 'man', 'men', 'm') THEN ge.user_id END)::int AS male_users,
                COUNT(DISTINCT CASE WHEN LOWER(COALESCE(ge.metadata->>'platform', '')) = 'android' THEN ge.user_id END)::int AS android_users,
                COUNT(DISTINCT CASE WHEN ge.user_id IS NOT NULL AND LOWER(COALESCE(ge.metadata->>'platform', 'web')) != 'android' THEN ge.user_id END)::int AS web_users,
                MAX(ge.created_at) AS last_used_at
            FROM growth_events ge
            LEFT JOIN users u ON u.id = ge.user_id
            WHERE ge.event_name LIKE 'feature:%'
              AND ge.created_at >= $1
            GROUP BY ge.event_name;
        `, [startDate]),
        safeQuery(`
            SELECT
                ge.event_name,
                COALESCE(NULLIF(TRIM(ge.metadata->>'action'), ''), 'use') AS action_name,
                COUNT(*)::int AS hits
            FROM growth_events ge
            WHERE ge.event_name LIKE 'feature:%'
              AND ge.created_at >= $1
            GROUP BY ge.event_name, action_name
            ORDER BY hits DESC
            LIMIT 200;
        `, [startDate]),
        safeQuery(`
            SELECT COUNT(DISTINCT uid)::int AS active_users
            FROM (
                SELECT user_id AS uid FROM growth_events WHERE created_at >= $1 AND user_id IS NOT NULL
                UNION
                SELECT sender_id AS uid FROM messages WHERE created_at >= $1 AND sender_id IS NOT NULL
                UNION
                SELECT from_user_id AS uid FROM interactions WHERE created_at >= $1 AND from_user_id IS NOT NULL
                UNION
                SELECT id AS uid FROM users WHERE created_at >= $1
            ) active_pool;
        `, [startDate]),
        safeQuery(`SELECT COUNT(*)::int AS total, COUNT(DISTINCT sender_id)::int AS users FROM messages WHERE created_at >= $1 AND sender_id IS NOT NULL;`, [startDate]),
        safeQuery(`SELECT COUNT(*)::int AS total, COUNT(DISTINCT from_user_id)::int AS users FROM interactions WHERE created_at >= $1 AND from_user_id IS NOT NULL AND type IN ('REQUEST', 'LIKE');`, [startDate]),
        safeQuery(`SELECT COUNT(*)::int AS total, COUNT(DISTINCT caller_id)::int AS users FROM call_logs WHERE started_at >= $1 AND caller_id IS NOT NULL;`, [startDate]),
        safeQuery(`SELECT COUNT(*)::int AS total, COUNT(DISTINCT COALESCE(player_a_id, player_b_id))::int AS users FROM games WHERE created_at >= $1;`, [startDate]),
        safeQuery(`SELECT COUNT(*)::int AS total, COUNT(DISTINCT user_id)::int AS users FROM verification_requests WHERE created_at >= $1 AND user_id IS NOT NULL;`, [startDate]),
        safeQuery(`SELECT COUNT(*)::int AS total, COUNT(DISTINCT user_id)::int AS users FROM transactions WHERE created_at >= $1 AND type = 'SPEND' AND description LIKE 'Sent Gift%' AND user_id IS NOT NULL;`, [startDate]),
        safeQuery(`
            SELECT
                COUNT(*)::int AS total_searches,
                COUNT(CASE WHEN (metadata->>'has_zero_results')::boolean IS TRUE THEN 1 END)::int AS zero_result_searches
            FROM growth_events
            WHERE event_name = 'feature:ai_search'
              AND created_at >= $1;
        `, [startDate]),
        safeQuery(`
            SELECT
                event_name,
                COUNT(*)::int AS hits
            FROM growth_events
            WHERE event_name IN ('drop_off_detected', 'image_load_failure')
              AND created_at >= $1
            GROUP BY event_name;
        `, [startDate]),
        safeQuery(`
            SELECT
                COALESCE(category, 'overall_experience') AS category,
                COUNT(*)::int AS low_count
            FROM app_feedback
            WHERE rating <= 3
              AND created_at >= $1
            GROUP BY category
            ORDER BY low_count DESC
            LIMIT 5;
        `, [startDate]),
        safeQuery(
            cleanSearch
                ? `
                    SELECT
                        u.id,
                        u.full_name,
                        u.email,
                        u.gender,
                        u.is_verified,
                        COUNT(*)::int AS total_actions,
                        COUNT(DISTINCT ge.event_name)::int AS distinct_features,
                        MAX(ge.created_at) AS last_active_at,
                        ARRAY_AGG(DISTINCT REPLACE(ge.event_name, 'feature:', '')) AS features_used,
                        BOOL_OR(LOWER(COALESCE(ge.metadata->>'platform', '')) = 'android') AS used_android
                    FROM growth_events ge
                    INNER JOIN users u ON u.id = ge.user_id
                    WHERE ge.event_name LIKE 'feature:%'
                      AND ge.created_at >= $1
                      AND (u.full_name ILIKE $2 OR u.email ILIKE $2)
                    GROUP BY u.id, u.full_name, u.email, u.gender, u.is_verified
                    ORDER BY distinct_features DESC, total_actions DESC, last_active_at DESC
                    LIMIT 25;
                `
                : `
                    SELECT
                        u.id,
                        u.full_name,
                        u.email,
                        u.gender,
                        u.is_verified,
                        COUNT(*)::int AS total_actions,
                        COUNT(DISTINCT ge.event_name)::int AS distinct_features,
                        MAX(ge.created_at) AS last_active_at,
                        ARRAY_AGG(DISTINCT REPLACE(ge.event_name, 'feature:', '')) AS features_used,
                        BOOL_OR(LOWER(COALESCE(ge.metadata->>'platform', '')) = 'android') AS used_android
                    FROM growth_events ge
                    INNER JOIN users u ON u.id = ge.user_id
                    WHERE ge.event_name LIKE 'feature:%'
                      AND ge.created_at >= $1
                    GROUP BY u.id, u.full_name, u.email, u.gender, u.is_verified
                    ORDER BY distinct_features DESC, total_actions DESC, last_active_at DESC
                    LIMIT 25;
                `,
            cleanSearch ? [startDate, `%${cleanSearch}%`] : [startDate]
        )
    ]);

    const activeUsersInPeriod = Math.max(
        Number(activeCohortRows[0]?.active_users || 0),
        1
    );

    const actionsByFeature = new Map<string, Array<{ action: string; count: number }>>();
    for (const row of actionRows) {
        const key = normalizeFeatureKey(row?.event_name);
        if (!key) continue;
        const list = actionsByFeature.get(key) || [];
        if (list.length < 4) {
            list.push({ action: String(row.action_name || 'use'), count: Number(row.hits || 0) });
        }
        actionsByFeature.set(key, list);
    }

    const trackedByKey = new Map<FeatureKey, any>();
    for (const row of featureRows) {
        const key = normalizeFeatureKey(row?.event_name);
        if (!key) continue;
        trackedByKey.set(key, row);
    }

    const dbBaselineMap = new Map<FeatureKey, { total: number; users: number }>([
        ['chat_messaging', { total: Number(baselineMsgRows[0]?.total || 0), users: Number(baselineMsgRows[0]?.users || 0) }],
        ['match_request', { total: Number(baselineReqRows[0]?.total || 0), users: Number(baselineReqRows[0]?.users || 0) }],
        ['audio_video_calls', { total: Number(baselineCallRows[0]?.total || 0), users: Number(baselineCallRows[0]?.users || 0) }],
        ['games', { total: Number(baselineGameRows[0]?.total || 0), users: Number(baselineGameRows[0]?.users || 0) }],
        ['selfie_verification', { total: Number(baselineVerifyRows[0]?.total || 0), users: Number(baselineVerifyRows[0]?.users || 0) }],
        ['gifts', { total: Number(baselineGiftRows[0]?.total || 0), users: Number(baselineGiftRows[0]?.users || 0) }]
    ]);

    const features: FeatureUsageItem[] = FEATURE_CATALOG.map(def => {
        const tracked = trackedByKey.get(def.key);
        const baseline = dbBaselineMap.get(def.key);
        const totalEvents = Math.max(Number(tracked?.total_events || 0), baseline?.total || 0);
        const uniqueUsers = Math.max(Number(tracked?.unique_users || 0), baseline?.users || 0);
        const denominator = Math.max(activeUsersInPeriod, uniqueUsers, 1);
        const adoptionRate = Number(((uniqueUsers / denominator) * 100).toFixed(1));
        const healthStatus: FeatureUsageItem['healthStatus'] =
            uniqueUsers === 0
                ? 'No Tracked Activity'
                : adoptionRate >= 25
                    ? 'Strong'
                    : adoptionRate >= 8
                        ? 'Moderate'
                        : 'Underused';

        return {
            key: def.key,
            label: def.label,
            category: def.category,
            description: def.description,
            totalEvents,
            uniqueUsers,
            adoptionRate,
            femaleUsers: Number(tracked?.female_users || 0),
            maleUsers: Number(tracked?.male_users || 0),
            androidUsers: Number(tracked?.android_users || 0),
            webUsers: Number(tracked?.web_users || 0),
            lastUsedAt: tracked?.last_used_at ? new Date(tracked.last_used_at).toISOString() : null,
            topActions: actionsByFeature.get(def.key) || [],
            healthStatus
        };
    }).sort((a, b) => (b.uniqueUsers - a.uniqueUsers) || (b.totalEvents - a.totalEvents));

    const featureByKey = new Map(features.map(f => [f.key, f]));
    const totalFeatureEvents = features.reduce((sum, f) => sum + f.totalEvents, 0);
    const activeFeatureUsers = engagedUserRows.length > 0
        ? Math.max(engagedUserRows.length, ...features.map(f => f.uniqueUsers))
        : Math.max(0, ...features.map(f => f.uniqueUsers));

    // Build data-driven Improvement Insights answering "where to improve"
    const improvements: ImprovementInsight[] = [];

    const photoRate = totalUsers > 0 ? Math.round((usersWithPhotos / totalUsers) * 100) : 0;
    if (totalUsers > 0 && photoRate < 70) {
        improvements.push({
            id: 'photo_onboarding_dropoff',
            severity: 'high',
            area: 'Profile & Photo Onboarding',
            metric: `${photoRate}% have real photos`,
            finding: `${Math.max(0, totalUsers - usersWithPhotos)} of ${totalUsers} users still have placeholder or missing profile photos.`,
            recommendation: 'Prompt users right on the Home screen and before sending Waves to upload 1 clear photo for 3x match visibility.'
        });
    }

    const reqUsers = featureByKey.get('match_request')?.uniqueUsers || 0;
    const chatUsers = featureByKey.get('chat_messaging')?.uniqueUsers || 0;
    if (reqUsers >= 3 && chatUsers < Math.round(reqUsers * 0.4)) {
        const convPct = Math.round((chatUsers / Math.max(reqUsers, 1)) * 100);
        improvements.push({
            id: 'request_to_chat_gap',
            severity: 'high',
            area: 'Requests → Chat Conversion',
            metric: `${convPct}% request-to-chat ratio`,
            finding: `${reqUsers} users sent requests/likes, while only ${chatUsers} started chatting.`,
            recommendation: 'Surface pending acceptance alerts and one-tap AI Icebreakers immediately when a match accepts or waves back.'
        });
    }

    const totalSearches = Number(searchQualityRows[0]?.total_searches || 0);
    const zeroSearches = Number(searchQualityRows[0]?.zero_result_searches || 0);
    if (totalSearches >= 5 && (zeroSearches / totalSearches) >= 0.2) {
        const zeroPct = Math.round((zeroSearches / totalSearches) * 100);
        improvements.push({
            id: 'search_zero_results',
            severity: 'medium',
            area: 'AI Match Search Quality',
            metric: `${zeroPct}% zero-result searches`,
            finding: `${zeroSearches} out of ${totalSearches} AI searches returned no matches.`,
            recommendation: 'Inspect common search keywords/filters and relax strict location or caste filters automatically with nearby suggestions.'
        });
    }

    const verifyUsers = featureByKey.get('selfie_verification')?.uniqueUsers || 0;
    if (activeUsersInPeriod >= 5 && (verifyUsers / activeUsersInPeriod) < 0.2) {
        const verifyPct = Math.round((verifyUsers / activeUsersInPeriod) * 100);
        improvements.push({
            id: 'low_selfie_verification',
            severity: 'medium',
            area: 'Trust & Selfie Verification',
            metric: `${verifyPct}% active users verified`,
            finding: 'Low share of active members are submitting Selfie Verification for the Blue Badge.',
            recommendation: 'Highlight Selfie Verification benefits (priority in Live Radar and higher female reply rates) after first match view.'
        });
    }

    const underusedDiscovery = features
        .filter(f => f.healthStatus === 'Underused' || f.healthStatus === 'No Tracked Activity')
        .filter(f => ['kundli_astrology', 'nearby_map', 'speed_dating', 'blind_chat', 'love_guru', 'instants', 'games'].includes(f.key))
        .slice(0, 3);
    if (underusedDiscovery.length > 0) {
        improvements.push({
            id: 'underused_differentiators',
            severity: 'opportunity',
            area: 'Under-Discovered Features',
            metric: `${underusedDiscovery.length} low-adoption features`,
            finding: `${underusedDiscovery.map(u => `${u.label} (${u.adoptionRate}%)`).join(', ')} have low discovery among active users.`,
            recommendation: 'Promote these features contextually inside match cards and empty states rather than keeping them tucked inside secondary tabs.'
        });
    }

    const dropOffTotal = dropOffRows.reduce((sum, r) => sum + Number(r.hits || 0), 0);
    if (dropOffTotal > 0) {
        improvements.push({
            id: 'client_dropoff_signals',
            severity: 'medium',
            area: 'Drop-Off & Render Telemetry',
            metric: `${dropOffTotal} friction signals`,
            finding: `${dropOffTotal} drop-off or image-load failure events were logged in this period.`,
            recommendation: 'Review the Image & Drop-Off Analytics tab and check recent low-rated feedback categories.'
        });
    }

    if (lowFeedbackRows.length > 0) {
        const topPain = lowFeedbackRows[0];
        improvements.push({
            id: 'feedback_pain_point',
            severity: 'high',
            area: `User Feedback: ${String(topPain.category).replace(/_/g, ' ')}`,
            metric: `${topPain.low_count} low ratings (≤ 3★)`,
            finding: `Users reported ${topPain.low_count} sub-4★ ratings under "${String(topPain.category).replace(/_/g, ' ')}".`,
            recommendation: 'Prioritize fixes in this feedback category and read the latest user comments below.'
        });
    }

    const topFeature = features[0];
    if (topFeature && topFeature.uniqueUsers > 0) {
        improvements.push({
            id: 'top_performing_feature',
            severity: 'strength',
            area: `Top Feature: ${topFeature.label}`,
            metric: `${topFeature.adoptionRate}% adoption`,
            finding: `${topFeature.uniqueUsers} users generated ${topFeature.totalEvents} events in ${topFeature.label}.`,
            recommendation: 'Use this high-traffic touchpoint to cross-link lower-adoption features like Kundli, Live Radar Waves, and Selfie Verification.'
        });
    }

    const engagedUsers: EngagedUserSummary[] = engagedUserRows.map(r => ({
        id: String(r.id),
        name: r.full_name || 'Member',
        email: r.email || null,
        gender: r.gender || null,
        isVerified: Boolean(r.is_verified),
        totalActions: Number(r.total_actions || 0),
        distinctFeatures: Number(r.distinct_features || 0),
        featuresUsed: Array.isArray(r.features_used)
            ? r.features_used.map((k: string) => FEATURE_MAP.get(k as FeatureKey)?.label || k)
            : [],
        usedAndroid: Boolean(r.used_android),
        lastActiveAt: r.last_active_at ? new Date(r.last_active_at).toISOString() : null
    }));

    return {
        success: true,
        range,
        summary: {
            totalUsers,
            activeUsersInPeriod,
            totalFeatureEvents,
            activeFeatureUsers,
            trackedFeaturesCount: features.filter(f => f.totalEvents > 0).length,
            totalCatalogFeatures: FEATURE_CATALOG.length,
            photoUploadRate: photoRate
        },
        features,
        improvements,
        engagedUsers
    };
}

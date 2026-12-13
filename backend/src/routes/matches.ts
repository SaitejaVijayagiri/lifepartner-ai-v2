
import express from 'express';
import { prisma } from '../prisma';
import { Prisma } from '@prisma/client';
import { authenticateToken } from '../middleware/auth';
import { trackGrowthEvent } from '../services/growthAnalytics';
import { trackFeatureActivity } from '../services/featureAnalytics';
import { AstrologyService } from '../services/astrology';
import { isUserOnline, getOnlineUserIds, getOnlineUserIdsAsync } from '../socket';
import { sanitizePhotoUrl, extractPhotosList, isPhotoPrivacyShieldEnabled, redactStoriesIfBlurred, getBlockedUserIdSet, getConnectedUserIdSet, areUsersConnected, resolveMatchStatus } from '../utils/photoUrl';
import { getApprovedVerificationUserIds, hasMetadataIdVerification, isUserIdVerified } from '../utils/idVerification';
import { parseValidTimestamp, resolveLatestActivityAt, isWithinHours, touchUserLastActive } from '../utils/activity';
import { PROFESSION_SYNONYMS, EDUCATION_SYNONYMS } from '../utils/searchSynonyms';
import { mergeStoriesHelper, calculateProfileCompleteness } from './profile';
import { AIMatchEngine } from '../services/aiMatchEngine';
import { onCacheInvalidation, publishCacheInvalidation } from '../services/redisClient';

const router = express.Router();
const astrologyService = new AstrologyService();

// Simple LRU Cache to prevent memory leaks under high concurrent load
class LRUCache<K, V> {
    private max: number;
    private cache: Map<K, V>;

    constructor(max = 500) {
        this.max = max;
        this.cache = new Map();
    }

    get(key: K): V | undefined {
        const item = this.cache.get(key);
        if (item) {
            this.cache.delete(key);
            this.cache.set(key, item); // Move to newest
        }
        return item;
    }

    set(key: K, val: V) {
        if (this.cache.has(key)) {
            this.cache.delete(key);
        } else if (this.cache.size >= this.max) {
            this.cache.delete(this.cache.keys().next().value!); // Evict oldest
        }
        this.cache.set(key, val);
    }

    delete(key: K, broadcast = true) {
        const deleted = this.cache.delete(key);
        if (broadcast && typeof key === 'string') {
            publishCacheInvalidation({ target: 'match', op: 'delete', key });
        }
        return deleted;
    }

    deletePrefix(prefix: string, broadcast = true) {
        for (const key of Array.from(this.cache.keys())) {
            if (typeof key === 'string' && key.startsWith(prefix)) {
                this.cache.delete(key as unknown as K);
            }
        }
        if (broadcast) {
            publishCacheInvalidation({ target: 'match', op: 'prefix', key: prefix });
        }
    }

    clear(broadcast = true) {
        this.cache.clear();
        if (broadcast) {
            publishCacheInvalidation({ target: 'match', op: 'clear' });
        }
    }
}

// In-memory match cache: userId -> { data, expiresAt } (Max 1000 entries, LRU-evicted)
export const matchCache = new LRUCache<string, { data: any; expiresAt: number }>(1000);

/**
 * Invalidates all cached recommendation and daily AI soulmate entries for a user.
 */
export const invalidateUserMatchCache = (userId?: string | null) => {
    if (!userId) return;
    matchCache.deletePrefix(`${userId}_`);
    matchCache.deletePrefix(`ai_soulmate_${userId}_`);
};

onCacheInvalidation((msg) => {
    if (msg.target !== 'match') return;
    if (msg.op === 'delete' && msg.key) matchCache.delete(msg.key, false);
    else if (msg.op === 'prefix' && msg.key) matchCache.deletePrefix(msg.key, false);
    else if (msg.op === 'clear') matchCache.clear(false);
});
const MATCH_CACHE_TTL = 5 * 60 * 1000; // 5 minutes (increased for better scaling)

// Helper: Sanitize avatar_url — imported from shared utility
// (Previously duplicated here, profile.ts, and interactions.ts)
const BACKEND_URL = process.env.BACKEND_URL || 'https://lifepartner-backend-295663053086.asia-south1.run.app';

/**
 * Returns true only when a user has a proper, face-validated profile photo:
 *   - A real https URL (Supabase storage, proxied or direct)
 * Returns false for:
 *   - null / undefined (never uploaded)
 *   - DiceBear avatar (auto-generated placeholder)
 *   - base64 data URI (Supabase upload failed — photo stored as fallback, no face guarantee)
 */
const hasValidPhoto = (avatarUrl: string | null | undefined): boolean => {
    if (!avatarUrl || typeof avatarUrl !== 'string') return false;
    if (avatarUrl.includes('dicebear')) return false;
    if (avatarUrl.startsWith('data:image')) return true;
    return avatarUrl.startsWith('http') || avatarUrl.startsWith('/');
};

/**
 * Calculates candidate photo tier for top ranking in matches and search:
 * - Tier 3: 3 or more photos uploaded (Top priority)
 * - Tier 2: 2 photos uploaded (High priority)
 * - Tier 1: 1 photo uploaded (Standard priority)
 * - Tier 0: No photos uploaded (Deprioritized)
 */
export const getPhotoTier = (m: any): number => {
    const photosList = Array.isArray(m?.photos) ? m.photos : [];
    const validCount = photosList.filter((p: any) => typeof p === 'string' && hasValidPhoto(p)).length;
    const hasSingle = Boolean(
        m?.hasValidPhoto || 
        hasValidPhoto(m?.photoUrl) || 
        hasValidPhoto(m?.avatar_url)
    );
    const count = Math.max(m?.photoCount || 0, validCount, hasSingle ? 1 : 0);
    if (count >= 3) return 3; // Tier 3: 3+ photos (Top priority)
    if (count === 2) return 2; // Tier 2: 2 photos (High priority)
    if (count === 1) return 1; // Tier 1: 1 photo (Standard priority)
    return 0; // Tier 0: No photos (Bottom priority)
};

/**
 * Accurately resolves the viewer's canonical gender ('male' | 'female').
 * Prioritizes users.gender -> profiles.metadata.gender -> partnerPreferences.gender / looking_for -> default 'male'.
 */
export function resolveViewerGender(user?: { gender?: string | null } | null, meta?: any): 'male' | 'female' {
    const rawUserGender = String(user?.gender || '').trim().toLowerCase();
    const rawMetaGender = String(meta?.gender || '').trim().toLowerCase();
    const candidate = rawUserGender || rawMetaGender;

    if (candidate === 'female' || candidate === 'woman' || candidate === 'women' || candidate === 'f') {
        return 'female';
    }
    if (candidate === 'male' || candidate === 'man' || candidate === 'men' || candidate === 'm') {
        return 'male';
    }

    // Infer from partner preferences if user's own gender is unset
    const lookingFor = String(meta?.partnerPreferences?.gender || meta?.looking_for || '').trim().toLowerCase();
    if (lookingFor.includes('female') || lookingFor.includes('bride') || lookingFor.includes('girl') || lookingFor.includes('women')) {
        return 'male'; // Seeking females, so viewer is treated as male
    }
    if (lookingFor.includes('male') || lookingFor.includes('groom') || lookingFor.includes('boy') || lookingFor.includes('men')) {
        return 'female'; // Seeking males, so viewer is treated as female
    }

    return 'male'; // Safe platform default
}

/**
 * Asserts whether a candidate profile strictly matches the target gender.
 * E.g. When targetGender is 'female', candidate MUST be female and MUST NOT be male in either column or metadata.
 */
export function isCandidateOfTargetGender(candidate: any, targetGender: 'male' | 'female'): boolean {
    const meta = (candidate?.profiles?.metadata as any) || candidate?.metadata || {};
    const cGen = String(candidate?.gender || '').trim().toLowerCase();
    const mGen = String(meta?.gender || '').trim().toLowerCase();

    if (targetGender === 'female') {
        // Absolutely reject any candidate where column or meta indicates male
        if (cGen === 'male' || cGen === 'man' || cGen === 'men' || cGen === 'm') return false;
        if (mGen === 'male' || mGen === 'man' || mGen === 'men' || mGen === 'm') return false;
        // Must match female
        return cGen === 'female' || cGen === 'woman' || cGen === 'women' || cGen === 'f' || mGen === 'female' || mGen === 'woman' || mGen === 'women';
    } else {
        // Absolutely reject any candidate where column or meta indicates female
        if (cGen === 'female' || cGen === 'woman' || cGen === 'women' || cGen === 'f') return false;
        if (mGen === 'female' || mGen === 'woman' || mGen === 'women' || mGen === 'f') return false;
        // Must match male
        return cGen === 'male' || cGen === 'man' || cGen === 'men' || cGen === 'm' || mGen === 'male' || mGen === 'man' || mGen === 'men';
    }
}


// Middleware duplications because I'm lazy to make a shared middleware file right now
// FIXED: Using imported getUserId

// Helper: Smart Narrative (Shared)
const generateSmartSummary = (score: number, reasons: string[], meta: any, bio: string, p1: any, p2: any) => {
    let narrative = "";
    const p1Meta = (p1.profiles?.metadata as any) || {};

    // 1. Hook based on Score
    if (score >= 95) narrative = "🌟 **Perfect Match!** You align on almost every level. ";
    else if (score >= 85) narrative = "✨ **Exceptional Compatibility.** A rare find! ";
    else if (score >= 75) narrative = "❤️ **Great Match.** Strong potential here. ";
    else narrative = "👍 **Worth Exploring.** Interesting overlap. ";

    // 2. Detailed Attribute Analysis
    const points: string[] = [];

    // Career & Education
    if (reasons.includes("Career Match")) points.push("You share similar professional fields.");
    const edu1 = p1Meta.career?.educationLevel || "";
    const edu2 = meta.career?.educationLevel || "";
    if (edu1 && edu2 && edu1 === edu2) points.push(`Both are ${edu1} graduates.`);

    // Cultural (Religion/Caste/Gothra)
    if (reasons.includes("Same Religion")) {
        let cultStr = "Shared cultural background";
        if (reasons.includes("Same Caste")) cultStr += " and community";
        if (p1Meta.religion?.gothra && meta.religion?.gothra && p1Meta.religion.gothra !== meta.religion.gothra) cultStr += " (Gothra compatible)";
        points.push(cultStr + ".");
    }

    // Lifestyle & Diet
    if (p1Meta.lifestyle?.diet && meta.lifestyle?.diet && p1Meta.lifestyle.diet === meta.lifestyle.diet) {
        points.push(`Your ${meta.lifestyle.diet} lifestyle choices align.`);
    }

    // Location
    if (p1.city && p2.city && p1.city === p2.city) points.push(`You both live in ${p1.city}.`);
    else if (p1.location_name && p2.location_name && p1.location_name === p2.location_name) points.push("You are in the same location.");

    // Age & Height
    const ageDiff = Math.abs(p1.age - p2.age);
    if (ageDiff <= 3) points.push("You are in a similar age group.");

    // Family Values
    const val1 = p1Meta.family?.values || "";
    const val2 = meta.family?.values || "";
    if (val1 && val2 && val1 === val2) points.push(`Both value ${val1} family traditions.`);

    // 3. Assemble Narrative
    // Pick top 3 most relevant points to avoid overwhelming text
    if (points.length > 0) {
        narrative += points.slice(0, 3).join(" ");
    }

    // 4. Personality / Bio Fallback
    if (narrative.length < 80 && bio) {
        const bioSnippet = bio.substring(0, 60).trim();
        if (bioSnippet) narrative += ` "${bioSnippet}..."`;
    }

    return narrative;
};

// Map Users Route: Returns ALL users with coordinates for the Live Map
router.get('/map-users', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;

        // Get current user's gender and profile metadata to filter opposite gender strictly
        const me = await prisma.users.findUnique({
            where: { id: userId },
            select: { gender: true, profiles: { select: { metadata: true } } }
        });
        touchUserLastActive(prisma, userId, { existingProfile: me?.profiles });
        trackFeatureActivity('live_radar', { userId, req, action: 'view_radar', throttleMs: 10 * 60_000 }).catch(() => {});

        const meMeta = (me?.profiles?.metadata as any) || {};
        const myGender = resolveViewerGender(me, meMeta);
        const targetGender = myGender === 'female' ? 'male' : 'female';

        // SECURITY FIX: Use parameterized $queryRaw to prevent SQL injection.
        let usersWithCoords: any[];

        if (targetGender === 'female') {
            usersWithCoords = await prisma.$queryRaw<any[]>`
                SELECT 
                    u.id, u.full_name, u.age, u.gender, u.avatar_url,
                    u.city, u.state, u.location_name,
                    (p.metadata->'location'->>'lat')::float AS lat,
                    (p.metadata->'location'->>'lng')::float AS lng,
                    p.metadata->'career'->>'profession' AS profession,
                    p.metadata->>'photo_privacy' AS photo_privacy,
                    p.metadata->>'photoPrivacy' AS photo_privacy_alt
                FROM users u
                LEFT JOIN profiles p ON u.id = p.user_id
                WHERE u.id != ${userId}::uuid
                  AND u.is_verified = true
                  AND u.is_banned = false
                  AND (u.is_deactivated = false OR u.is_deactivated IS NULL OR (u.deactivated_until IS NOT NULL AND u.deactivated_until < NOW()))
                  AND NOT EXISTS (
                    SELECT 1 FROM blocks b
                    WHERE (b.blocker_id = ${userId}::uuid AND b.blocked_id = u.id)
                       OR (b.blocker_id = u.id AND b.blocked_id = ${userId}::uuid)
                  )
                  AND LOWER(TRIM(u.gender)) IN ('female', 'woman', 'women', 'f')
                  AND (p.metadata->'location'->>'lat') IS NOT NULL
                  AND (p.metadata->'location'->>'lat') != ''
                  AND (p.metadata->'location'->>'lng') IS NOT NULL
                  AND (p.metadata->'location'->>'lng') != ''
                  AND COALESCE(p.metadata->'location'->>'live_enabled', 'true') != 'false'
                LIMIT 500
            `;
        } else {
            usersWithCoords = await prisma.$queryRaw<any[]>`
                SELECT 
                    u.id, u.full_name, u.age, u.gender, u.avatar_url,
                    u.city, u.state, u.location_name,
                    (p.metadata->'location'->>'lat')::float AS lat,
                    (p.metadata->'location'->>'lng')::float AS lng,
                    p.metadata->'career'->>'profession' AS profession,
                    p.metadata->>'photo_privacy' AS photo_privacy,
                    p.metadata->>'photoPrivacy' AS photo_privacy_alt
                FROM users u
                LEFT JOIN profiles p ON u.id = p.user_id
                WHERE u.id != ${userId}::uuid
                  AND u.is_verified = true
                  AND u.is_banned = false
                  AND (u.is_deactivated = false OR u.is_deactivated IS NULL OR (u.deactivated_until IS NOT NULL AND u.deactivated_until < NOW()))
                  AND NOT EXISTS (
                    SELECT 1 FROM blocks b
                    WHERE (b.blocker_id = ${userId}::uuid AND b.blocked_id = u.id)
                       OR (b.blocker_id = u.id AND b.blocked_id = ${userId}::uuid)
                  )
                  AND LOWER(TRIM(u.gender)) IN ('male', 'man', 'men', 'm')
                  AND (p.metadata->'location'->>'lat') IS NOT NULL
                  AND (p.metadata->'location'->>'lat') != ''
                  AND (p.metadata->'location'->>'lng') IS NOT NULL
                  AND (p.metadata->'location'->>'lng') != ''
                  AND COALESCE(p.metadata->'location'->>'live_enabled', 'true') != 'false'
                LIMIT 500
            `;
        }

        const connectedIds = await getConnectedUserIdSet(prisma, userId);
        const strictlyFilteredUsers = usersWithCoords.filter(u => isCandidateOfTargetGender(u, targetGender));

        const profiles = strictlyFilteredUsers.map(u => {
            const resolvedPrivacy = u.photo_privacy || u.photo_privacy_alt || 'public';
            const isBlurred = isPhotoPrivacyShieldEnabled({ photo_privacy: u.photo_privacy, photoPrivacy: u.photo_privacy_alt }) && !connectedIds.has(u.id);
            return {
                id: u.id,
                name: u.full_name,
                age: u.age,
                gender: u.gender,
                photoUrl: isBlurred ? '/avatar-fallback.svg' : sanitizePhotoUrl(u.avatar_url, u.full_name || u.id),
                photo_privacy: resolvedPrivacy,
                isBlurred,
                location: [u.city, u.state].filter(Boolean).join(', ') || u.location_name || 'Global',
                location_data: {
                    lat: u.lat,
                    lng: u.lng,
                    city: u.city || '',
                    state: u.state || ''
                },
                role: u.profession || 'Member',
                isOnline: isUserOnline(u.id)
            };
        });

        trackFeatureActivity('nearby_map', { userId, req, action: 'load_map_users', throttleMs: 5 * 60_000 }).catch(() => {});
        res.json({ profiles });
    } catch (e) {
        console.error('Map Users Error', e);
        res.status(500).json({ error: 'Failed to fetch map users' });
    }
});

// Public Preview Route (SEO)
router.get('/public-preview', async (req: any, res) => {

    try {
        const { category, value } = req.query;
        if (!category || !value) return res.json({ matches: [] });

        let where: any = {
            avatar_url: { not: null },
            is_verified: true,
            is_banned: false,
            AND: [{ OR: [{ is_deactivated: false }, { deactivated_until: { lte: new Date() } }] }]
        };

        const val = value.toString();
        const lowerCat = category.toString().toLowerCase();
        const lowerVal = val.toLowerCase();
        const explicitGender = req.query.gender?.toString().toLowerCase();

        const isSeekingFemale = lowerCat === 'brides' || lowerCat === 'girls' || lowerCat === 'women' || lowerVal === 'brides' || lowerVal === 'girls' || lowerVal === 'women' || explicitGender === 'female';
        const isSeekingMale = lowerCat === 'grooms' || lowerCat === 'boys' || lowerCat === 'men' || lowerVal === 'grooms' || lowerVal === 'boys' || lowerVal === 'men' || explicitGender === 'male';

        if (isSeekingFemale) {
            where.gender = { in: ['Female', 'female', 'FEMALE', 'woman', 'women'] };
        } else if (isSeekingMale) {
            where.gender = { in: ['Male', 'male', 'MALE', 'man', 'men'] };
        }

        if (category === 'location') {
            const locPatterns = getCountrySearchPatterns(val);
            const orConditions: any[] = [
                { location_name: { contains: val, mode: 'insensitive' } },
                { city: { contains: val, mode: 'insensitive' } },
                { state: { contains: val, mode: 'insensitive' } }
            ];
            for (const pat of locPatterns) {
                const cleanPat = pat.replace(/%/g, '').trim();
                if (cleanPat) {
                    orConditions.push({ location_name: { contains: cleanPat, mode: 'insensitive' } });
                    orConditions.push({ city: { contains: cleanPat, mode: 'insensitive' } });
                    orConditions.push({ state: { contains: cleanPat, mode: 'insensitive' } });
                }
            }
            where = {
                ...where,
                OR: orConditions
            };
        } else if (category === 'community') {
            // JSON deeply nested check
            // path: ['religion', 'caste']
            // Using simpler approach if JSON filtering is flaky: Just ignore deep JSON for preview? 
            // Or use raw query if strictly needed. 
            // Let's try to stick to Prisma.
            /*
              where: {
                  profiles: {
                      metadata: {
                          path: ['religion', 'caste'],
                          string_contains: val
                      }
                  }
              }
            */
            // NOTE: "string_contains" is not standard Prisma syntax for JSON.
            // Standard is `equals` or `array_contains`. 
            // PostgreSQL JSONB supports `contains` (@>) but for partial objects.
            // Filter: { profiles: { metadata: { religion: { caste: val } } } } (Exact match)
            // Case insensitive deep JSON match is NOT supported by Prisma natively easily.

            // DECISION: For 'public-preview', exact match on JSON is okay, or partial via `contains`.
            // But partial text match in JSON value via Prisma is hard.
            // I will use `prisma.$queryRaw` for this SPECIFIC route if needed, OR simplify to basic fields.

            // Actually, simplest is to select * and filter in JS for small sets (LIMIT 8).
            // NO, that scans table.

            // Let's use Prisma for core columns and simple JSON matches.
        } else if (category === 'profession') {
            // where: { profiles: { metadata: { path: ['career', 'profession'], equals: val } } } 
        } else {
            where.OR = [
                { full_name: { contains: val, mode: 'insensitive' } },
                { location_name: { contains: val, mode: 'insensitive' } }
            ];
        }

        /* 
           Simpler Approach for Migration Phase:
           Use `findMany` with `take: 8`.
           If filtering JSON is complex, we might skip JSON filtering for "Preview" or do robust implementation later.
           The original RAW SQL did `p.metadata->'religion'->>'caste' ILIKE`.
           
           I will reimplement using standard Prisma where possible, but for complex JSON ilike, raw query is actually safer/better.
           Wait, user wants to Migrate TO Prisma. 
           `prisma.$queryRaw` IS Prisma.
        */

        // Let's replicate the exact logic using `findMany` where easy, and accept exact match for JSON constraints if sensitive.
        // Actually, `category` filtering is quite loose.

        const matchesDB = await prisma.users.findMany({
            where: where, // Simplification: we might miss deep JSON partial matches
            take: 8,
            select: {
                id: true,
                full_name: true,
                age: true,
                gender: true,
                location_name: true,
                city: true,
                district: true,
                state: true,
                avatar_url: true,
                profiles: {
                    select: { metadata: true, photos: true }
                }
            }
            // orderBy: random? Prisma doesn't support random().
        });

        // Strictly exclude opposite gender if a specific category/gender was requested
        const strictlyFiltered = matchesDB.filter(row => {
            if (isSeekingFemale) return isCandidateOfTargetGender(row, 'female');
            if (isSeekingMale) return isCandidateOfTargetGender(row, 'male');
            return true;
        });

        // Randomize in JS
        const shuffled = strictlyFiltered.sort(() => 0.5 - Math.random());

        const matches = shuffled.map(row => {
            const meta = (row.profiles?.metadata as any) || {};
            const isShielded = isPhotoPrivacyShieldEnabled(meta);
            return {
                id: row.id,
                name: (row.full_name || "").split(' ')[0] + '...', // Privacy
                age: row.age,
                gender: row.gender || meta.gender || (isSeekingFemale ? 'Female' : 'Male'),
                location: (() => {
                    const loc = meta.location;
                    const isObj = loc && typeof loc === 'object';
                    const mCity = isObj ? loc.city : (typeof loc === 'string' ? loc : "");
                    const mDistrict = isObj ? loc.district : "";
                    const mState = isObj ? loc.state : "";
                    const mCountry = isObj ? loc.country : "";
                    const rowCity = row.city || row.location_name;

                    const city = mCity || rowCity;
                    const district = mDistrict || row.district;
                    const state = mState || row.state;

                    const rawParts = [city, district, state, mCountry].filter(p => p && p !== "Unknown" && p !== "null");
                    const parts = Array.from(new Set(rawParts));

                    let locStr = parts.length > 0 ? parts.join(", ") : "Global";
                    return locStr;
                })(),
                location_data: meta.location || null,
                role: meta.career?.profession || "Member",
                profession: meta.career?.profession || "Member",
                managed_by: meta.managed_by || meta.managedBy || 'Self',
                photos: isShielded ? [] : extractPhotosList(row.profiles, meta, row.avatar_url).map((url: string) => sanitizePhotoUrl(url, row.full_name || row.id)),
                photoUrl: isShielded ? null : sanitizePhotoUrl(row.avatar_url, row.full_name || row.id),
                photo_privacy: isShielded ? 'blurred_until_accept' : 'public',
                isBlurred: isShielded,
                blur: true
            };
        });

        res.json({ matches });
    } catch (e) {
        console.error("Public Preview Error", e);
        res.status(500).json({ error: "Failed" });
    }
});

// Helper to build a consistent radar member payload for both onlineNow and activeTodayMembers
function formatRadarMemberPayload(
    u: any,
    viewerId: string,
    targetGender: 'male' | 'female',
    options: {
        isOnline: boolean;
        isConnected: boolean;
        isWaved: boolean;
        incomingInteractionId?: string | null;
        isIdVerified: boolean;
        latestActivityHint?: unknown;
    }
) {
    const meta = (u.profiles?.metadata as any) || {};
    const rawPhotoList = extractPhotosList(u.profiles, meta, u.avatar_url);
    const sanitizedPhotos = rawPhotoList
        .map((p: string) => sanitizePhotoUrl(p, u.full_name || u.id))
        .filter((p: string) => Boolean(p));
    const fallbackSingle = sanitizePhotoUrl(
        u.avatar_url || (u.profiles?.photos as any)?.[0] || meta.photos?.[0],
        u.full_name || u.id
    );
    const photo = sanitizedPhotos[0] || fallbackSingle;
    const finalPhotos = sanitizedPhotos.length > 0 ? sanitizedPhotos : (photo ? [photo] : []);
    const memberHasValidPhoto = finalPhotos.some((p: string) => hasValidPhoto(p)) || hasValidPhoto(photo);
    const shieldOn = isPhotoPrivacyShieldEnabled(meta);
    const isBlurred = shieldOn && !options.isConnected && u.id !== viewerId;
    const resolvedAge = u.age ?? (typeof meta.age === 'number' ? meta.age : parseInt(String(meta.age || ''), 10) || null);
    const resolvedLastSeenAt = resolveLatestActivityAt(
        meta.last_seen_at,
        meta.last_active_at,
        u.created_at,
        options.latestActivityHint,
        options.isOnline ? new Date() : null
    );

    return {
        id: u.id,
        name: u.full_name || 'Member',
        age: resolvedAge,
        gender: u.gender || meta.gender || (targetGender === 'female' ? 'Female' : 'Male'),
        isVerified: options.isIdVerified,
        photoUrl: isBlurred ? '/avatar-fallback.svg' : photo,
        avatar_url: isBlurred ? null : photo,
        photos: isBlurred ? [] : finalPhotos,
        hasValidPhoto: memberHasValidPhoto,
        location: [meta.location?.city || u.city, meta.location?.state || u.state].filter(Boolean).join(', ') || u.location_name || 'Global',
        role: meta.career?.profession || 'Member',
        profession: meta.career?.profession || 'Member',
        managed_by: meta.managed_by || meta.managedBy || 'Self',
        height: meta.height || '',
        maritalStatus: meta.maritalStatus || 'Single',
        isOnline: options.isOnline,
        isConnected: options.isConnected,
        isWaved: options.isWaved,
        match_status: options.isConnected
            ? 'connected'
            : options.isWaved
                ? 'pending'
                : options.incomingInteractionId
                    ? 'received_pending'
                    : null,
        incoming_interaction_id: (!options.isConnected && !options.isWaved && options.incomingInteractionId)
            ? options.incomingInteractionId
            : null,
        last_seen_at: resolvedLastSeenAt,
        created_at: u.created_at ? new Date(u.created_at).toISOString() : null,
        isNewToday: isWithinHours(u.created_at, 24),
        photo_privacy: meta.photo_privacy || meta.photoPrivacy || 'public',
        isBlurred
    };
}

// Live Online & Active Today Opposite-Gender Users endpoint (powers Live Radar)
router.get('/online-now', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const me = await prisma.users.findUnique({
            where: { id: userId },
            select: { gender: true, profiles: { select: { metadata: true } } }
        });
        touchUserLastActive(prisma, userId, { existingProfile: me?.profiles });
        trackFeatureActivity('live_radar', { userId, req, action: 'view_radar', throttleMs: 10 * 60_000 }).catch(() => {});
        const meMeta = (me?.profiles?.metadata as any) || {};
        const myGender = resolveViewerGender(me, meMeta);
        const targetGender: 'male' | 'female' = myGender === 'female' ? 'male' : 'female';

        const [rawOnlineIds, blockedIdSet] = await Promise.all([
            typeof getOnlineUserIdsAsync === 'function' ? getOnlineUserIdsAsync() : Promise.resolve(getOnlineUserIds()),
            getBlockedUserIdSet(prisma, userId)
        ]);

        const eligibleOnlineIds = (Array.isArray(rawOnlineIds) ? rawOnlineIds : [])
            .filter(id => id && id !== userId && !blockedIdSet.has(id))
            .slice(0, 120);

        const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
        const activityHintMap = new Map<string, number>();
        const recordHint = (id: unknown, ts: unknown) => {
            if (!id) return;
            const key = String(id);
            if (key === userId || blockedIdSet.has(key)) return;
            const parsed = parseValidTimestamp(ts);
            const ms = parsed ? parsed.getTime() : 0;
            if (ms > (activityHintMap.get(key) || 0)) {
                activityHintMap.set(key, ms);
            }
        };

        // Gather all users active or newly joined in the past 24h across signups, sessions, messages & interactions
        if (typeof (prisma as any).$queryRaw === 'function') {
            const [coreActivityRows, growthActivityRows] = await Promise.all([
                Promise.resolve(prisma.$queryRaw<any[]>`
                    WITH recent_activity AS (
                        SELECT u.id AS user_id, u.created_at AS activity_at
                        FROM users u
                        WHERE u.created_at >= ${cutoff24h}
                          AND u.id != ${userId}::uuid
                          AND u.is_verified = true
                          AND u.is_banned = false
                          AND (u.is_deactivated = false OR u.is_deactivated IS NULL OR (u.deactivated_until IS NOT NULL AND u.deactivated_until < NOW()))
                        UNION ALL
                        SELECT p.user_id, (p.metadata->>'last_seen_at')::timestamptz AS activity_at
                        FROM profiles p
                        WHERE p.user_id != ${userId}::uuid
                          AND (p.metadata->>'last_seen_at') ~ '^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])[T ]\\d{2}:\\d{2}:\\d{2}'
                          AND (p.metadata->>'last_seen_at')::timestamptz >= ${cutoff24h}
                        UNION ALL
                        SELECT p.user_id, (p.metadata->>'last_active_at')::timestamptz AS activity_at
                        FROM profiles p
                        WHERE p.user_id != ${userId}::uuid
                          AND (p.metadata->>'last_active_at') ~ '^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])[T ]\\d{2}:\\d{2}:\\d{2}'
                          AND (p.metadata->>'last_active_at')::timestamptz >= ${cutoff24h}
                        UNION ALL
                        SELECT m.sender_id AS user_id, m.created_at AS activity_at
                        FROM messages m
                        WHERE m.sender_id IS NOT NULL
                          AND m.created_at >= ${cutoff24h}
                          AND m.sender_id != ${userId}::uuid
                        UNION ALL
                        SELECT i.from_user_id AS user_id, i.created_at AS activity_at
                        FROM interactions i
                        WHERE i.from_user_id IS NOT NULL
                          AND i.created_at >= ${cutoff24h}
                          AND i.from_user_id != ${userId}::uuid
                    )
                    SELECT user_id, MAX(activity_at) AS latest_activity_at
                    FROM recent_activity
                    GROUP BY user_id
                    ORDER BY latest_activity_at DESC
                    LIMIT 500
                `).catch(() => []),
                (typeof (prisma as any).$queryRawUnsafe === 'function'
                    ? Promise.resolve(prisma.$queryRawUnsafe<any[]>(`
                        SELECT user_id, MAX(created_at) AS latest_activity_at
                        FROM growth_events
                        WHERE user_id IS NOT NULL
                          AND user_id != $1::uuid
                          AND created_at >= $2
                          AND event_name NOT IN ('image_load_failure', 'drop_off_detected')
                        GROUP BY user_id
                        ORDER BY latest_activity_at DESC
                        LIMIT 500
                    `, userId, cutoff24h)).catch(() => [])
                    : Promise.resolve([]))
            ]);
            for (const row of (Array.isArray(coreActivityRows) ? coreActivityRows : [])) {
                recordHint(row?.user_id, row?.latest_activity_at);
            }
            for (const row of (Array.isArray(growthActivityRows) ? growthActivityRows : [])) {
                recordHint(row?.user_id, row?.latest_activity_at);
            }
        }

        const radarUserSelect = {
            id: true,
            full_name: true,
            age: true,
            gender: true,
            avatar_url: true,
            city: true,
            state: true,
            location_name: true,
            created_at: true,
            profiles: {
                select: {
                    photos: true,
                    metadata: true,
                    updated_at: true
                }
            }
        };
        const activeUserWhereBase: any = {
            is_verified: true,
            is_banned: false,
            full_name: { not: null },
            AND: [
                { OR: [{ is_deactivated: false }, { is_deactivated: null }, { deactivated_until: { lt: new Date() } }] }
            ]
        };

        const activeCandidateIds = Array.from(activityHintMap.keys()).slice(0, 500);
        const onlineIdSet = new Set(eligibleOnlineIds);

        const [onlineUsersRaw, activeUsersRaw] = await Promise.all([
            eligibleOnlineIds.length > 0
                ? prisma.users.findMany({
                    where: { ...activeUserWhereBase, id: { in: eligibleOnlineIds } },
                    select: radarUserSelect
                })
                : Promise.resolve([]),
            activeCandidateIds.length > 0
                ? prisma.users.findMany({
                    where: { ...activeUserWhereBase, id: { in: activeCandidateIds } },
                    select: radarUserSelect
                })
                : prisma.users.findMany({
                    where: {
                        ...activeUserWhereBase,
                        id: { notIn: [userId, ...Array.from(blockedIdSet)] },
                        created_at: { gte: cutoff24h }
                    },
                    orderBy: { created_at: 'desc' },
                    take: 120,
                    select: radarUserSelect
                })
        ]);

        const isEligibleRadarCandidate = (u: any): boolean => {
            if (!u || !u.id || u.id === userId || blockedIdSet.has(u.id)) return false;
            if (!u.full_name || !String(u.full_name).trim()) return false;
            if (!isCandidateOfTargetGender(u, targetGender)) return false;
            const meta = (u.profiles?.metadata as any) || {};
            const ageVal = u.age ?? (typeof meta.age === 'number' ? meta.age : parseInt(String(meta.age || ''), 10));
            return Number.isFinite(ageVal) && ageVal >= 18;
        };

        const eligibleOnlineUsers = (Array.isArray(onlineUsersRaw) ? onlineUsersRaw : []).filter(isEligibleRadarCandidate);
        const eligibleActiveUsers = (Array.isArray(activeUsersRaw) ? activeUsersRaw : []).filter(u => {
            if (onlineIdSet.has(u.id)) return false;
            if (!isEligibleRadarCandidate(u)) return false;
            const meta = (u.profiles?.metadata as any) || {};
            const latestIso = resolveLatestActivityAt(
                meta.last_seen_at,
                meta.last_active_at,
                u.created_at,
                activityHintMap.get(u.id)
            );
            return isWithinHours(latestIso, 24);
        });

        const allRadarIds = Array.from(new Set([
            ...eligibleOnlineUsers.map(u => u.id),
            ...eligibleActiveUsers.map(u => u.id)
        ]));

        const [radarInteractions, approvedIds] = allRadarIds.length > 0
            ? await Promise.all([
                prisma.interactions.findMany({
                    where: {
                        type: 'REQUEST',
                        OR: [
                            { from_user_id: userId, to_user_id: { in: allRadarIds } },
                            { to_user_id: userId, from_user_id: { in: allRadarIds } }
                        ]
                    },
                    select: { id: true, from_user_id: true, to_user_id: true, status: true }
                }),
                getApprovedVerificationUserIds(allRadarIds)
            ])
            : [[], new Set<string>()];

        const connectedIds = new Set<string>();
        const pendingSentIds = new Set<string>();
        const pendingReceivedMap = new Map<string, string>();
        for (const conn of (Array.isArray(radarInteractions) ? radarInteractions : [])) {
            const partnerId = conn.from_user_id === userId ? conn.to_user_id : conn.from_user_id;
            if (!partnerId) continue;
            if (conn.status === 'accepted' || conn.status === 'connected') {
                connectedIds.add(partnerId);
            } else if (conn.status === 'pending') {
                if (conn.from_user_id === userId) {
                    pendingSentIds.add(partnerId);
                } else if (conn.to_user_id === userId && conn.id) {
                    pendingReceivedMap.set(partnerId, conn.id);
                }
            }
        }

        const buildMember = (u: any, isOnline: boolean) => {
            const meta = (u.profiles?.metadata as any) || {};
            const isConnected = connectedIds.has(u.id);
            const isWaved = pendingSentIds.has(u.id);
            return formatRadarMemberPayload(u, userId, targetGender, {
                isOnline,
                isConnected,
                isWaved,
                incomingInteractionId: (!isConnected && !isWaved) ? (pendingReceivedMap.get(u.id) || null) : null,
                isIdVerified: approvedIds.has(u.id) || hasMetadataIdVerification(meta),
                latestActivityHint: activityHintMap.get(u.id)
            });
        };

        const onlineMembers = eligibleOnlineUsers
            .map(u => buildMember(u, true))
            .sort((a, b) => Number(b.hasValidPhoto) - Number(a.hasValidPhoto));

        const sortedActiveToday = eligibleActiveUsers
            .map(u => buildMember(u, false))
            .sort((a, b) => {
                const tA = a.last_seen_at ? new Date(a.last_seen_at).getTime() : 0;
                const tB = b.last_seen_at ? new Date(b.last_seen_at).getTime() : 0;
                // Keep truly recent members first; break <60s ties in favor of profiles with real photos
                if (Math.abs(tB - tA) > 60_000) return tB - tA;
                if (a.hasValidPhoto !== b.hasValidPhoto) return Number(b.hasValidPhoto) - Number(a.hasValidPhoto);
                return tB - tA;
            });

        // Ensure newly joined profiles today are also surfaced even if many older members were active with photos
        const topActive = sortedActiveToday.slice(0, 30);
        const topIds = new Set(topActive.map(m => m.id));
        const extraNewToday = sortedActiveToday.filter(m => m.isNewToday && !topIds.has(m.id)).slice(0, 5);
        const activeTodayMembers = extraNewToday.length > 0
            ? [...topActive.slice(0, 30 - extraNewToday.length), ...extraNewToday]
            : topActive;

        res.json({ onlineMembers, activeTodayMembers });
    } catch (err) {
        console.error("Failed to fetch online members:", err);
        res.status(500).json({ error: "Failed to fetch online members" });
    }
});

// GET /matches/ai-perfect-match
// Calculates and surfaces Today's #1 Perfect Soulmate for the user using AIMatchEngine
// with deterministic daily rotation among the user's top-tier compatible candidates
router.get('/ai-perfect-match', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const todayDateStr = new Date().toISOString().slice(0, 10); // 'YYYY-MM-DD'
        const cacheKey = `ai_soulmate_${userId}_${todayDateStr}`;
        trackFeatureActivity('ai_spotlight', { userId, req, action: 'view_spotlight', throttleMs: 15 * 60_000 }).catch(() => {});

        const cached = matchCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now() && cached.data) {
            const cachedPayload = cached.data;
            return res.json({
                perfectMatch: {
                    ...cachedPayload,
                    isOnline: isUserOnline(cachedPayload.id)
                }
            });
        }

        const me = await prisma.users.findUnique({
            where: { id: userId },
            include: { profiles: true }
        });

        if (!me) return res.status(404).json({ error: "User not found" });

        const meMeta = (me.profiles?.metadata as any) || {};
        const myGender = resolveViewerGender(me, meMeta);
        const targetGender = myGender === 'female' ? 'male' : 'female';
        const targetGenderClause = targetGender === 'male' ? ['Male', 'male', 'MALE', 'man', 'men'] : ['Female', 'female', 'FEMALE', 'woman', 'women'];
        const blockedIds = await getBlockedUserIdSet(prisma, userId);

        // Fetch already-interacted / connected / pending request user IDs so we don't spotlight someone already connected
        const [interactions, acceptedMatches] = await Promise.all([
            prisma.interactions.findMany({
                where: {
                    OR: [
                        { from_user_id: userId, type: 'REQUEST' },
                        { to_user_id: userId, type: 'REQUEST', status: { in: ['accepted', 'connected'] } }
                    ]
                },
                select: { from_user_id: true, to_user_id: true, status: true }
            }),
            prisma.matches.findMany({
                where: {
                    OR: [
                        { user_a_id: userId, status: { in: ['accepted', 'connected'] } },
                        { user_b_id: userId, status: { in: ['accepted', 'connected'] } }
                    ]
                },
                select: { user_a_id: true, user_b_id: true }
            })
        ]);

        const excludeIds = new Set<string>([userId, ...blockedIds]);
        for (const i of interactions) {
            if (i.from_user_id === userId && i.to_user_id) excludeIds.add(i.to_user_id);
            if (i.to_user_id === userId && i.from_user_id && (i.status === 'accepted' || i.status === 'connected')) {
                excludeIds.add(i.from_user_id);
            }
        }
        for (const m of acceptedMatches) {
            if (m.user_a_id) excludeIds.add(m.user_a_id);
            if (m.user_b_id) excludeIds.add(m.user_b_id);
        }

        // Fetch top verified candidate profiles
        const candidates = await prisma.users.findMany({
            where: {
                id: { notIn: Array.from(excludeIds) },
                is_verified: true,
                is_banned: false,
                age: { gte: 18 },
                full_name: { not: null },
                avatar_url: { not: null },
                gender: { in: targetGenderClause },
                AND: [
                    { OR: [{ is_deactivated: false }, { is_deactivated: null }, { deactivated_until: { lt: new Date() } }] }
                ]
            },
            include: {
                profiles: true,
                _count: {
                    select: {
                        matches_matches_user_b_idTousers: { where: { is_liked: true } }
                    }
                }
            },
            take: 250
        });

        if (candidates.length === 0) {
            return res.json({ perfectMatch: null });
        }

        // Filter strictly for target gender candidates to ensure no opposite gender leakage
        const genderMatchedCandidates = candidates.filter(c => isCandidateOfTargetGender(c, targetGender));
        if (genderMatchedCandidates.length === 0) {
            return res.json({ perfectMatch: null });
        }

        // Filter for real photos (Soulmate pick must have a real uploaded photo, never a placeholder)
        const validPhotoCandidates = genderMatchedCandidates.filter(c => {
            const url = c.avatar_url || '';
            return url && !url.includes('dicebear') && !url.includes('api.dicebear.com') && url.trim() !== '';
        });
        const candidatePool = validPhotoCandidates.length >= 3 ? validPhotoCandidates : genderMatchedCandidates;

        // Score all candidates using AIMatchEngine + verified trust signals
        const approvedPerfectIds = await getApprovedVerificationUserIds(candidatePool.map(c => c.id));
        const scoredCandidates: Array<{ candidate: any; analysis: any; score: number }> = [];

        for (const candidate of candidatePool) {
            const analysis = AIMatchEngine.computeMatch(me, candidate);
            let total = analysis.score;
            const tier = getPhotoTier(candidate);
            if (tier >= 2) total += 5;
            else if (tier >= 1) total += 2;
            if (candidate.avatar_url && !candidate.avatar_url.includes('dicebear')) {
                total += 4;
            }
            const cMeta = (candidate.profiles?.metadata as any) || {};
            if (approvedPerfectIds.has(candidate.id) || hasMetadataIdVerification(cMeta)) {
                total += 4;
            }
            scoredCandidates.push({
                candidate,
                analysis,
                score: Math.min(99, total)
            });
        }

        if (scoredCandidates.length === 0) {
            return res.json({ perfectMatch: null });
        }

        // Sort by highest compatibility score
        scoredCandidates.sort((a, b) => b.score - a.score);

        // Extract top-tier cluster (top 10 matches or those >= 75 score)
        const minThreshold = Math.max(60, scoredCandidates[0].score - 18);
        const topTier = scoredCandidates.filter(sc => sc.score >= minThreshold).slice(0, 10);
        const poolToPickFrom = topTier.length > 0 ? topTier : scoredCandidates.slice(0, 5);

        // Deterministic daily rotation seed: (userId + YYYY-MM-DD)
        // Ensures the soulmate stays consistent all day today, and rotates to another top soulmate tomorrow!
        let hash = 0;
        const seedStr = `${userId}:${todayDateStr}:daily_soulmate_v2`;
        for (let i = 0; i < seedStr.length; i++) {
            hash = ((hash << 5) - hash) + seedStr.charCodeAt(i);
            hash |= 0;
        }
        const pickIndex = Math.abs(hash) % poolToPickFrom.length;
        const chosen = poolToPickFrom[pickIndex];

        const bestCandidate = chosen.candidate;
        const bestAnalysis = chosen.analysis;
        const highestScore = chosen.score;

        const meta = (bestCandidate.profiles?.metadata as any) || {};
        const rawPhotos = extractPhotosList(bestCandidate.profiles, meta, bestCandidate.avatar_url);
        const finalPhotos = rawPhotos.map((p: string) => sanitizePhotoUrl(p, bestCandidate.full_name || bestCandidate.id)).filter(Boolean);
        const mainPhoto = finalPhotos[0] || sanitizePhotoUrl(bestCandidate.avatar_url, bestCandidate.full_name || bestCandidate.id);

        const [bestSentReq, bestReceivedReq, bestConnected] = await Promise.all([
            typeof prisma.interactions?.findFirst === 'function'
                ? prisma.interactions.findFirst({ where: { from_user_id: userId, to_user_id: bestCandidate.id, type: 'REQUEST' }, select: { status: true } })
                : Promise.resolve(null),
            typeof prisma.interactions?.findFirst === 'function'
                ? prisma.interactions.findFirst({ where: { from_user_id: bestCandidate.id, to_user_id: userId, type: 'REQUEST' }, select: { id: true, status: true } })
                : Promise.resolve(null),
            areUsersConnected(prisma, userId, bestCandidate.id)
        ]);
        let bestMatchStatus = resolveMatchStatus(bestSentReq?.status, bestReceivedReq?.status);
        if (bestConnected && bestMatchStatus !== 'accepted' && bestMatchStatus !== 'connected') {
            bestMatchStatus = 'connected';
        }
        const bestShieldOn = isPhotoPrivacyShieldEnabled(meta);
        const bestIsVerified = await isUserIdVerified(bestCandidate.id, meta);
        const bestIsBlurred = bestShieldOn && !bestConnected && bestMatchStatus !== 'accepted' && bestMatchStatus !== 'connected' && bestCandidate.id !== userId;

        const locParts = [meta.location?.city || bestCandidate.city, meta.location?.state || bestCandidate.state].filter(Boolean);
        const locationStr = locParts.length > 0 ? locParts.join(', ') : 'Verified Member';

        const perfectMatchPayload = {
            id: bestCandidate.id,
            name: bestCandidate.full_name || 'Soulmate',
            age: bestCandidate.age,
            location: locationStr,
            profession: meta.career?.profession || 'Professional',
            education: meta.career?.educationLevel || meta.career?.education || '',
            photoUrl: bestIsBlurred ? '/avatar-fallback.svg' : mainPhoto,
            photos: bestIsBlurred ? [] : finalPhotos,
            bio: meta.bio || meta.aboutMe || (bestCandidate.profiles?.raw_prompt && bestCandidate.profiles.raw_prompt.trim()) || '',
            aboutMe: (bestCandidate.profiles?.raw_prompt && bestCandidate.profiles.raw_prompt.trim()) || meta.aboutMe || meta.bio || '',
            height: meta.height || '',
            managed_by: meta.managed_by || meta.managedBy || 'Self',
            maritalStatus: meta.maritalStatus || 'Single',
            motherTongue: meta.motherTongue || '',
            religion: meta.religion || {},
            career: meta.career || {},
            lifestyle: meta.lifestyle || {},
            aiScore: highestScore,
            dimensions: bestAnalysis.dimensions,
            matchReasons: bestAnalysis.reasons,
            strengths: bestAnalysis.strengths,
            growthTip: bestAnalysis.growthTip,
            icebreaker: bestAnalysis.icebreaker,
            isOnline: isUserOnline(bestCandidate.id),
            isVerified: bestIsVerified,
            match_status: bestMatchStatus,
            incoming_interaction_id: bestMatchStatus === 'received_pending' ? (bestReceivedReq?.id || null) : null,
            photo_privacy: meta.photo_privacy || meta.photoPrivacy || 'public',
            isBlurred: bestIsBlurred,
            rotationDate: todayDateStr
        };

        // Cache in backend LRU for up to 12 hours (expires naturally at end of day)
        matchCache.set(cacheKey, { data: perfectMatchPayload, expiresAt: Date.now() + 12 * 60 * 60 * 1000 });

        return res.json({ perfectMatch: perfectMatchPayload });
    } catch (err: any) {
        console.error("[ai-perfect-match] Error:", err);
        return res.status(500).json({ error: "Failed to compute perfect AI match" });
    }
});

const calculateHaversineKm = (lat1: number, lng1: number, lat2: number, lng2: number): number | null => {
    if (![lat1, lng1, lat2, lng2].every(n => typeof n === 'number' && Number.isFinite(n))) return null;
    if (lat1 === 0 && lng1 === 0) return null;
    if (lat2 === 0 && lng2 === 0) return null;
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat1 * Math.PI) / 180) *
            Math.cos((lat2 * Math.PI) / 180) *
            Math.sin(dLng / 2) *
            Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
    return Math.round(R * c * 10) / 10;
};

const getCountrySearchPatterns = (country: string): string[] => {
    const c = country.trim().toLowerCase();
    if (!c) return [];
    if (c === 'usa' || c === 'us' || c === 'united states' || c === 'united states of america') {
        return ['%united states%', '%usa%'];
    }
    if (c === 'uk' || c === 'gb' || c === 'united kingdom' || c === 'great britain') {
        return ['%united kingdom%', '%england%', '%scotland%'];
    }
    if (c === 'uae' || c === 'united arab emirates') {
        return ['%united arab emirates%', '%uae%'];
    }
    return [`%${c}%`];
};

router.get('/recommendations', authenticateToken, async (req: any, res) => {
    try { trackGrowthEvent('match_viewed', { userId: req.user.userId }).catch(() => {}); } catch (_) {}
    try {
        const userId = req.user.userId;

        const page = Math.max(1, parseInt(req.query.page as string) || 1);
        const requestedLimit = parseInt(req.query.limit as string);
        // Default 200 items per page with fast caching (supports requested limit up to 500)
        const limit = requestedLimit && requestedLimit > 0 ? Math.min(requestedLimit, 500) : 200;
        const offset = (page - 1) * limit;

        const rawScope = String(req.query.scope || 'all').trim().toLowerCase();
        const scope: 'all' | 'nearby' | 'country' | 'international' =
            rawScope === 'nearby' || rawScope === 'country' || rawScope === 'international' ? rawScope : 'all';
        const requestedCountry = typeof req.query.country === 'string' ? req.query.country.trim() : '';
        const queryLat = req.query.lat !== undefined ? parseFloat(String(req.query.lat)) : NaN;
        const queryLng = req.query.lng !== undefined ? parseFloat(String(req.query.lng)) : NaN;

        // Check Full-Pool Cache per user, scope & country (zero page drift / zero scroll duplicates)
        if (scope !== 'all' || requestedCountry) {
            trackFeatureActivity('ai_search', {
                userId,
                req,
                action: `scope_${scope}`,
                metadata: { scope, country: requestedCountry || null },
                throttleMs: 5 * 60_000
            }).catch(() => {});
        }
        const cacheKey = `${userId}_rec_s${scope}_c${requestedCountry.toLowerCase()}`;
        const hasFreshCoordOverride = Number.isFinite(queryLat) && Number.isFinite(queryLng);
        const cached = !hasFreshCoordOverride ? matchCache.get(cacheKey) : null;
        if (cached && cached.expiresAt > Date.now()) {
            touchUserLastActive(prisma, userId);
            const payload = cached.data;
            const allRanked: any[] = Array.isArray(payload) ? payload : (payload?.matches || []);
            const liveMatches = allRanked.slice(offset, offset + limit).map((m: any) => ({
                ...m,
                isOnline: isUserOnline(m.id)
            }));
            return res.json({
                matches: liveMatches,
                page,
                limit,
                total: allRanked.length,
                scope,
                viewerCountry: Array.isArray(payload) ? null : payload?.viewerCountry || null,
                viewerNeedsLocation: Array.isArray(payload) ? false : Boolean(payload?.viewerNeedsLocation),
                hasMore: offset + liveMatches.length < allRanked.length
            });
        }

        // 1. Get Me (skip unused embedding vector)
        const me = await prisma.users.findUnique({
            where: { id: userId },
            include: {
                profiles: {
                    select: {
                        metadata: true,
                        raw_prompt: true,
                        photos: true,
                        updated_at: true
                    }
                }
            }
        });

        if (!me) return res.json({ matches: [] });
        touchUserLastActive(prisma, userId, { existingProfile: me.profiles });

        const meMeta: any = me.profiles?.metadata || {};
        const myCountry = String(meMeta.location?.country || '').trim();
        const myCity = String(meMeta.location?.city || me.city || '').trim();
        const myState = String(meMeta.location?.state || me.state || '').trim();
        const savedLat = meMeta.location?.lat !== undefined ? parseFloat(String(meMeta.location.lat)) : NaN;
        const savedLng = meMeta.location?.lng !== undefined ? parseFloat(String(meMeta.location.lng)) : NaN;
        const viewerLat = hasFreshCoordOverride ? queryLat : savedLat;
        const viewerLng = hasFreshCoordOverride ? queryLng : savedLng;
        const hasViewerCoords = Number.isFinite(viewerLat) && Number.isFinite(viewerLng) && !(viewerLat === 0 && viewerLng === 0);

        const myGender = resolveViewerGender(me, meMeta);
        const expectedCandidateGender: 'male' | 'female' = myGender === 'female' ? 'male' : 'female';
        // Score & rank a bounded candidate pool ONCE per feed key so every user sees their
        // highest-compatibility matches on Page 1 and paginated slices never overlap or drift.
        const poolLimit = Math.min(800, Math.max(limit * page, 500));

        // Unified parameterized SQL conditions (eliminates 3 duplicate raw queries)
        const baseConditions: Prisma.Sql[] = [
            Prisma.sql`u.id != ${userId}::uuid`,
            Prisma.sql`u.is_verified = true`,
            Prisma.sql`u.is_banned = false`,
            Prisma.sql`(u.is_deactivated = false OR u.is_deactivated IS NULL OR (u.deactivated_until IS NOT NULL AND u.deactivated_until < NOW()))`,
            Prisma.sql`u.full_name IS NOT NULL AND TRIM(u.full_name) != ''`,
            Prisma.sql`u.age IS NOT NULL AND u.age >= 18`,
            Prisma.sql`NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ${userId}::uuid AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ${userId}::uuid))`
        ];

        if (myGender === 'female') {
            baseConditions.push(Prisma.sql`LOWER(TRIM(u.gender)) IN ('male', 'man', 'men', 'm')`);
        } else {
            baseConditions.push(Prisma.sql`LOWER(TRIM(u.gender)) IN ('female', 'woman', 'women', 'f')`);
        }

        // Apply Country / International scope filter
        const effectiveCountryFilter = requestedCountry || (scope === 'country' ? myCountry : '');
        if (effectiveCountryFilter) {
            const patterns = getCountrySearchPatterns(effectiveCountryFilter);
            if (patterns.length > 0) {
                const patternClauses = patterns.map(pat =>
                    Prisma.sql`(p.metadata->'location'->>'country' ILIKE ${pat} OR u.location_name ILIKE ${pat})`
                );
                if (effectiveCountryFilter.toLowerCase() === 'india') {
                    baseConditions.push(Prisma.sql`(${Prisma.join(patternClauses, ' OR ')} OR COALESCE(NULLIF(TRIM(p.metadata->'location'->>'country'), ''), '') = '')`);
                } else {
                    baseConditions.push(Prisma.sql`(${Prisma.join(patternClauses, ' OR ')})`);
                }
            }
        } else if (scope === 'international') {
            const homeCountry = myCountry || 'India';
            const homePatterns = getCountrySearchPatterns(homeCountry);
            if (homePatterns.length > 0) {
                const excludeClauses = homePatterns.map(pat =>
                    Prisma.sql`COALESCE(p.metadata->'location'->>'country', '') NOT ILIKE ${pat}`
                );
                baseConditions.push(Prisma.sql`COALESCE(NULLIF(TRIM(p.metadata->'location'->>'country'), ''), '') != '' AND (${Prisma.join(excludeClauses, ' AND ')})`);
            }
        }

        const whereSql = Prisma.join(baseConditions, ' AND ');
        let randomCandidates: { id: string }[];

        if (scope === 'nearby' && hasViewerCoords) {
            randomCandidates = await prisma.$queryRaw<{ id: string }[]>`
                WITH geo_pool AS (
                    SELECT
                        u.id,
                        u.city,
                        u.state,
                        u.created_at,
                        CASE
                            WHEN (p.metadata->'location'->>'lat') ~ '^-?[0-9]+(\.[0-9]+)?$'
                             AND (p.metadata->'location'->>'lng') ~ '^-?[0-9]+(\.[0-9]+)?$'
                             AND ((p.metadata->'location'->>'lat')::float != 0 OR (p.metadata->'location'->>'lng')::float != 0)
                            THEN (
                                6371.0 * acos(
                                    GREATEST(-1.0, LEAST(1.0,
                                        cos(radians(${viewerLat})) * cos(radians((p.metadata->'location'->>'lat')::float))
                                        * cos(radians((p.metadata->'location'->>'lng')::float) - radians(${viewerLng}))
                                        + sin(radians(${viewerLat})) * sin(radians((p.metadata->'location'->>'lat')::float))
                                    ))
                                )
                            )
                            ELSE NULL
                        END AS dist_km,
                        CASE
                            WHEN ${myCity} != '' AND LOWER(COALESCE(u.city, p.metadata->'location'->>'city', '')) = LOWER(${myCity}) THEN 0
                            WHEN ${myState} != '' AND LOWER(COALESCE(u.state, p.metadata->'location'->>'state', '')) = LOWER(${myState}) THEN 1
                            WHEN ${myCountry} != '' AND LOWER(COALESCE(p.metadata->'location'->>'country', '')) = LOWER(${myCountry}) THEN 2
                            ELSE 3
                        END AS region_tier
                    FROM (
                        SELECT id, city, state, created_at
                        FROM users u
                        LEFT JOIN profiles p ON p.user_id = u.id
                        WHERE ${whereSql}
                        ORDER BY u.created_at DESC
                        LIMIT 2000
                    ) u
                    LEFT JOIN profiles p ON p.user_id = u.id
                )
                SELECT id FROM geo_pool
                ORDER BY
                    (CASE WHEN dist_km IS NOT NULL THEN 0 ELSE 1 END) ASC,
                    dist_km ASC NULLS LAST,
                    region_tier ASC,
                    created_at DESC,
                    id ASC
                LIMIT ${poolLimit}
            `;
        } else if (scope === 'nearby') {
            randomCandidates = await prisma.$queryRaw<{ id: string }[]>`
                WITH nearby_pool AS (
                    SELECT u.id, u.city, u.state, u.created_at
                    FROM users u
                    LEFT JOIN profiles p ON p.user_id = u.id
                    WHERE ${whereSql}
                    ORDER BY u.created_at DESC, u.id ASC
                    LIMIT 2000
                )
                SELECT np.id
                FROM nearby_pool np
                LEFT JOIN profiles p ON p.user_id = np.id
                ORDER BY
                    (CASE
                        WHEN ${myCity} != '' AND LOWER(COALESCE(np.city, p.metadata->'location'->>'city', '')) = LOWER(${myCity}) THEN 0
                        WHEN ${myState} != '' AND LOWER(COALESCE(np.state, p.metadata->'location'->>'state', '')) = LOWER(${myState}) THEN 1
                        WHEN ${myCountry} != '' AND LOWER(COALESCE(p.metadata->'location'->>'country', '')) = LOWER(${myCountry}) THEN 2
                        ELSE 3
                    END) ASC,
                    (CASE
                        WHEN (p.photos IS NOT NULL AND jsonb_typeof(p.photos::jsonb) = 'array' AND jsonb_array_length(p.photos::jsonb) >= 3)
                          OR (p.metadata IS NOT NULL AND jsonb_typeof(p.metadata->'photos') = 'array' AND jsonb_array_length((p.metadata->'photos')::jsonb) >= 3)
                        THEN 0
                        WHEN (p.photos IS NOT NULL AND jsonb_typeof(p.photos::jsonb) = 'array' AND jsonb_array_length(p.photos::jsonb) >= 1)
                          OR (p.metadata IS NOT NULL AND jsonb_typeof(p.metadata->'photos') = 'array' AND jsonb_array_length((p.metadata->'photos')::jsonb) >= 1)
                        THEN 1
                        ELSE 2
                    END) ASC,
                    np.created_at DESC,
                    np.id ASC
                LIMIT ${poolLimit}
            `;
        } else {
            randomCandidates = await prisma.$queryRaw<{ id: string }[]>`
                WITH candidate_pool AS (
                    SELECT u.id, u.avatar_url, u.created_at
                    FROM users u
                    LEFT JOIN profiles p ON p.user_id = u.id
                    WHERE ${whereSql}
                    ORDER BY u.created_at DESC, u.id ASC
                    LIMIT 1500
                )
                SELECT cp.id FROM candidate_pool cp
                LEFT JOIN profiles p ON p.user_id = cp.id
                ORDER BY
                  (CASE
                    WHEN (p.photos IS NOT NULL AND jsonb_typeof(p.photos::jsonb) = 'array' AND jsonb_array_length(p.photos::jsonb) >= 3)
                      OR (p.metadata IS NOT NULL AND jsonb_typeof(p.metadata->'photos') = 'array' AND jsonb_array_length((p.metadata->'photos')::jsonb) >= 3)
                    THEN 0
                    WHEN (p.photos IS NOT NULL AND jsonb_typeof(p.photos::jsonb) = 'array' AND jsonb_array_length(p.photos::jsonb) = 2)
                      OR (p.metadata IS NOT NULL AND jsonb_typeof(p.metadata->'photos') = 'array' AND jsonb_array_length((p.metadata->'photos')::jsonb) = 2)
                    THEN 1
                    WHEN (p.photos IS NOT NULL AND jsonb_typeof(p.photos::jsonb) = 'array' AND jsonb_array_length(p.photos::jsonb) >= 1)
                      OR (p.metadata IS NOT NULL AND jsonb_typeof(p.metadata->'photos') = 'array' AND jsonb_array_length((p.metadata->'photos')::jsonb) >= 1)
                      OR (cp.avatar_url IS NOT NULL AND cp.avatar_url NOT LIKE '%dicebear%' AND TRIM(cp.avatar_url) != '')
                    THEN 2
                    ELSE 3
                  END) ASC,
                  cp.created_at DESC,
                  cp.id ASC
                LIMIT ${poolLimit}
            `;
        }

        // Prioritize actively online candidates of opposite gender inside the cached ranked pool
        const onlineIds = (scope === 'all' && !effectiveCountryFilter) ? getOnlineUserIds().filter(id => id !== userId).slice(0, 100) : [];
        const targetGenderClause = myGender === 'female' ? ['Male', 'male', 'MALE', 'man', 'men'] : ['Female', 'female', 'FEMALE', 'woman', 'women'];
        const onlineOppositeCandidateIds = onlineIds.length > 0
            ? (await prisma.users.findMany({
                where: {
                    id: { in: onlineIds },
                    ...(targetGenderClause ? { gender: { in: targetGenderClause } } : {}),
                    is_verified: true,
                    is_banned: false,
                    full_name: { not: null },
                    age: { gte: 18 },
                    AND: [
                        { OR: [{ is_deactivated: false }, { is_deactivated: null }, { deactivated_until: { lt: new Date() } }] }
                    ]
                },
                select: { id: true }
            })).map(u => u.id)
            : [];

        // Extract deduplicated candidate IDs (online + scored SQL pool)
        const rawDbIds = randomCandidates.map(c => c.id);
        const shuffledIds = Array.from(new Set([...onlineOppositeCandidateIds, ...rawDbIds]));

        // Parallelise candidates + gift stats + connected partner lookup (skip embedding vectors for fast DB I/O)
        const [shuffledCandidates, giftStatsRaw, connectedUserIds] = await Promise.all([
            prisma.users.findMany({
                where: { id: { in: shuffledIds } },
                include: {
                    profiles: {
                        select: {
                            metadata: true,
                            raw_prompt: true,
                            photos: true,
                            stories: true,
                            updated_at: true
                        }
                    },
                    matches_matches_user_b_idTousers: {
                        where: { user_a_id: userId },
                        select: { status: true, is_liked: true }
                    },
                    interactions_interactions_to_user_idTousers: {
                        where: { from_user_id: userId, type: 'REQUEST' },
                        select: { status: true }
                    },
                    interactions_interactions_from_user_idTousers: {
                        where: { to_user_id: userId, type: 'REQUEST' },
                        select: { id: true, status: true }
                    },
                    _count: {
                        select: {
                            matches_matches_user_b_idTousers: { where: { is_liked: true } }
                        }
                    }
                }
            }),
            shuffledIds.length > 0
                ? prisma.$queryRaw<any[]>`
                    SELECT metadata->>'toUserId' as user_id, COUNT(*)::int as count
                    FROM transactions
                    WHERE type = 'SPEND'
                    AND description LIKE 'Sent Gift%'
                    AND metadata->>'toUserId' IN (${Prisma.join(shuffledIds)})
                    GROUP BY metadata->>'toUserId'
                `.catch(() => [])
                : Promise.resolve([]),
            getConnectedUserIdSet(prisma, userId)
        ]);

        const giftMap = new Map<string, number>();
        (giftStatsRaw as any[]).forEach((g: any) => giftMap.set(g.user_id, Number(g.count)));

        const userPrompt = (me.profiles?.raw_prompt || "").toLowerCase();

        // 3. Score


        // Strictly filter & deduplicate candidates by id to guarantee 0% gender leakage and 0% duplicates
        const uniqueCandidateMap = new Map<string, any>();
        for (const c of shuffledCandidates) {
            if (c?.id && !uniqueCandidateMap.has(c.id) && isCandidateOfTargetGender(c, expectedCandidateGender)) {
                uniqueCandidateMap.set(c.id, c);
            }
        }
        const strictlyFilteredCandidates = Array.from(uniqueCandidateMap.values());
        const approvedRecIds = await getApprovedVerificationUserIds(strictlyFilteredCandidates.map(c => c.id));

        const matches = await Promise.all(strictlyFilteredCandidates.map(async c => {
            const meta = (c.profiles?.metadata as any) || {};
            const isIdVerified = approvedRecIds.has(c.id) || hasMetadataIdVerification(meta);
            const aiEngineResult = AIMatchEngine.computeMatch(me, c);
            let score = aiEngineResult.score;
            let reasons: string[] = [...aiEngineResult.reasons];

            // 4. Smart AI Narrative Generator (Local Logic)


            // Simple Logic mirroring old one
            if (meMeta.religion?.religion && meta.religion?.religion && meMeta.religion.religion === meta.religion.religion) {
                score += 10;
                if (meMeta.religion.caste && meta.religion.caste && meMeta.religion.caste === meta.religion.caste) {
                    score += 10;
                    reasons.push("Same Caste");
                }
            }

            const normDietMe = AIMatchEngine.normalizeDiet(meMeta.lifestyle?.diet);
            const normDietCand = AIMatchEngine.normalizeDiet(meta.lifestyle?.diet);
            if (normDietMe && normDietCand && normDietMe === normDietCand) {
                score += 10;
                reasons.push("Same diet");
            }

            // Keyword matching
            const otherPrompt = (c.profiles?.raw_prompt || "").toLowerCase();
            if (userPrompt.includes('doctor') && otherPrompt.includes('doctor')) {
                score += 20;
                reasons.push("Career Match");
            }

            // Boost Selfie-verified profiles for safety & trust
            if (isIdVerified) {
                score += 5;
                reasons.push("🛡️ Selfie Verified");
            }

            // Photo quality penalty — users with NO photo at all (null or DiceBear placeholder)
            // are ranked last. base64 users are NOT penalized: their photos render fine in the
            // browser (data URIs are inline) and passed face moderation when uploaded.
            if (!c.avatar_url || c.avatar_url.includes('dicebear')) {
                score -= 20;
            }

            // Age Priority improvements:
            // Respect explicit age preference when set; otherwise deprioritize male > 40 slightly
            const explicitAgePref = AIMatchEngine.parseAgeRange(meMeta.partnerPreferences?.ageRange);
            const inExplicitAgePref = Boolean(explicitAgePref && c.age && c.age >= explicitAgePref.min && c.age <= explicitAgePref.max);
            if (!inExplicitAgePref && c.gender && c.gender.toLowerCase() === 'male' && c.age && c.age > 40) {
                score -= 15;
            }

            // 2. Similar age group match & Age gap penalties
            if (me.age && c.age) {
                const ageDiff = Math.abs(me.age - c.age);
                if (ageDiff <= 3) {
                    score += 10;
                } else if (ageDiff >= 12) {
                    score -= 20;
                } else if (ageDiff >= 8) {
                    score -= 10;
                }
            }

            // 3. Cultural & Mother Tongue compatibility
            const mt1 = meMeta.motherTongue || "";
            const mt2 = meta.motherTongue || "";
            if (mt1 && mt2 && mt1 !== "Unknown" && mt1 === mt2) {
                score += 10;
                reasons.push("Same Mother Tongue");
            }

            // 4. Education level match
            const edu1 = meMeta.career?.educationLevel || "";
            const edu2 = meta.career?.educationLevel || "";
            if (edu1 && edu2 && edu1 === edu2) {
                score += 10;
                reasons.push("Education Match");
            }

            // 5. Smoking compatibility
            const meSmoking = meMeta.lifestyle?.smoking || meMeta.lifestyle?.smoke;
            const cSmoking = meta.lifestyle?.smoking || meta.lifestyle?.smoke;
            if (meSmoking === 'No' && cSmoking === 'Yes') {
                score -= 15;
            }

            // 6. Worldwide / International Suitor Recognition relative to viewer's country
            const locUpper = (c.location_name || "").toUpperCase();
            const rawMetaLoc = meta.location;
            const isMetaObjCheck = rawMetaLoc && typeof rawMetaLoc === 'object';
            const metaCountryCheck = (isMetaObjCheck ? (rawMetaLoc.country || '') : '').toUpperCase();
            const viewerHomeCountry = myCountry.toUpperCase();
            const isDifferentCountry = Boolean(
                viewerHomeCountry && (
                    (metaCountryCheck && metaCountryCheck !== 'UNKNOWN' && !metaCountryCheck.includes(viewerHomeCountry)) ||
                    (!metaCountryCheck && locUpper && locUpper.includes(',') && !locUpper.includes(viewerHomeCountry))
                )
            );
            if (isDifferentCountry) {
                score += 10;
                reasons.push("🌍 International Match");
            }

            // Compute Haversine distance (km) whenever both viewer and candidate have coordinates
            const candLat = isMetaObjCheck && rawMetaLoc.lat !== undefined ? parseFloat(String(rawMetaLoc.lat)) : NaN;
            const candLng = isMetaObjCheck && rawMetaLoc.lng !== undefined ? parseFloat(String(rawMetaLoc.lng)) : NaN;
            const distanceKm = hasViewerCoords ? calculateHaversineKm(viewerLat, viewerLng, candLat, candLng) : null;
            if (distanceKm !== null && distanceKm <= 50) {
                score += 12;
                reasons.push(`📍 Nearby (${distanceKm <= 5 ? 'Within 5 km' : `${Math.round(distanceKm)} km`})`);
            } else if (myCountry && metaCountryCheck && metaCountryCheck.includes(myCountry.toUpperCase())) {
                score += 5;
            }

            // 7. Live Online & Recent Activity Presence Boost
            const isCandidateOnline = isUserOnline(c.id);
            const candidateLatestActivity = resolveLatestActivityAt(meta.last_seen_at, meta.last_active_at, c.created_at);
            if (isCandidateOnline) {
                score += 25;
                reasons.push("⚡ Active Online Now");
            } else if (isWithinHours(candidateLatestActivity, 48)) {
                reasons.push("🟢 Active Recently");
            }

            // Cap & floor intermediate score
            score = Math.max(0, Math.min(99, score));

            // Safe Location Access
            let metaLoc = meta.location;
            const isMetaObj = metaLoc && typeof metaLoc === 'object';

            const metaCity = isMetaObj ? metaLoc.city : (typeof metaLoc === 'string' ? metaLoc : "");
            const metaDistrict = isMetaObj ? metaLoc.district : "";
            const metaState = isMetaObj ? metaLoc.state : "";
            const metaCountry = isMetaObj ? metaLoc.country : "";

            const userCity = c.city || c.location_name;

            // Concatenate available fields, including the new precise district
            const city = metaCity || userCity;
            const district = metaDistrict || c.district;
            const state = metaState || c.state;

            // Build the array and use a Set to remove duplicate names (e.g. City and District being the same)
            const rawParts = [city, district, state, metaCountry].filter(p => p && p !== "Unknown" && p !== "null");
            const parts = Array.from(new Set(rawParts));

            let locString = parts.length > 0 ? parts.join(", ") : "Global";

            // PERFORMANCE FIX: Synchronous HTTP Geocoding loop removed.
            // Geocoding happens precisely ONCE during profile save instead of blocking the read API.

            // Interaction Status
            const matchRecord = c.matches_matches_user_b_idTousers[0]; // Since unique A-B
            const sentRequest = c.interactions_interactions_to_user_idTousers?.[0];
            const receivedRequest = c.interactions_interactions_from_user_idTousers?.[0];
            let matchStatus = resolveMatchStatus(sentRequest?.status, receivedRequest?.status);
            const isConnectedPartner = connectedUserIds.has(c.id) || matchStatus === 'accepted' || matchStatus === 'connected';
            if (isConnectedPartner && matchStatus !== 'accepted' && matchStatus !== 'connected') {
                matchStatus = 'connected';
            }
            const completeness = calculateProfileCompleteness(c, meta, (c.profiles?.photos as any[]) || meta.photos || [], isIdVerified);
            if (completeness.completenessScore >= 80) {
                score += 15;
            } else if (completeness.completenessScore < 50) {
                score -= 10;
            }

            const rawPhotoList = extractPhotosList(c.profiles, meta, c.avatar_url);
            const sanitizedPhotos = rawPhotoList.map((p: string) => sanitizePhotoUrl(p, c.full_name || c.id)).filter(Boolean);
            const mainPhoto = sanitizePhotoUrl(
                (sanitizedPhotos.length > 0 ? sanitizedPhotos[0] : null) || (c.avatar_url && c.avatar_url.trim() ? c.avatar_url : null),
                c.full_name || c.id
            );
            const finalPhotos = sanitizedPhotos.length > 0 ? sanitizedPhotos : (mainPhoto ? [mainPhoto] : []);
            const validPhotos = finalPhotos.filter((p: string) => hasValidPhoto(p));
            const candidatePhotoCount = validPhotos.length;
            const candidateHasPhoto = candidatePhotoCount > 0 || hasValidPhoto(c.avatar_url || (c.profiles?.photos as any)?.[0] || meta.photos?.[0]);

            // Multi-Photo Priority Boost: Profiles with 3+ or 2 photos get high score boosts and badge reasons
            if (candidatePhotoCount >= 3) {
                score += 25;
                reasons.push("📸 Multi-Photo Verified (3+ Photos)");
            } else if (candidatePhotoCount === 2) {
                score += 15;
                reasons.push("📸 Multi-Photo Profile (2 Photos)");
            } else if (candidateHasPhoto) {
                score += 5;
            } else {
                score -= 25; // Deprioritize score for users with missing profile pictures
            }

            // Cap
            if (score > 99) score = 99;

            const hobbiesList = Array.isArray(meta.interests) && meta.interests.length > 0
                ? meta.interests
                : (typeof meta.lifestyle?.hobbies === 'string'
                    ? meta.lifestyle.hobbies.split(',').map((s: string) => s.trim()).filter(Boolean)
                    : (Array.isArray(meta.lifestyle?.hobbies) ? meta.lifestyle.hobbies : []));

            const profileId = c.referral_code ? `LP-${c.referral_code.toUpperCase()}` : `LP-${c.id.replace(/-/g, '').substring(0, 8).toUpperCase()}`;
            const handle = `@${c.full_name ? c.full_name.toLowerCase().replace(/[^a-z0-9]/g, '') : 'member'}${c.referral_code ? '_' + c.referral_code.toLowerCase().slice(-4) : ''}`;
            const isBlurred = isPhotoPrivacyShieldEnabled(meta) && !isConnectedPartner && c.id !== userId;

            return {
                id: c.id,
                profile_id: profileId,
                handle: handle,
                referral_code: c.referral_code || null,
                name: c.full_name || 'Member',
                age: c.age,
                gender: c.gender || (meta.gender as string) || (expectedCandidateGender === 'female' ? 'Female' : 'Male'),
                height: meta.height || "Not Specified",
                location: locString,
                country: metaCountry || null,
                distanceKm,
                location_data: metaLoc || null,
                role: meta.career?.profession || "Member",
                profession: meta.career?.profession || "",
                education: meta.career?.education || meta.career?.educationLevel || "",
                maritalStatus: meta.maritalStatus || "Single",
                motherTongue: meta.motherTongue || "",
                photoUrl: isBlurred ? '/avatar-fallback.svg' : mainPhoto,
                photoCount: candidatePhotoCount,
                hasValidPhoto: candidateHasPhoto,
                completenessScore: completeness.completenessScore,
                badgeLevel: completeness.badgeLevel,
                isWorldwide: isDifferentCountry,
                score: Math.max(1, Math.min(99, score)), // floor at 1 so they still appear
                match_reasons: Array.from(new Set(reasons)),
                analysis: {
                    emotional: aiEngineResult.dimensions.personality,
                    vision: aiEngineResult.dimensions.values,
                    lifestyle: aiEngineResult.dimensions.lifestyle,
                    cosmic: aiEngineResult.dimensions.cosmic,
                    overall: aiEngineResult.dimensions.overall
                },
                ai_icebreaker: aiEngineResult.icebreaker,
                ai_strengths: aiEngineResult.strengths,
                ai_growth_tip: aiEngineResult.growthTip,
                summary: generateSmartSummary(
                    Math.min(99, (c.avatar_url && !c.avatar_url.startsWith('data:') && !c.avatar_url.includes('dicebear')) ? score + 40 : score),
                    reasons,
                    meta,
                    c.profiles?.raw_prompt || meta.aboutMe || "",
                    me,
                    c
                ),
                reels: isBlurred ? [] : (meta.reels || []),
                photos: isBlurred ? [] : finalPhotos,

                career: meta.career || {},
                family: meta.family || {},
                religion: meta.religion || {},
                lifestyle: {
                    ...meta.lifestyle,
                    smoking: meta.lifestyle?.smoking || meta.lifestyle?.smoke || "No",
                    smoke: meta.lifestyle?.smoke || meta.lifestyle?.smoking || "No",
                    drinking: meta.lifestyle?.drinking || meta.lifestyle?.drink || "No",
                    drink: meta.lifestyle?.drink || meta.lifestyle?.drinking || "No",
                    hobbies: Array.isArray(meta.lifestyle?.hobbies) ? meta.lifestyle.hobbies.join(', ') : (meta.lifestyle?.hobbies || hobbiesList.join(', '))
                },
                partnerPreferences: meta.partnerPreferences || {},
                aboutMe: (c.profiles?.raw_prompt && c.profiles.raw_prompt.trim()) || meta.aboutMe || meta.bio || "",
                bio: meta.bio || meta.aboutMe || (c.profiles?.raw_prompt && c.profiles.raw_prompt.trim()) || "",
                expectations: meta.expectations || "",
                prompt: c.profiles?.raw_prompt || "",
                dob: meta.dob || null,
                interests: hobbiesList,

                stories: redactStoriesIfBlurred(mergeStoriesHelper((c.profiles?.stories as any[]) || [], (meta.stories as any[]) || []), isBlurred),
                total_likes: c._count.matches_matches_user_b_idTousers || 0,
                total_gifts: giftMap.get(c.id) || 0,
                match_status: matchStatus,
                incoming_interaction_id: matchStatus === 'received_pending' ? (receivedRequest?.id || null) : null,
                is_liked: matchRecord?.is_liked || false,
                isVerified: isIdVerified,
                isPremium: c.is_premium || false,
                isOnline: isUserOnline(c.id),
                last_seen_at: resolveLatestActivityAt(meta.last_seen_at, meta.last_active_at, c.created_at),
                created_at: c.created_at ? new Date(c.created_at).toISOString() : null,
                photo_privacy: meta.photo_privacy || meta.photoPrivacy || 'public',
                isBlurred,
                managed_by: meta.managed_by || meta.managedBy || 'Self',

                // Privacy logic: only share contact details with mutual connected Premium matches
                phone: (me.is_premium && (matchStatus === 'accepted' || matchStatus === 'connected')) ? (c.phone || meta.phone) : null,
                email: (me.is_premium && (matchStatus === 'accepted' || matchStatus === 'connected')) ? (c.email || meta.email) : null,
                voiceBioUrl: c.voice_bio_url || null,

                // Astrology & Horoscope
                horoscope: (() => {
                    const candAstro = astrologyService.resolveUserAstrology({
                        id: c.id,
                        full_name: c.full_name,
                        dob: meta.dob,
                        horoscope: meta.horoscope,
                        astrology: meta.astrology,
                        religion: meta.religion
                    });
                    return {
                        ...meta.horoscope,
                        zodiacSign: meta.horoscope?.zodiacSign || candAstro.zodiacSign,
                        nakshatra: meta.horoscope?.nakshatra || candAstro.nakshatra,
                        rashi: candAstro.rashi,
                        rashiLord: candAstro.rashiLord,
                        gana: candAstro.gana,
                        yoni: candAstro.yoni,
                        nadi: candAstro.nadi
                    };
                })(),
                kundli: astrologyService.calculateCompatibility(
                    { id: me.id, full_name: me.full_name, dob: meMeta.dob, horoscope: meMeta.horoscope, astrology: meMeta.astrology, religion: meMeta.religion },
                    { id: c.id, full_name: c.full_name, dob: meta.dob, horoscope: meta.horoscope, astrology: meta.astrology, religion: meta.religion }
                ),

            };
        }));

        const isFemaleViewer = myGender === 'female';
        const getActivityRankBonus = (m: any): number => {
            if (isFemaleViewer) {
                if (m.isOnline) return 14;
                if (isWithinHours(m.last_seen_at, 48)) return 10;
                if (isWithinHours(m.last_seen_at, 24 * 7)) return 4;
                return -4;
            }
            if (m.isOnline) return 3;
            if (isWithinHours(m.last_seen_at, 48)) return 2;
            return 0;
        };

        if (scope === 'nearby') {
            const getRegionTier = (m: any): number => {
                const candLoc = m?.location_data && typeof m.location_data === 'object' ? m.location_data : {};
                const candCity = String(candLoc.city || m?.location || '').toLowerCase();
                const candState = String(candLoc.state || m?.location || '').toLowerCase();
                const candCountry = String(candLoc.country || m?.country || '').toLowerCase();
                if (myCity && candCity.includes(myCity.toLowerCase())) return 0;
                if (myState && candState.includes(myState.toLowerCase())) return 1;
                if (myCountry && candCountry.includes(myCountry.toLowerCase())) return 2;
                return 3;
            };
            matches.sort((a, b) => {
                const distA = typeof a.distanceKm === 'number' ? a.distanceKm : Number.POSITIVE_INFINITY;
                const distB = typeof b.distanceKm === 'number' ? b.distanceKm : Number.POSITIVE_INFINITY;
                if (distA !== distB) return distA - distB;

                const regionA = getRegionTier(a);
                const regionB = getRegionTier(b);
                if (regionA !== regionB) return regionA - regionB;

                const tierA = getPhotoTier(a);
                const tierB = getPhotoTier(b);
                if (tierA !== tierB) return tierB - tierA;

                const actDiff = getActivityRankBonus(b) - getActivityRankBonus(a);
                if (actDiff !== 0) return actDiff;
                if ((b.score || 0) !== (a.score || 0)) return (b.score || 0) - (a.score || 0);
                return String(a.id).localeCompare(String(b.id));
            });
        } else {
            // Smart Compatibility + Photo Quality Ranking:
            // Keep profiles WITH real photos strictly above profiles WITHOUT photos (Tier 0),
            // then rank by composite compatibility + photo tier + verified + active bonuses so
            // active, responsive, high-compatibility matches lead (especially for female viewers).
            matches.sort((a, b) => {
                const tierA = getPhotoTier(a);
                const tierB = getPhotoTier(b);
                const hasPhotoA = tierA > 0 ? 1 : 0;
                const hasPhotoB = tierB > 0 ? 1 : 0;
                if (hasPhotoA !== hasPhotoB) {
                    return hasPhotoB - hasPhotoA;
                }

                const verifiedWeight = isFemaleViewer ? 6 : 2;
                const rankA = (a.score || 0) + (tierA >= 3 ? 6 : tierA === 2 ? 3 : 0) + getActivityRankBonus(a) + (a.isVerified ? verifiedWeight : 0);
                const rankB = (b.score || 0) + (tierB >= 3 ? 6 : tierB === 2 ? 3 : 0) + getActivityRankBonus(b) + (b.isVerified ? verifiedWeight : 0);
                if (rankB !== rankA) {
                    return rankB - rankA;
                }

                if ((b.score || 0) !== (a.score || 0)) {
                    return (b.score || 0) - (a.score || 0);
                }
                return String(a.id).localeCompare(String(b.id));
            });
        }

        const cachedPayload = {
            matches,
            viewerCountry: myCountry || null,
            viewerNeedsLocation: !hasViewerCoords
        };

        // Cache FULL ranked feed under user+scope+country key (paginates deterministically without duplicates)
        if (!hasFreshCoordOverride) {
            matchCache.set(cacheKey, { data: cachedPayload, expiresAt: Date.now() + MATCH_CACHE_TTL });
        }

        // Slice requested page and attach live online status
        const liveMatches = matches.slice(offset, offset + limit).map(m => ({
            ...m,
            isOnline: isUserOnline(m.id)
        }));

        res.json({
            matches: liveMatches,
            page,
            limit,
            total: matches.length,
            scope,
            viewerCountry: myCountry || null,
            viewerNeedsLocation: !hasViewerCoords,
            hasMore: offset + liveMatches.length < matches.length
        });

    } catch (e) {
        console.error("Matches Error", e);
        res.status(500).json({ error: "Failed" });
    }
});

// 3. AI Search Route
function normalizeSearchPayloadFilters(
    aiFilters: any,
    manualFilters: any
): {
    merged: any;
    hasManualFilters: boolean;
    religions: string[];
    educationList: string[];
    maritalStatuses: string[];
    motherTongues: string[];
} {
    const uniqStrings = (items: unknown[]) =>
        Array.from(
            new Set(
                items
                    .map(v => String(v || '').trim())
                    .filter(Boolean)
            )
        );

    const mf = (manualFilters && typeof manualFilters === 'object') ? manualFilters : null;
    const rawReligions = uniqStrings([...(Array.isArray(mf?.religions) ? mf.religions : []), aiFilters?.religion]);
    const rawEducation = uniqStrings([...(Array.isArray(mf?.education) ? mf.education : []), aiFilters?.education]);
    const rawMarital = uniqStrings([...(Array.isArray(mf?.maritalStatus) ? mf.maritalStatus : []), aiFilters?.maritalStatus]);
    const rawMotherTongue = uniqStrings([...(Array.isArray(mf?.motherTongue) ? mf.motherTongue : []), aiFilters?.motherTongue]);

    const manualAge = Array.isArray(mf?.ageRange) && mf.ageRange.length >= 2 ? mf.ageRange : null;
    const manualHeight = Array.isArray(mf?.heightRange) && mf.heightRange.length >= 2 ? mf.heightRange : null;
    const hasCustomManualHeight = Boolean(manualHeight && (Number(manualHeight[0]) > 54 || Number(manualHeight[1]) < 78));
    const hasCustomManualAge = Boolean(manualAge && (Number(manualAge[0]) > 18 || Number(manualAge[1]) < 55));

    const minAge = manualAge ? Number(manualAge[0]) : aiFilters?.minAge;
    const maxAge = manualAge ? Number(manualAge[1]) : aiFilters?.maxAge;
    const minHeightInches = hasCustomManualHeight ? Number(manualHeight![0]) : aiFilters?.minHeightInches;
    const maxHeightInches = hasCustomManualHeight ? Number(manualHeight![1]) : aiFilters?.maxHeightInches;

    const merged = {
        ...(aiFilters || {}),
        ...(mf?.country ? { country: String(mf.country).trim() } : {}),
        ...(mf?.location ? { location: String(mf.location).trim() } : {}),
        ...(mf?.caste ? { caste: String(mf.caste).trim() } : {}),
        ...(mf?.diet ? { diet: String(mf.diet).trim() } : {}),
        ...(mf?.smoking ? { smoking: String(mf.smoking).trim() } : {}),
        ...(mf?.drinking ? { drinking: String(mf.drinking).trim() } : {}),
        ...(mf?.minIncome ? { minIncome: Number(mf.minIncome) } : {}),
        ...(mf?.verifiedOnly || aiFilters?.verifiedOnly ? { verifiedOnly: true } : {}),
        ...(mf?.onlineOnly ? { onlineOnly: true } : {}),
        ...(mf?.multiPhotoOnly ? { multiPhotoOnly: true } : {}),
        ...(minAge ? { minAge } : {}),
        ...(maxAge ? { maxAge } : {}),
        ...(minHeightInches ? { minHeightInches } : {}),
        ...(maxHeightInches ? { maxHeightInches } : {}),
        ...(rawReligions.length > 0 ? { religions: rawReligions, religion: rawReligions[0] } : {}),
        ...(rawEducation.length > 0 ? { educationList: rawEducation, education: rawEducation[0] } : {}),
        ...(rawMarital.length > 0 ? { maritalStatuses: rawMarital, maritalStatus: rawMarital[0] } : {}),
        ...(rawMotherTongue.length > 0 ? { motherTongues: rawMotherTongue, motherTongue: rawMotherTongue[0] } : {}),
    };

    const hasManualFilters = Boolean(
        mf && (
            mf.verifiedOnly ||
            mf.onlineOnly ||
            mf.multiPhotoOnly ||
            hasCustomManualAge ||
            hasCustomManualHeight ||
            rawReligions.length > 0 ||
            rawEducation.length > 0 ||
            rawMarital.length > 0 ||
            rawMotherTongue.length > 0 ||
            String(mf.country || '').trim() ||
            String(mf.location || '').trim() ||
            String(mf.caste || '').trim() ||
            mf.diet ||
            mf.smoking ||
            mf.drinking ||
            mf.minIncome
        )
    );

    return {
        merged,
        hasManualFilters,
        religions: rawReligions,
        educationList: rawEducation,
        maritalStatuses: rawMarital,
        motherTongues: rawMotherTongue
    };
}

function parseIncomeToComparableValue(rawIncome: unknown): number {
    if (!rawIncome) return 0;
    const str = String(rawIncome).trim().toLowerCase();
    if (!str) return 0;
    if (str.includes('lpa') || str.includes('lakh')) {
        const m = str.match(/([\d.]+)/);
        return m ? parseFloat(m[1]) : 0;
    }
    const cleaned = str.replace(/,/g, '');
    const m = cleaned.match(/([\d.]+)/);
    let val = m ? parseFloat(m[1]) : 0;
    if (str.includes('k') && val < 1000) return val; // USD $80k -> 80
    if (val > 500) val = val / 100000; // Convert raw INR (e.g. 1200000) to 12 LPA
    return val;
}

function matchesEducationRequirement(meta: any, requiredEducation: string[]): boolean {
    if (!requiredEducation || requiredEducation.length === 0) return true;
    const eduRaw = [meta?.career?.educationLevel, meta?.career?.education, meta?.career?.degree]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
    if (!eduRaw) return false;
    return requiredEducation.some(req => {
        const key = String(req || '').trim();
        const lowerReq = key.toLowerCase();
        if (eduRaw.includes(lowerReq)) return true;
        const syns = EDUCATION_SYNONYMS[key] || [];
        return syns.some(s => eduRaw.includes(s.toLowerCase()));
    });
}

router.post('/search', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const rawQuery = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
        const manualFilters = (req.body?.filters && typeof req.body.filters === 'object') ? req.body.filters : null;
        if (!rawQuery && !manualFilters) {
            return res.json({ matches: [], filters: null, total_count: 0, strict_count: 0, is_broad_fallback: false });
        }

        // 1. Parse natural-language query with AI and merge any Smart Filter selections
        const { AIService } = require('../services/ai');
        const aiService = new AIService();
        const aiParsed = rawQuery ? await aiService.parseSearchQuery(rawQuery) : {};
        const {
            merged: filters,
            hasManualFilters,
            religions: activeReligions,
            educationList: activeEducationList,
            maritalStatuses: activeMaritalStatuses,
            motherTongues: activeMotherTongues
        } = normalizeSearchPayloadFilters(aiParsed, manualFilters);
        console.log("AI Search Filters:", filters);

        if (!rawQuery && !hasManualFilters) {
            // Default filter state applied without narrowing constraints: behave cleanly as standard recommendations fallback
            return res.json({ matches: [], filters: null, total_count: 0, strict_count: 0, is_broad_fallback: false });
        }

        // 2. Get Me
        const me = await prisma.users.findUnique({
            where: { id: userId },
            include: { profiles: true }
        });

        if (!me) return res.status(404).json({ error: "User not found" });

        const blockedSet = await getBlockedUserIdSet(prisma, userId);
        const blockedList = Array.from(blockedSet);

        const meMeta: any = me.profiles?.metadata || {};
        const myGender = resolveViewerGender(me, meMeta);

        // Target Gender Resolution:
        // By default: Always opposite gender (male -> female, female -> male)
        // If user explicitly asks for "girl/bride" or "boy/groom", respect their explicit query intent
        let targetGender = filters.targetGender;
        if (!targetGender) {
            targetGender = (myGender === 'female') ? 'Male' : 'Female';
        }
        const targetGenderCanonical: 'male' | 'female' = String(targetGender).toLowerCase().startsWith('m') ? 'male' : 'female';

        // --- 1.1 Direct Exact Profile ID / Handle / Name Search ---
        const cleanCode = (filters.exactProfileId || '').replace(/^@|^lp-?/i, '').trim();
        const candidateName = (filters.exactName || '').trim();
        const hasExplicitCategory = Boolean(
            filters.location || filters.country || filters.profession || filters.diet ||
            filters.motherTongue || filters.education || filters.verifiedOnly ||
            (filters.keywords && filters.keywords.length > 0) || hasManualFilters
        );

        let exactCandidates: any[] = [];
        const isLikelyProfileCode = Boolean(rawQuery) && /^(?:@|lp-?)?[a-z0-9]{3,12}$/i.test(rawQuery);
        const effectiveCode = cleanCode || (isLikelyProfileCode ? rawQuery.replace(/^@|^lp-?/i, '') : '');
        const effectiveName = candidateName || (rawQuery && !hasExplicitCategory && rawQuery.length >= 2 && rawQuery.split(/\s+/).length <= 3 ? rawQuery : '');

        if (effectiveCode.length >= 2 || effectiveName.length >= 2) {
            exactCandidates = await prisma.users.findMany({
                where: {
                    id: blockedList.length > 0 ? { notIn: [userId, ...blockedList] } : { not: userId },
                    is_banned: false,
                    is_verified: true,
                    gender: { in: targetGenderCanonical === 'female' ? ['Female', 'female', 'FEMALE', 'woman', 'women'] : ['Male', 'male', 'MALE', 'man', 'men'] },
                    AND: [
                        { OR: [{ is_deactivated: false }, { deactivated_until: { lte: new Date() } }] },
                        {
                            OR: [
                                ...(effectiveCode.length >= 2 ? [
                                    { referral_code: { equals: effectiveCode, mode: 'insensitive' as const } },
                                    { referral_code: { equals: rawQuery, mode: 'insensitive' as const } }
                                ] : []),
                                ...(effectiveName.length >= 2 ? [
                                    { full_name: { contains: effectiveName, mode: 'insensitive' as const } }
                                ] : [])
                            ]
                        }
                    ]
                },
                include: {
                    profiles: true,
                    matches_matches_user_b_idTousers: {
                        where: { user_a_id: userId },
                        select: { status: true, is_liked: true }
                    },
                    interactions_interactions_to_user_idTousers: {
                        where: { from_user_id: userId, type: 'REQUEST' },
                        select: { status: true }
                    },
                    interactions_interactions_from_user_idTousers: {
                        where: { to_user_id: userId, type: 'REQUEST' },
                        select: { id: true, status: true }
                    },
                    _count: {
                        select: {
                            matches_matches_user_b_idTousers: { where: { is_liked: true } }
                        }
                    }
                },
                take: 100
            });
        }

        // --- NEW OPTIMIZED PGVECTOR + JSONB QUERY ---
        let queryVector: number[] = [];
        try {
            const embeddingText = rawQuery || [
                filters.profession,
                filters.location,
                filters.country,
                filters.diet,
                ...(activeReligions || []),
                ...(activeEducationList || [])
            ].filter(Boolean).join(' ');
            queryVector = embeddingText ? await aiService.generateEmbedding(embeddingText) : new Array(384).fill(0);
        } catch (e) {
            console.error("Query Embedding Failed", e);
            queryVector = new Array(384).fill(0);
        }

        // Build dynamic SQL WHERE clauses using safe parameterized Prisma.sql fragments
        const conditions: Prisma.Sql[] = [
            Prisma.sql`u.id != ${userId}::uuid`,
            Prisma.sql`u.is_verified = true`,
            Prisma.sql`COALESCE(u.is_banned, false) = false`,
            Prisma.sql`(COALESCE(u.is_deactivated, false) = false OR (u.deactivated_until IS NOT NULL AND u.deactivated_until <= now()))`,
            Prisma.sql`u.full_name IS NOT NULL AND TRIM(u.full_name) != ''`,
            Prisma.sql`u.age IS NOT NULL AND u.age >= 18`,
            Prisma.sql`u.gender IS NOT NULL`
        ];

        // Target Gender SQL Condition
        if (targetGenderCanonical === 'female') {
            conditions.push(Prisma.sql`LOWER(TRIM(u.gender)) IN ('female', 'woman', 'women', 'f')`);
        } else {
            conditions.push(Prisma.sql`LOWER(TRIM(u.gender)) IN ('male', 'man', 'men', 'm')`);
        }

        // Age
        if (filters.minAge && Number(filters.minAge) > 18) {
            conditions.push(Prisma.sql`u.age >= ${parseInt(String(filters.minAge), 10)}`);
        }
        if (filters.maxAge && Number(filters.maxAge) < 100) {
            conditions.push(Prisma.sql`u.age <= ${parseInt(String(filters.maxAge), 10)}`);
        }

        // Country & City/Region Location Filters
        if (filters.country) {
            const countryPatterns = getCountrySearchPatterns(String(filters.country));
            if (countryPatterns.length > 0) {
                const countryClauses = countryPatterns.map(pat =>
                    Prisma.sql`(u.location_name ILIKE ${pat} OR u.city ILIKE ${pat} OR u.state ILIKE ${pat} OR p.metadata->'location'->>'country' ILIKE ${pat})`
                );
                if (String(filters.country).toLowerCase() === 'india') {
                    conditions.push(Prisma.sql`(${Prisma.join(countryClauses, ' OR ')} OR COALESCE(NULLIF(TRIM(p.metadata->'location'->>'country'), ''), '') = '')`);
                } else {
                    conditions.push(Prisma.sql`(${Prisma.join(countryClauses, ' OR ')})`);
                }
            }
        }
        if (filters.location) {
            const locPatterns = getCountrySearchPatterns(String(filters.location));
            if (locPatterns.length > 1) {
                const patternClauses = locPatterns.map(pat =>
                    Prisma.sql`(u.location_name ILIKE ${pat} OR u.city ILIKE ${pat} OR u.state ILIKE ${pat} OR p.metadata->'location'->>'country' ILIKE ${pat})`
                );
                conditions.push(Prisma.sql`(${Prisma.join(patternClauses, ' OR ')})`);
            } else {
                const locPat = `%${filters.location}%`;
                conditions.push(Prisma.sql`(u.location_name ILIKE ${locPat} OR u.city ILIKE ${locPat} OR u.state ILIKE ${locPat} OR p.metadata->'location'->>'city' ILIKE ${locPat} OR p.metadata->'location'->>'state' ILIKE ${locPat} OR p.metadata->'location'->>'country' ILIKE ${locPat})`);
            }
        }

        // Profession (match canonical OR synonyms so e.g. Doctor also catches Physician/Medical/Dentist)
        if (filters.profession) {
            const profTerms = Array.from(new Set([filters.profession, ...(PROFESSION_SYNONYMS[filters.profession] || [])]));
            const profClauses = profTerms.map(term => Prisma.sql`p.metadata->'career'->>'profession' ILIKE ${`%${term}%`}`);
            conditions.push(Prisma.sql`(${Prisma.join(profClauses, ' OR ')})`);
        }

        // Mother Tongue (supports multi-select from FilterModal + single from AI)
        if (activeMotherTongues.length > 0) {
            const mtClauses = activeMotherTongues.map(lang => Prisma.sql`p.metadata->>'motherTongue' ILIKE ${`%${lang}%`}`);
            conditions.push(Prisma.sql`(${Prisma.join(mtClauses, ' OR ')})`);
        }

        // Religion, Caste, Gothra, Zodiac, Nakshatra, Manglik, Marital Status
        if (activeReligions.length > 0) {
            const relClauses = activeReligions.map(rel =>
                Prisma.sql`(p.metadata->'religion'->>'religion' ILIKE ${`%${rel}%`} OR p.metadata->'religion'->>'faith' ILIKE ${`%${rel}%`})`
            );
            conditions.push(Prisma.sql`(${Prisma.join(relClauses, ' OR ')})`);
        }
        if (filters.caste) {
            conditions.push(Prisma.sql`p.metadata->'religion'->>'caste' ILIKE ${`%${filters.caste}%`}`);
        }
        if (filters.gothra) {
            conditions.push(Prisma.sql`(p.metadata->'religion'->>'gothra' ILIKE ${`%${filters.gothra}%`} OR p.metadata->'horoscope'->>'gothra' ILIKE ${`%${filters.gothra}%`})`);
        }
        if (filters.zodiacSign) {
            conditions.push(Prisma.sql`p.metadata->'horoscope'->>'zodiacSign' ILIKE ${`%${filters.zodiacSign}%`}`);
        }
        if (filters.nakshatra) {
            conditions.push(Prisma.sql`p.metadata->'horoscope'->>'nakshatra' ILIKE ${`%${filters.nakshatra}%`}`);
        }
        if (filters.manglik) {
            conditions.push(Prisma.sql`COALESCE(p.metadata->'horoscope'->>'manglik', 'No') ILIKE ${`%${filters.manglik}%`}`);
        }
        if (activeMaritalStatuses.length > 0) {
            const maritalClauses = activeMaritalStatuses.flatMap(ms => {
                const lower = ms.toLowerCase();
                if (lower.includes('single') || lower.includes('never married')) {
                    return [
                        Prisma.sql`COALESCE(NULLIF(TRIM(p.metadata->>'maritalStatus'), ''), 'Single') ILIKE '%single%'`,
                        Prisma.sql`p.metadata->>'maritalStatus' ILIKE '%never married%'`
                    ];
                }
                return [Prisma.sql`p.metadata->>'maritalStatus' ILIKE ${`%${ms}%`}`];
            });
            conditions.push(Prisma.sql`(${Prisma.join(maritalClauses, ' OR ')})`);
        }
        if (filters.smoking) {
            conditions.push(Prisma.sql`COALESCE(NULLIF(TRIM(COALESCE(p.metadata->'lifestyle'->>'smoking', p.metadata->'lifestyle'->>'smoke', 'No')), ''), 'No') ILIKE ${`%${filters.smoking}%`}`);
        }
        if (filters.drinking) {
            conditions.push(Prisma.sql`COALESCE(NULLIF(TRIM(COALESCE(p.metadata->'lifestyle'->>'drinking', p.metadata->'lifestyle'->>'drink', 'No')), ''), 'No') ILIKE ${`%${filters.drinking}%`}`);
        }
        if (Array.isArray(filters.keywords) && filters.keywords.length > 0) {
            const kwClauses = filters.keywords.map((kw: string) => {
                const pat = `%${kw}%`;
                return Prisma.sql`(p.raw_prompt ILIKE ${pat} OR p.metadata->>'aboutMe' ILIKE ${pat} OR p.metadata->>'bio' ILIKE ${pat} OR p.metadata->'lifestyle'->>'hobbies' ILIKE ${pat} OR CAST(COALESCE(p.metadata->'interests', '[]'::jsonb) AS text) ILIKE ${pat} OR p.metadata->'career'->>'profession' ILIKE ${pat})`;
            });
            conditions.push(Prisma.sql`(${Prisma.join(kwClauses, ' OR ')})`);
        }

        const whereSql = Prisma.join(conditions, ' AND ');

        // Validate vector: must be an array of finite floats; skip cosine distance when queryVector is zero (filter-only search)
        const safeVector = queryVector.every(v => typeof v === 'number' && isFinite(v))
            ? queryVector
            : new Array(384).fill(0);
        const hasSemanticVector = safeVector.some(v => Math.abs(v) > 1e-6);
        const vectorString = `[${safeVector.join(',')}]`;
        const similarityExpr = hasSemanticVector
            ? Prisma.sql`1 - (p.embedding <=> ${vectorString}::vector)`
            : Prisma.sql`0.75`;
        const orderExpr = hasSemanticVector
            ? Prisma.sql`p.embedding <=> ${vectorString}::vector ASC`
            : Prisma.sql`(u.avatar_url IS NOT NULL AND u.avatar_url != '') DESC, u.created_at DESC`;

        console.log(`🚀 Executing AI Vector Search (semantic=${hasSemanticVector})...`);

        const rawResults: any[] = await prisma.$queryRaw<any[]>`
            SELECT 
                u.id, u.full_name, u.age, u.gender, u.city, u.state, u.location_name, u.avatar_url, u.is_premium,
                p.raw_prompt, p.metadata, p.photos,
                ${similarityExpr} AS ai_similarity
            FROM users u
            LEFT JOIN profiles p ON u.id = p.user_id
            WHERE ${whereSql}
            ORDER BY ${orderExpr}
            LIMIT 500
        `;

        // Map raw query results and tag strict matches before optional broad fallback
        const baseRows = (Array.isArray(rawResults) ? rawResults : [])
            .filter(r => !blockedSet.has(r.id))
            .map(r => ({
                ...r,
                _isStrictSql: true,
                profiles: {
                    raw_prompt: r.raw_prompt,
                    metadata: r.metadata,
                    photos: r.photos
                }
            }));

        const approvedStrictIds = await getApprovedVerificationUserIds(baseRows.map(c => c.id));
        const strictPassedRows = baseRows.filter(c => {
            const meta = (c.profiles?.metadata as any) || {};
            if (filters.verifiedOnly) {
                const isIdVerified = approvedStrictIds.has(c.id) || hasMetadataIdVerification(meta);
                if (!isIdVerified) return false;
            }
            if (filters.diet) {
                const normFilterDiet = AIMatchEngine.normalizeDiet(filters.diet);
                const normCandDiet = AIMatchEngine.normalizeDiet(meta.lifestyle?.diet);
                if (normFilterDiet && normCandDiet !== normFilterDiet) return false;
            }
            if (filters.minIncome) {
                const incVal = parseIncomeToComparableValue(meta.career?.income || '');
                if (incVal < Number(filters.minIncome)) return false;
            }
            if (activeEducationList.length > 0 && !matchesEducationRequirement(meta, activeEducationList)) {
                return false;
            }
            if (filters.minHeightInches && filters.maxHeightInches) {
                const profHeight = String(meta.height || '').toLowerCase();
                if (profHeight) {
                    const clean = profHeight.replace(/[^0-9.]/g, ' ').trim().split(/\s+/).map(Number);
                    const hIn = (profHeight.includes("'") || clean.length >= 2) ? (clean[0] * 12) + (clean[1] || 0)
                        : (clean[0] > 8 && clean[0] < 250) ? Math.round(clean[0] / 2.54)
                        : (clean[0] < 8 ? clean[0] * 12 : 0);
                    if (hIn > 0 && (hIn < filters.minHeightInches || hIn > filters.maxHeightInches)) return false;
                }
            }
            return true;
        });

        let rows: any[] = [...strictPassedRows];
        let isBroad = false;

        // Only relax criteria for free-text AI exploration when < 5 strict matches exist
        // Never silently violate explicit Smart Filters (FilterModal) with mismatched profiles!
        if (!hasManualFilters && rows.length < 5) {
            console.log("⚠️ Low Strict Results. Adding labeled broad AI suggestions...");
            isBroad = true;
            const relaxedConditions: Prisma.Sql[] = [
                Prisma.sql`u.id != ${userId}::uuid`,
                Prisma.sql`u.is_verified = true`,
                Prisma.sql`COALESCE(u.is_banned, false) = false`,
                Prisma.sql`(COALESCE(u.is_deactivated, false) = false OR (u.deactivated_until IS NOT NULL AND u.deactivated_until <= now()))`,
                Prisma.sql`u.full_name IS NOT NULL AND TRIM(u.full_name) != ''`,
                Prisma.sql`u.age IS NOT NULL AND u.age >= 18`,
                Prisma.sql`u.gender IS NOT NULL`
            ];
            if (targetGenderCanonical === 'female') relaxedConditions.push(Prisma.sql`LOWER(TRIM(u.gender)) IN ('female', 'woman', 'women', 'f')`);
            else if (targetGenderCanonical === 'male') relaxedConditions.push(Prisma.sql`LOWER(TRIM(u.gender)) IN ('male', 'man', 'men', 'm')`);

            const relaxedSql = Prisma.join(relaxedConditions, ' AND ');

            const broadResults: any[] = await prisma.$queryRaw<any[]>`
                SELECT 
                    u.id, u.full_name, u.age, u.gender, u.city, u.state, u.location_name, u.avatar_url, u.is_premium,
                    p.raw_prompt, p.metadata, p.photos,
                    ${similarityExpr} AS ai_similarity
                FROM users u
                LEFT JOIN profiles p ON u.id = p.user_id
                WHERE ${relaxedSql}
                ORDER BY ${orderExpr}
                LIMIT 60
            `;

            const existingIds = new Set(rows.map(r => r.id));
            const newRows = (Array.isArray(broadResults) ? broadResults : [])
                .filter(r => !existingIds.has(r.id) && !blockedSet.has(r.id))
                .map(r => ({
                    ...r,
                    _isStrictSql: false,
                    profiles: {
                        raw_prompt: r.raw_prompt,
                        metadata: r.metadata,
                        photos: r.photos
                    }
                }));
            rows = [...rows, ...newRows];
        }

        // 4. Scoring & Mapping (Heavy logic in JS)
        const parseHeightToInches = (hStr: string): number => {
            if (!hStr) return 0;
            const str = hStr.toLowerCase().replace(/[^0-9.]/g, ' ');
            const parts = str.trim().split(/\s+/).map(Number);
            if (hStr.includes("'") || parts.length >= 2) return (parts[0] * 12) + (parts[1] || 0);
            if (hStr.toLowerCase().includes('cm')) return Math.round(parts[0] / 2.54);
            if (parts.length === 1 && parts[0] < 8) return parts[0] * 12;
            return 0;
        };
        const parseIncome = (str: string): number => {
            if (!str) return 0;
            const nums = str.match(/(\d+)/);
            return nums ? parseInt(nums[0]) : 0;
        };

        const acceptedInteractions = await prisma.interactions.findMany({
            where: {
                OR: [
                    { from_user_id: userId, status: { in: ['accepted', 'connected'] } },
                    { to_user_id: userId, status: { in: ['accepted', 'connected'] } }
                ]
            },
            select: { from_user_id: true, to_user_id: true }
        });
        const connectedUserIds = new Set(
            acceptedInteractions.flatMap(i => [i.from_user_id, i.to_user_id]).filter(id => id !== userId)
        );

        const strictlyFilteredRows = rows.filter(c => isCandidateOfTargetGender(c, targetGenderCanonical));
        const approvedSearchIds = await getApprovedVerificationUserIds(strictlyFilteredRows.map(c => c.id));
        const scoredMatchesArray = await Promise.all(strictlyFilteredRows.map(async c => {
            const meta = (c.profiles?.metadata as any) || {};
            const isIdVerified = approvedSearchIds.has(c.id) || hasMetadataIdVerification(meta);
            // ... [Logic reused from original, copied below] ...
            // Safe Location Access
            let metaLoc = meta.location;
            const isMetaObj = metaLoc && typeof metaLoc === 'object';

            const metaCity = isMetaObj ? metaLoc.city : (typeof metaLoc === 'string' ? metaLoc : "");
            const metaDistrict = isMetaObj ? metaLoc.district : "";
            const metaState = isMetaObj ? metaLoc.state : "";
            const metaCountry = isMetaObj ? metaLoc.country : "";

            const userCity = c.city || c.location_name;

            // Concatenate available fields, including the new precise district
            const city = metaCity || userCity;
            const district = metaDistrict || c.district;
            const state = metaState || c.state;

            // Build the array and use a Set to remove duplicate names (e.g. City and District being the same)
            const rawParts = [city, district, state, metaCountry].filter(p => p && p !== "Unknown" && p !== "null");
            const parts = Array.from(new Set(rawParts));

            let locString = parts.length > 0 ? parts.join(", ") : "Global";

            // PERFORMANCE FIX: Removed synchronous geocoding loop block.

            const profileHeight = meta.height || "";
            const heightInches = parseHeightToInches(profileHeight);

            // Final STRICT match marker & online/photo refinements inside memory
            const isStrictRow = c._isStrictSql !== false;
            if (!isStrictRow && c._isStrictSql === false) {
                // Tag broad suggestions clearly
            }
            if (filters.minIncome && isStrictRow) {
                const incVal = parseIncomeToComparableValue(meta.career?.income || '');
                if (incVal < Number(filters.minIncome)) return null;
            }
            if (filters.profession && isStrictRow) {
                const synonyms = PROFESSION_SYNONYMS[filters.profession] || [];
                const prof = (meta.career?.profession || "").toLowerCase();
                const matchesProf = prof.includes(filters.profession.toLowerCase()) || synonyms.some((s: string) => prof.includes(s.toLowerCase()));
                if (!matchesProf) {
                    return null;
                }
            }

            // Multi-Dimensional Base Score via AIMatchEngine + Search Criteria Boost
            const aiEngineResult = AIMatchEngine.computeMatch(me, c);
            let score = Math.round((aiEngineResult.score * 0.65) + 25);
            const reasons: string[] = [...aiEngineResult.reasons];

            // Profession
            if (filters.profession) {
                const synonyms = PROFESSION_SYNONYMS[filters.profession] || [];
                const prof = (meta.career?.profession || "").toLowerCase();

                if (prof.includes(filters.profession.toLowerCase()) || synonyms.some((s: string) => prof.includes(s.toLowerCase()))) {
                    score += 20;
                    reasons.push("Career Match");
                }
            }

            // Location
            if (filters.location) {
                const loc = [c.location_name, c.city, c.state, meta.location?.city, meta.location?.state].join(" ").toLowerCase();
                if (loc.includes(filters.location.toLowerCase())) {
                    score += 20;
                    // reasons.push("Location Match");
                } else {
                    score -= 10;
                }
            }

            // Height
            if (filters.minHeightInches && filters.maxHeightInches) {
                if (heightInches >= filters.minHeightInches && heightInches <= filters.maxHeightInches) {
                    score += 20;
                    reasons.push(`Perfect Height (${profileHeight})`);
                } else if (heightInches > 0) {
                    const diff = Math.min(Math.abs(heightInches - filters.minHeightInches), Math.abs(heightInches - filters.maxHeightInches));
                    score -= (diff * 2);
                    if (score < 40) reasons.push(`Height Mismatch (${profileHeight})`);
                }
            }

            // Habits
            if (filters.smoking === 'No' && meta.lifestyle?.smoking === 'Yes') {
                score -= 30;
                reasons.push("Smoker (Mismatch)");
            }

            // Astrology & Diet Search Filter Boosts
            if (filters.zodiacSign && String(meta.horoscope?.zodiacSign || '').toLowerCase() === filters.zodiacSign.toLowerCase()) {
                score += 12;
                reasons.push(`♈ ${filters.zodiacSign}`);
            }
            if (filters.nakshatra && String(meta.horoscope?.nakshatra || '').toLowerCase().includes(filters.nakshatra.toLowerCase())) {
                score += 12;
                reasons.push(`⭐ ${filters.nakshatra}`);
            }
            if (filters.manglik) {
                const candManglik = String(meta.horoscope?.manglik || 'No').toLowerCase();
                if ((filters.manglik === 'No' && candManglik === 'no') || (filters.manglik === 'Yes' && candManglik === 'yes')) {
                    score += 10;
                }
            }
            if (filters.diet) {
                const normFilterDiet = AIMatchEngine.normalizeDiet(filters.diet);
                const normCandDiet = AIMatchEngine.normalizeDiet(meta.lifestyle?.diet);
                if (normFilterDiet && normCandDiet && normFilterDiet === normCandDiet) {
                    score += 10;
                    reasons.push("🥗 Diet Match");
                }
            }
            if (filters.drinking === 'No' && String(meta.lifestyle?.drinking || meta.lifestyle?.drink || '').toLowerCase() === 'yes') {
                score -= 20;
            }

            // Keyword/Hobby Search Boost (reads interests[], meta.hobbies[], and lifestyle.hobbies string)
            if (filters.keywords && filters.keywords.length > 0) {
                const bio = ((c.profiles?.raw_prompt || "") + " " + (meta.aboutMe || "") + " " + (meta.expectations || "")).toLowerCase();
                const candHobbies = AIMatchEngine.extractHobbies(meta).map(h => h.key + " " + h.label.toLowerCase());
                let keyMatchCount = 0;
                filters.keywords.forEach((k: string) => {
                    const kw = k.toLowerCase();
                    if (bio.includes(kw) || candHobbies.some((h: string) => h.includes(kw))) keyMatchCount++;
                });
                if (keyMatchCount > 0) {
                    score += (keyMatchCount * 10);
                    reasons.push(`${keyMatchCount} Interest Match${keyMatchCount > 1 ? 'es' : ''}`);
                }
            }

            // Photo quality penalty — only null/DiceBear users (no photo at all).
            // base64 photos render fine in browser — no penalty.
            if (!c.avatar_url || c.avatar_url.includes('dicebear')) {
                score -= 20;
            }

            // Age Priority improvements:
            // 1. Deprioritize male candidates whose age is greater than 40
            if (c.gender && c.gender.toLowerCase() === 'male' && c.age && c.age > 40) {
                score -= 15;
            }

            // 2. Similar age group match & Age gap penalties
            if (me.age && c.age) {
                const ageDiff = Math.abs(me.age - c.age);
                if (ageDiff <= 3) {
                    score += 10;
                } else if (ageDiff >= 12) {
                    score -= 20;
                } else if (ageDiff >= 8) {
                    score -= 10;
                }
            }

            // 3. Cultural & Mother Tongue compatibility
            const mt1 = meMeta.motherTongue || "";
            const mt2 = meta.motherTongue || "";
            if (mt1 && mt2 && mt1 !== "Unknown" && mt1 === mt2) {
                score += 10;
                reasons.push("Same Mother Tongue");
            }

            // 4. Education level match
            const edu1 = meMeta.career?.educationLevel || "";
            const edu2 = meta.career?.educationLevel || "";
            if (edu1 && edu2 && edu1 === edu2) {
                score += 10;
                reasons.push("Education Match");
            }

            // 5. Smoking compatibility
            const meSmoking = meMeta.lifestyle?.smoking || meMeta.lifestyle?.smoke;
            const cSmoking = meta.lifestyle?.smoking || meta.lifestyle?.smoke;
            if (meSmoking === 'No' && cSmoking === 'Yes') {
                score -= 15;
            }

            const rawPhotoList = extractPhotosList(c.profiles, meta, c.avatar_url);
            const sanitizedPhotos = rawPhotoList.map((p: string) => sanitizePhotoUrl(p, c.full_name || c.id)).filter(Boolean);
            const mainPhoto = sanitizePhotoUrl(
                (sanitizedPhotos.length > 0 ? sanitizedPhotos[0] : null) || (c.avatar_url && c.avatar_url.trim() ? c.avatar_url : null),
                c.full_name || c.id
            );
            const finalPhotos = sanitizedPhotos.length > 0 ? sanitizedPhotos : [mainPhoto];
            const validPhotos = finalPhotos.filter((p: string) => hasValidPhoto(p));
            const candidatePhotoCount = validPhotos.length;
            const candidateHasPhoto = candidatePhotoCount > 0 || hasValidPhoto(c.avatar_url || (c.profiles?.photos as any)?.[0] || meta.photos?.[0]);

            if (candidatePhotoCount >= 3) {
                score += 25;
                reasons.push("📸 Multi-Photo Verified (3+ Photos)");
            } else if (candidatePhotoCount === 2) {
                score += 15;
                reasons.push("📸 Multi-Photo Profile (2 Photos)");
            } else if (candidateHasPhoto) {
                score += 5;
            } else {
                score -= 25;
            }

            const hobbiesList = Array.isArray(meta.interests) && meta.interests.length > 0
                ? meta.interests
                : (typeof meta.lifestyle?.hobbies === 'string'
                    ? meta.lifestyle.hobbies.split(',').map((s: string) => s.trim()).filter(Boolean)
                    : (Array.isArray(meta.lifestyle?.hobbies) ? meta.lifestyle.hobbies : []));

            const profileId = c.referral_code ? `LP-${c.referral_code.toUpperCase()}` : `LP-${c.id.replace(/-/g, '').substring(0, 8).toUpperCase()}`;
            const handle = `@${c.full_name ? c.full_name.toLowerCase().replace(/[^a-z0-9]/g, '') : 'member'}${c.referral_code ? '_' + c.referral_code.toLowerCase().slice(-4) : ''}`;
            const isBlurred = isPhotoPrivacyShieldEnabled(meta) && !connectedUserIds.has(c.id) && c.id !== userId;

            return {
                id: c.id,
                profile_id: profileId,
                handle: handle,
                referral_code: c.referral_code || null,
                name: c.full_name || 'Member',
                age: c.age,
                gender: c.gender || (meta.gender as string) || (targetGenderCanonical === 'female' ? 'Female' : 'Male'),
                height: meta.height || "Not Specified",
                location: locString,
                location_data: metaLoc || null,
                role: meta.career?.profession || "Member",
                profession: meta.career?.profession || "",
                education: meta.career?.education || meta.career?.educationLevel || "",
                maritalStatus: meta.maritalStatus || "Single",
                motherTongue: meta.motherTongue || "",
                photoUrl: isBlurred ? '/avatar-fallback.svg' : mainPhoto,
                photoCount: candidatePhotoCount,
                hasValidPhoto: candidateHasPhoto,
                score: Math.max(1, Math.min(score, 99)),
                match_reasons: Array.from(new Set(reasons.length > 0 ? reasons : isBroad ? ["Broader Match"] : ["AI Suggestion"])),
                analysis: {
                    emotional: aiEngineResult.dimensions.personality,
                    vision: aiEngineResult.dimensions.values,
                    lifestyle: aiEngineResult.dimensions.lifestyle,
                    cosmic: aiEngineResult.dimensions.cosmic,
                    overall: aiEngineResult.dimensions.overall
                },
                ai_icebreaker: aiEngineResult.icebreaker,
                ai_strengths: aiEngineResult.strengths,
                isOnline: isUserOnline(c.id),
                last_seen_at: resolveLatestActivityAt(meta.last_seen_at, meta.last_active_at, c.created_at), // Fixed ID issue
                summary: generateSmartSummary(
                    Math.min(99, (c.avatar_url && !c.avatar_url.startsWith('data:') && !c.avatar_url.includes('dicebear')) ? score + 40 : score),
                    reasons,
                    meta,
                    c.profiles?.raw_prompt || meta.aboutMe || "",
                    me,
                    c
                ),
                reels: isBlurred ? [] : (meta.reels || []),
                photos: isBlurred ? [] : finalPhotos,
                career: meta.career || {},
                family: meta.family || {},
                religion: meta.religion || {},
                horoscope: (() => {
                    const candAstro = astrologyService.resolveUserAstrology({
                        id: c.id,
                        full_name: c.full_name,
                        dob: meta.dob || c.dob,
                        horoscope: meta.horoscope,
                        astrology: meta.astrology,
                        religion: meta.religion
                    });
                    return {
                        ...meta.horoscope,
                        zodiacSign: meta.horoscope?.zodiacSign || candAstro.zodiacSign,
                        nakshatra: meta.horoscope?.nakshatra || candAstro.nakshatra,
                        rashi: candAstro.rashi,
                        rashiLord: candAstro.rashiLord,
                        gana: candAstro.gana,
                        yoni: candAstro.yoni,
                        nadi: candAstro.nadi
                    };
                })(),
                lifestyle: {
                    ...meta.lifestyle,
                    smoking: meta.lifestyle?.smoking || meta.lifestyle?.smoke || "No",
                    smoke: meta.lifestyle?.smoke || meta.lifestyle?.smoking || "No",
                    drinking: meta.lifestyle?.drinking || meta.lifestyle?.drink || "No",
                    drink: meta.lifestyle?.drink || meta.lifestyle?.drinking || "No",
                    hobbies: Array.isArray(meta.lifestyle?.hobbies) ? meta.lifestyle.hobbies.join(', ') : (meta.lifestyle?.hobbies || hobbiesList.join(', '))
                },
                partnerPreferences: meta.partnerPreferences || {},
                aboutMe: (c.profiles?.raw_prompt && c.profiles.raw_prompt.trim()) || meta.aboutMe || meta.bio || "",
                bio: meta.bio || meta.aboutMe || (c.profiles?.raw_prompt && c.profiles.raw_prompt.trim()) || "",
                expectations: meta.expectations || "",
                prompt: c.profiles?.raw_prompt || "",
                dob: meta.dob || null,
                interests: hobbiesList,
                stories: redactStoriesIfBlurred(
                    mergeStoriesHelper((c.profiles?.stories as any[]) || [], (meta?.stories as any[]) || []),
                    isBlurred
                ),
                phone: (me.is_premium && connectedUserIds.has(c.id)) ? (c.phone || meta.phone) : null,
                email: (me.is_premium && connectedUserIds.has(c.id)) ? (c.email || meta.email) : null,
                voiceBioUrl: c.voice_bio_url || null,
                kundli: astrologyService.calculateCompatibility(
                    { id: me.id, full_name: me.full_name, dob: meMeta.dob, horoscope: meMeta.horoscope, astrology: meMeta.astrology, religion: meMeta.religion },
                    { id: c.id, full_name: c.full_name, dob: meta.dob || c.dob, horoscope: meta.horoscope, astrology: meta.astrology, religion: meta.religion }
                ),
                isVerified: isIdVerified,
                isStrictMatch: c._isStrictSql !== false,
                isBroadFallback: c._isStrictSql === false,
                isPremium: c.is_premium || false,
                created_at: c.created_at ? new Date(c.created_at).toISOString() : null,
                photo_privacy: meta.photo_privacy || meta.photoPrivacy || 'public',
                isBlurred,
                managed_by: meta.managed_by || meta.managedBy || 'Self'
            };
        }));

        const scoredMatches = scoredMatchesArray.filter(m => m !== null);

        // Final Output - Return all scored matches (up to 500)
        const finalMatches = scoredMatches.map((m: any) => ({
            ...m,
            isOnline: m.id ? isUserOnline(m.id) : (m.user_id ? isUserOnline(m.user_id) : false),
            analysis: {
                emotional: m.analysis?.emotional || Math.round((typeof m.ai_similarity === 'number' && m.ai_similarity > 0 ? m.ai_similarity : 0.72) * 100),
                vision: m.analysis?.vision || Math.round((typeof m.ai_similarity === 'number' && m.ai_similarity > 0 ? m.ai_similarity : 0.75) * 100)
            }
        }));

        // Map Direct Exact Candidates (ID / Name / Handle Match) with strict gender guard
        const validExactCandidates = exactCandidates.filter(c => isCandidateOfTargetGender(c, targetGenderCanonical));
        const approvedExactIds = await getApprovedVerificationUserIds(validExactCandidates.map(c => c.id));
        const mappedExact = validExactCandidates.map(c => {
            const meta = (c.profiles?.metadata as any) || {};
            const isIdVerified = approvedExactIds.has(c.id) || hasMetadataIdVerification(meta);
            const profileId = c.referral_code ? `LP-${c.referral_code.toUpperCase()}` : `LP-${c.id.replace(/-/g, '').substring(0, 8).toUpperCase()}`;
            const handle = `@${c.full_name ? c.full_name.toLowerCase().replace(/[^a-z0-9]/g, '') : 'member'}${c.referral_code ? '_' + c.referral_code.toLowerCase().slice(-4) : ''}`;
            const rawPhotoList = extractPhotosList(c.profiles, meta, c.avatar_url);
            const sanitizedPhotos = rawPhotoList.map((p: string) => sanitizePhotoUrl(p, c.full_name || c.id)).filter(Boolean);
            const mainPhoto = sanitizePhotoUrl(
                (sanitizedPhotos.length > 0 ? sanitizedPhotos[0] : null) || (c.avatar_url && c.avatar_url.trim() ? c.avatar_url : null),
                c.full_name || c.id
            );
            const finalPhotos = sanitizedPhotos.length > 0 ? sanitizedPhotos : [mainPhoto];

            const matchRecord = c.matches_matches_user_b_idTousers?.[0];
            const sentRequest = c.interactions_interactions_to_user_idTousers?.[0];
            const receivedRequest = c.interactions_interactions_from_user_idTousers?.[0];
            let matchStatus = resolveMatchStatus(sentRequest?.status, receivedRequest?.status);
            const isExactConnected = connectedUserIds.has(c.id) || matchStatus === 'accepted' || matchStatus === 'connected';
            if (isExactConnected && matchStatus !== 'accepted' && matchStatus !== 'connected') {
                matchStatus = 'connected';
            }

            const locString = [c.city, c.district, c.state, meta.location?.country].filter(Boolean).join(', ') || c.location_name || "Global";
            const isBlurred = isPhotoPrivacyShieldEnabled(meta) && !isExactConnected && c.id !== userId;

            return {
                id: c.id,
                profile_id: profileId,
                handle: handle,
                referral_code: c.referral_code || null,
                name: c.full_name || 'Member',
                age: c.age,
                gender: c.gender || (meta.gender as string) || (targetGenderCanonical === 'female' ? 'Female' : 'Male'),
                height: meta.height || "Not Specified",
                location: locString,
                location_data: meta.location || null,
                role: meta.career?.profession || "Member",
                profession: meta.career?.profession || "",
                education: meta.career?.education || meta.career?.educationLevel || "",
                maritalStatus: meta.maritalStatus || "Single",
                motherTongue: meta.motherTongue || "",
                photoUrl: isBlurred ? '/avatar-fallback.svg' : mainPhoto,
                hasValidPhoto: hasValidPhoto(c.avatar_url || (c.profiles?.photos as any)?.[0] || meta.photos?.[0]),
                score: 99,
                is_exact_match: true,
                match_reasons: ["🎯 Exact Profile Match"],
                analysis: { emotional: 99, vision: 99 },
                isOnline: isUserOnline(c.id),
                last_seen_at: resolveLatestActivityAt(meta.last_seen_at, meta.last_active_at, c.created_at),
                summary: `🎯 **Exact Profile Match** for "${rawQuery}".`,
                reels: isBlurred ? [] : (meta.reels || []),
                photos: isBlurred ? [] : finalPhotos,
                career: meta.career || {},
                family: meta.family || {},
                religion: meta.religion || {},
                horoscope: (() => {
                    const candAstro = astrologyService.resolveUserAstrology({
                        id: c.id,
                        full_name: c.full_name,
                        dob: meta.dob || c.dob,
                        horoscope: meta.horoscope,
                        astrology: meta.astrology,
                        religion: meta.religion
                    });
                    return {
                        ...meta.horoscope,
                        zodiacSign: meta.horoscope?.zodiacSign || candAstro.zodiacSign,
                        nakshatra: meta.horoscope?.nakshatra || candAstro.nakshatra,
                        rashi: candAstro.rashi,
                        rashiLord: candAstro.rashiLord,
                        gana: candAstro.gana,
                        yoni: candAstro.yoni,
                        nadi: candAstro.nadi
                    };
                })(),
                lifestyle: meta.lifestyle || {},
                partnerPreferences: meta.partnerPreferences || {},
                aboutMe: (c.profiles?.raw_prompt && c.profiles.raw_prompt.trim()) || meta.aboutMe || meta.bio || "",
                bio: meta.bio || meta.aboutMe || (c.profiles?.raw_prompt && c.profiles.raw_prompt.trim()) || "",
                expectations: meta.expectations || "",
                prompt: c.profiles?.raw_prompt || "",
                dob: meta.dob || null,
                stories: redactStoriesIfBlurred(mergeStoriesHelper((c.profiles?.stories as any[]) || [], (meta.stories as any[]) || []), isBlurred),
                match_status: matchStatus,
                incoming_interaction_id: matchStatus === 'received_pending' ? (receivedRequest?.id || null) : null,
                is_liked: matchRecord?.is_liked || false,
                isVerified: isIdVerified,
                isPremium: c.is_premium || false,
                phone: (me.is_premium && (matchStatus === 'accepted' || matchStatus === 'connected')) ? (c.phone || meta.phone) : null,
                email: (me.is_premium && (matchStatus === 'accepted' || matchStatus === 'connected')) ? (c.email || meta.email) : null,
                voiceBioUrl: c.voice_bio_url || null,
                kundli: astrologyService.calculateCompatibility(
                    { id: me.id, full_name: me.full_name, dob: meMeta.dob, horoscope: meMeta.horoscope, astrology: meMeta.astrology, religion: meMeta.religion },
                    { id: c.id, full_name: c.full_name, dob: meta.dob || c.dob, horoscope: meta.horoscope, astrology: meta.astrology, religion: meta.religion }
                ),
                photo_privacy: meta.photo_privacy || meta.photoPrivacy || 'public',
                isBlurred,
                managed_by: meta.managed_by || meta.managedBy || 'Self'
            };
        });

        // Batch Query for Likes & Interactions Status
        const candidateIds = finalMatches.map(m => m.id);
        const [likes, interactions] = await Promise.all([
            prisma.matches.findMany({
                where: {
                    user_a_id: userId,
                    user_b_id: { in: candidateIds }
                },
                select: { user_b_id: true, is_liked: true }
            }),
            prisma.interactions.findMany({
                where: {
                    OR: [
                        { from_user_id: userId, to_user_id: { in: candidateIds } },
                        { from_user_id: { in: candidateIds }, to_user_id: userId }
                    ],
                    type: 'REQUEST'
                },
                select: { id: true, from_user_id: true, to_user_id: true, status: true }
            })
        ]);

        const likeMap = new Map(likes.map(l => [l.user_b_id, l.is_liked]));
        const sentStatusMap = new Map<string, string>();
        const receivedReqMap = new Map<string, { id?: string; status: string }>();
        interactions.forEach(i => {
            if (i.from_user_id === userId && i.to_user_id) {
                sentStatusMap.set(i.to_user_id, i.status || '');
            } else if (i.to_user_id === userId && i.from_user_id) {
                receivedReqMap.set(i.from_user_id, { id: i.id, status: i.status || '' });
            }
        });

        const finalMatchesWithStatus = finalMatches.map(m => {
            const received = receivedReqMap.get(m.id);
            let resolvedStatus = resolveMatchStatus(sentStatusMap.get(m.id), received?.status);
            if (connectedUserIds.has(m.id) && resolvedStatus !== 'accepted' && resolvedStatus !== 'connected') {
                resolvedStatus = 'connected';
            }
            return {
                ...m,
                match_status: resolvedStatus,
                incoming_interaction_id: resolvedStatus === 'received_pending' ? (received?.id || null) : null,
                is_liked: likeMap.get(m.id) || false
            };
        });

        // Optional runtime online / multi-photo filter flags
        const runtimeFilteredAi = finalMatchesWithStatus.filter(m => {
            if (filters.onlineOnly && !m.isOnline) return false;
            if (filters.multiPhotoOnly && getPhotoTier(m) < 2) return false;
            return true;
        });

        // Prepend exact matches and deduplicate with vector search results
        const exactIds = new Set(mappedExact.map(e => e.id));
        const deduplicatedAi = runtimeFilteredAi.filter(m => !exactIds.has(m.id));
        // Always rank strict matches BEFORE any broad AI fallback suggestions, then photo tier, online & compatibility
        deduplicatedAi.sort((a: any, b: any) => {
            const strictA = Number(Boolean(a.isStrictMatch));
            const strictB = Number(Boolean(b.isStrictMatch));
            if (strictA !== strictB) return strictB - strictA;
            const tierA = getPhotoTier(a);
            const tierB = getPhotoTier(b);
            if (tierA !== tierB) return tierB - tierA;
            if (a.isOnline && !b.isOnline) return -1;
            if (!a.isOnline && b.isOnline) return 1;
            return (b.score || 0) - (a.score || 0);
        });
        const combined = [
            ...mappedExact.map(e => ({ ...e, isStrictMatch: true, isBroadFallback: false })),
            ...deduplicatedAi
        ];
        const strictCount = combined.filter(m => m.isStrictMatch !== false).length;
        const hasBroadFallback = Boolean(isBroad && combined.some(m => m.isBroadFallback));
        trackFeatureActivity('ai_search', {
            userId,
            req,
            action: 'search_query',
            metadata: {
                results_count: combined.length,
                strict_count: strictCount,
                has_zero_results: combined.length === 0
            },
            throttleMs: 5_000
        }).catch(() => {});

        res.json({
            matches: combined,
            filters,
            total_count: combined.length,
            strict_count: strictCount,
            is_broad_fallback: hasBroadFallback
        });

    } catch (e) {
        console.error("Search Error", e);
        res.status(500).json({ error: "Search failed" });
    }
});

// 4. GET PDF Report (Premium / Free)
router.get('/:id/report', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const { id } = req.params; // Partner ID

        // 1. Fetch Both Profiles
        const p1 = await prisma.users.findUnique({ where: { id: userId }, include: { profiles: true } });
        const p2 = await prisma.users.findUnique({ where: { id: id }, include: { profiles: true } });

        const p2Deactivated = Boolean(p2?.is_deactivated) && (!p2?.deactivated_until || new Date(p2.deactivated_until) > new Date());
        if (!p1 || !p2 || p2.is_banned || p2Deactivated) {
            return res.status(404).json({ error: "Profiles not found" });
        }

        if (id !== userId) {
            const blocked = await prisma.blocks.findFirst({
                where: {
                    OR: [
                        { blocker_id: userId, blocked_id: id },
                        { blocker_id: id, blocked_id: userId }
                    ]
                },
                select: { blocker_id: true }
            });
            if (blocked) {
                return res.status(403).json({ error: "Report unavailable" });
            }
        }

        const profileA = { ...((p1.profiles?.metadata as any) || {}), full_name: p1.full_name, age: p1.age };
        const profileB = { ...((p2.profiles?.metadata as any) || {}), full_name: p2.full_name, age: p2.age };

        // 2. Set Headers
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=compatibility_report_${id}.pdf`);

        trackFeatureActivity('ai_spotlight', { userId, req, action: 'download_pdf_report', throttleMs: 60_000 }).catch(() => {});

        // 3. Generate PDF
        const { generatePDFReport } = await import('../services/reportGenerator');
        await generatePDFReport(profileA, profileB, res);

    } catch (e: any) {
        console.error("Report Gen Error", e);
        res.status(500).json({ error: "Failed to generate report" });
    }
});

export default router;

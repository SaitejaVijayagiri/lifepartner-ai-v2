import { EDUCATION_SYNONYMS } from './searchSynonyms';
import { sanitizePhotoUrl, extractPhotosList, isPhotoPrivacyShieldEnabled } from './photoUrl';
import { resolveLatestActivityAt, isWithinHours } from './activity';

/**
 * Checks whether an avatar URL represents a real user photo (not a DiceBear placeholder).
 */
export const hasValidPhoto = (avatarUrl: string | null | undefined): boolean => {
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

    // Infer from partner preferences if user's own gender is unset (word boundaries prevent 'female' matching 'male' and 'women' matching 'men')
    const lookingFor = String(meta?.partnerPreferences?.gender || meta?.looking_for || '').trim().toLowerCase();
    if (/\b(female|bride|girl|woman|women)\b/i.test(lookingFor)) {
        return 'male'; // Seeking females, so viewer is treated as male
    }
    if (/\b(male|groom|boy|man|men)\b/i.test(lookingFor)) {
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

export const generateSmartSummary = (score: number, reasons: string[], meta: any, bio: string, p1: any, p2: any) => {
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

export const calculateHaversineKm = (lat1: number, lng1: number, lat2: number, lng2: number): number | null => {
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

export const getCountrySearchPatterns = (country: string): string[] => {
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

export function parseIncomeToComparableValue(rawIncome: unknown): number {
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

export function matchesEducationRequirement(meta: any, requiredEducation: string[]): boolean {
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

/**
 * Builds a consistent radar member payload for both onlineNow and activeTodayMembers.
 */
export function formatRadarMemberPayload(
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

/**
 * Normalizes and merges AI-parsed natural language filters with structured Smart Filter selections.
 */
export function normalizeSearchPayloadFilters(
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

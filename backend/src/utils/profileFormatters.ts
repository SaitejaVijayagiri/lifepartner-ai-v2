import { AstrologyService } from '../services/astrology';
import { sanitizePhotoUrl } from './photoUrl';
import { hasMetadataIdVerification } from './idVerification';
import { normalizeGender } from './gender';
import { mergeStoriesHelper } from './story';

const astrologyService = new AstrologyService();

export function calculateProfileCompleteness(user: any, meta: any = {}, photos: any[] = [], isIdVerifiedOverride?: boolean) {
    let score = 0;
    const missingSections: Array<{ key: string; label: string; points: number; actionUrl: string }> = [];

    // 1. Basic Identity (20 points)
    if (user?.full_name && user?.age && user?.gender && (user?.location_name || meta?.location?.city)) {
        score += 20;
    } else {
        missingSections.push({
            key: 'identity',
            label: 'Basic Info (Age, Gender, City)',
            points: 20,
            actionUrl: '/onboarding'
        });
    }

    // 2. Photos (25 points) — Requires real photos beyond default fallback
    const photoCount = Array.isArray(photos) ? photos.length : 0;
    const hasAvatar = user?.avatar_url && !user.avatar_url.includes('dicebear');
    if (photoCount >= 2 || (photoCount >= 1 && hasAvatar)) {
        score += 25;
    } else if (photoCount >= 1 || hasAvatar) {
        score += 15;
        missingSections.push({
            key: 'photos',
            label: 'Upload 2+ Profile Photos (+50 Coins)',
            points: 10,
            actionUrl: '/onboarding'
        });
    } else {
        missingSections.push({
            key: 'photos',
            label: 'Upload Profile Photos (+50 Coins)',
            points: 25,
            actionUrl: '/onboarding'
        });
    }

    // 3. Career & Education (15 points)
    const hasProfession = Boolean(meta?.career?.profession);
    const hasEduOrIncome = Boolean(meta?.career?.education || meta?.career?.income);
    if (hasProfession && hasEduOrIncome) {
        score += 15;
    } else if (hasProfession || hasEduOrIncome) {
        score += 8;
        missingSections.push({
            key: 'career',
            label: 'Add Education & Income Range',
            points: 7,
            actionUrl: '/onboarding'
        });
    } else {
        missingSections.push({
            key: 'career',
            label: 'Career, Education & Income',
            points: 15,
            actionUrl: '/onboarding'
        });
    }

    // 4. Religion, Community & Vedic Astrology (15 points)
    const hasReligion = Boolean((meta?.religion?.religion && meta.religion.religion !== 'Not Specified') || meta?.religion?.faith);
    const hasHoroscope = Boolean(meta?.horoscope?.zodiacSign || meta?.horoscope?.nakshatra || meta?.dob || meta?.horoscope?.manglik);
    if (hasReligion && hasHoroscope) {
        score += 15;
    } else if (hasReligion || hasHoroscope) {
        score += 8;
        missingSections.push({
            key: 'horoscope',
            label: hasHoroscope ? 'Add Faith & Mother Tongue' : 'Add Zodiac, Nakshatra & DOB',
            points: 7,
            actionUrl: '/onboarding'
        });
    } else {
        missingSections.push({
            key: 'horoscope',
            label: 'Faith, Zodiac & Horoscope Details',
            points: 15,
            actionUrl: '/onboarding'
        });
    }

    // 5. Lifestyle & Hobbies (15 points)
    const hasDiet = Boolean(meta?.lifestyle?.diet);
    const hasHobbies = Boolean((Array.isArray(meta?.interests) && meta.interests.length > 0) || (typeof meta?.lifestyle?.hobbies === 'string' && meta.lifestyle.hobbies.trim().length > 0));
    if (hasDiet && hasHobbies) {
        score += 15;
    } else if (hasDiet || hasHobbies) {
        score += 8;
        missingSections.push({
            key: 'lifestyle',
            label: hasHobbies ? 'Add Diet & Habits' : 'Add Hobbies & Interests',
            points: 7,
            actionUrl: '/onboarding'
        });
    } else {
        missingSections.push({
            key: 'lifestyle',
            label: 'Diet, Habits & Hobbies',
            points: 15,
            actionUrl: '/onboarding'
        });
    }

    // 6. About Me & Partner Expectations (10 points)
    const bioText = meta?.aboutMe || meta?.bio || user?.profiles?.raw_prompt || "";
    const hasExpectations = Boolean(
        meta?.expectations ||
        meta?.partnerPreferences?.ageRange ||
        meta?.partnerPreferences?.location
    );
    if (bioText.trim().length >= 10 && hasExpectations) {
        score += 10;
    } else if (bioText.trim().length >= 10 || hasExpectations) {
        score += 5;
        missingSections.push({
            key: 'bio',
            label: hasExpectations ? 'Write About Me Bio' : 'Set Partner Age & Location Expectations',
            points: 5,
            actionUrl: '/onboarding'
        });
    } else {
        missingSections.push({
            key: 'bio',
            label: 'About Me & Partner Expectations',
            points: 10,
            actionUrl: '/onboarding'
        });
    }

    // Badge Level Requirements:
    // Gold Verified requires BOTH 90%+ completeness AND true ID verification!
    const isUserVerified = typeof isIdVerifiedOverride === 'boolean' ? isIdVerifiedOverride : hasMetadataIdVerification(meta);
    let badgeLevel = 'Basic';
    if (score >= 90 && isUserVerified) {
        badgeLevel = 'Gold Verified';
    } else if (score >= 70) {
        badgeLevel = 'Silver';
    }

    return {
        completenessScore: score,
        missingSections,
        badgeLevel,
        isComplete: score >= 90
    };
}

/**
 * Safely deep-merges profile metadata updates into existing metadata.
 * - If an update field is undefined, preserves existing field.
 * - Deep merges nested plain objects (career, religion, horoscope, family, lifestyle, partnerPreferences, location).
 * - Arrays and primitives replace old values when provided.
 */
export function deepMergeMeta(existing: any, updates: any): any {
    const result: Record<string, any> = { ...(existing || {}) };
    if (!updates || typeof updates !== 'object') return result;

    for (const [key, val] of Object.entries(updates)) {
        if (val === undefined) continue;
        if (val && typeof val === 'object' && !Array.isArray(val)) {
            result[key] = {
                ...(result[key] && typeof result[key] === 'object' && !Array.isArray(result[key]) ? result[key] : {}),
                ...val
            };
        } else {
            result[key] = val;
        }
    }
    return result;
}

export function formatFullProfile(user: any, profileRecord: any, isIdVerifiedOverride?: boolean): any {
    if (!user) return null;
    const meta: any = profileRecord?.metadata || {};
    const photosList = (profileRecord?.photos as any[]) || meta.photos || [];
    const isIdVerified = typeof isIdVerifiedOverride === 'boolean' ? isIdVerifiedOverride : hasMetadataIdVerification(meta);

    const completeness = calculateProfileCompleteness(user, meta, photosList, isIdVerified);

    const fallbackCountry = (() => {
        if (meta.location?.country) return meta.location.country;
        const locName = String(user.location_name || '').trim();
        if (locName && !locName.includes(',')) {
            const cNames = ['united states', 'usa', 'united kingdom', 'uk', 'canada', 'australia', 'uae', 'united arab emirates', 'singapore', 'germany', 'france', 'ireland', 'saudi arabia', 'qatar', 'malaysia', 'japan', 'south korea'];
            if (cNames.includes(locName.toLowerCase())) return locName;
        }
        return "India";
    })();
    const locationObj = {
        city: meta.location?.city || user.city || user.location_name || "",
        district: meta.location?.district || user.district || "",
        state: meta.location?.state || user.state || "",
        country: fallbackCountry,
        lat: meta.location?.lat,
        lng: meta.location?.lng,
        live_enabled: meta.location?.live_enabled !== false && meta.location?.live_enabled !== 'false'
    };

    const hobbiesList = Array.isArray(meta.interests) && meta.interests.length > 0
        ? meta.interests
        : (typeof meta.lifestyle?.hobbies === 'string'
            ? meta.lifestyle.hobbies.split(',').map((s: string) => s.trim()).filter(Boolean)
            : (Array.isArray(meta.lifestyle?.hobbies) ? meta.lifestyle.hobbies : (profileRecord?.traits as any)?.hobbies || []));

    let resolvedAge = user.age;
    if (!resolvedAge || isNaN(resolvedAge)) {
        if (meta.dob) {
            const birthDate = new Date(meta.dob);
            const today = new Date();
            let calculatedAge = today.getFullYear() - birthDate.getFullYear();
            const m = today.getMonth() - birthDate.getMonth();
            if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
                calculatedAge--;
            }
            if (calculatedAge >= 18 && calculatedAge <= 100) {
                resolvedAge = calculatedAge;
            }
        } else if (meta.age && parseInt(meta.age) >= 18) {
            resolvedAge = parseInt(meta.age);
        }
    }

    let resolvedGender = user.gender;
    if (!resolvedGender && meta.gender) {
        resolvedGender = String(meta.gender).trim();
    }
    if (resolvedGender) {
        resolvedGender = normalizeGender(resolvedGender) ?? resolvedGender;
    }

    const resolvedName = user.full_name || meta.name || user.email?.split('@')[0] || "Member";
    const isFemaleResolved = resolvedGender === 'Female';

    const isOnboardingCompleted = Boolean(
        meta.onboarding_completed === true ||
        (meta.onboarding_completed !== false && (meta.bio || meta.aboutMe || profileRecord?.raw_prompt) && photosList.length > 0 && resolvedAge && resolvedGender && (locationObj.city || user.city))
    );

    return {
        id: user.id,
        userId: user.id,
        name: resolvedName,
        full_name: resolvedName,
        email: user.email,
        age: resolvedAge,
        gender: resolvedGender,
        onboarding_completed: isOnboardingCompleted,
        location: locationObj,
        city: locationObj.city,
        district: locationObj.district,
        state: locationObj.state,
        country: locationObj.country,

        career: {
            profession: meta.career?.profession || "",
            company: meta.career?.company || "",
            education: meta.career?.education || meta.career?.educationLevel || "",
            college: meta.career?.college || "",
            degree: meta.career?.degree || "",
            income: meta.career?.income || ""
        },
        profession: meta.career?.profession || "",
        education: meta.career?.education || meta.career?.educationLevel || "",
        family: meta.family || {},
        lifestyle: {
            ...meta.lifestyle,
            smoking: meta.lifestyle?.smoking || meta.lifestyle?.smoke || "No",
            smoke: meta.lifestyle?.smoke || meta.lifestyle?.smoking || "No",
            drinking: meta.lifestyle?.drinking || meta.lifestyle?.drink || "No",
            drink: meta.lifestyle?.drink || meta.lifestyle?.drinking || "No",
            hobbies: Array.isArray(meta.lifestyle?.hobbies) ? meta.lifestyle.hobbies.join(', ') : (meta.lifestyle?.hobbies || hobbiesList.join(', '))
        },
        religion: meta.religion || {},
        horoscope: (() => {
            const userAstro = astrologyService.resolveUserAstrology({
                id: user.id,
                full_name: user.full_name,
                dob: meta.dob,
                horoscope: meta.horoscope
            });
            return {
                ...meta.horoscope,
                zodiacSign: meta.horoscope?.zodiacSign || userAstro.zodiacSign,
                nakshatra: meta.horoscope?.nakshatra || userAstro.nakshatra,
                rashi: userAstro.rashi,
                rashiLord: userAstro.rashiLord,
                gana: userAstro.gana,
                yoni: userAstro.yoni,
                nadi: userAstro.nadi
            };
        })(),
        partnerPreferences: meta.partnerPreferences || {},
        guruCompatibility: meta.guruCompatibility || null,
        motherTongue: meta.motherTongue || "",
        maritalStatus: meta.maritalStatus || "",
        dob: meta.dob,
        interests: hobbiesList,

        reels: (meta.reels as string[]) || [],

        expectations: meta.expectations || "",
        prompt: meta.expectations || "",
        aboutMe: meta.aboutMe || meta.bio || profileRecord?.raw_prompt || "",
        bio: meta.bio || meta.aboutMe || profileRecord?.raw_prompt || "",
        height: meta.height || "",
        photos: photosList.map((p: string) => sanitizePhotoUrl(p, user.full_name || user.id)),
        photoUrl: sanitizePhotoUrl(user.avatar_url, user.full_name || user.id),
        avatar_url: sanitizePhotoUrl(user.avatar_url, user.full_name || user.id),
        joinedAt: user.created_at,
        is_premium: isFemaleResolved ? true : (user.is_premium || false),
        is_admin: user.is_admin || false,
        free_direct_messages: isFemaleResolved ? 999999 : (user.free_direct_messages ?? 3),
        coins: isFemaleResolved ? Math.max(user.coins || 0, 100) : (user.coins || 0),
        phone: user.phone || meta.phone || "",
        referral_code: user.referral_code || "",
        profile_id: user.referral_code ? `LP-${user.referral_code.toUpperCase()}` : `LP-${user.id.replace(/-/g, '').substring(0, 8).toUpperCase()}`,
        handle: `@${user.full_name ? user.full_name.toLowerCase().replace(/[^a-z0-9]/g, '') : 'member'}${user.referral_code ? '_' + user.referral_code.toLowerCase().slice(-4) : ''}`,
        premium_expiry: user.premium_expiry,
        is_profile_completed_reward_claimed: meta.profile_completed_reward || false,
        muted_users: meta.muted_users || [],
        emergency_contact: meta.emergency_contact || null,
        photo_privacy: meta.photo_privacy || meta.photoPrivacy || 'public',
        managed_by: meta.managed_by || meta.managedBy || 'Self',
        metadata: {
            ...meta,
            emergency_contact: meta.emergency_contact || null,
            photo_privacy: meta.photo_privacy || meta.photoPrivacy || 'public',
            managed_by: meta.managed_by || meta.managedBy || 'Self'
        },

        completenessScore: completeness.completenessScore,
        missingSections: completeness.missingSections,
        badgeLevel: completeness.badgeLevel,
        isComplete: completeness.isComplete,
        isVerified: isIdVerified,
        isIdVerified,
        isEmailVerified: Boolean(user.is_verified),
        voiceBioUrl: user.voice_bio_url || null,

        stories: (() => {
            const direct: any[] = (profileRecord?.stories as any[]) || [];
            const metaStories: any[] = (meta?.stories as any[]) || [];
            return mergeStoriesHelper(direct, metaStories);
        })(),
        storyArchiveCount: (() => {
            const seen = new Set<string>();
            for (const s of [
                ...(Array.isArray(meta?.storyArchive) ? meta.storyArchive : []),
                ...(Array.isArray(meta?.story_archive) ? meta.story_archive : [])
            ]) {
                if (s?.id) seen.add(String(s.id));
            }
            return seen.size;
        })()
    };
}

import { normalizeCountryName } from './locationAutofill';

/**
 * Merges IP-detected geolocation into an onboarding form draft while keeping
 * city, coordinates, and country from the same authoritative geo source.
 */
export function mergeIpAutoLocation<T extends Record<string, any>>(
    prev: T,
    ipLoc: {
        city?: string;
        district?: string;
        state?: string;
        country?: string;
        lat?: number | string;
        lng?: number | string;
    } | null | undefined,
    detectedTzCity = ''
): T {
    if (!ipLoc) return prev;
    if (prev.city && String(prev.city).trim() && prev.city !== detectedTzCity) {
        return prev;
    }

    const nextCity = prev.city && prev.city !== detectedTzCity
        ? prev.city
        : (ipLoc.city || prev.city || '');
    const ipCountry = ipLoc.country ? normalizeCountryName(ipLoc.country) : '';
    const prevCountry = prev.country ? normalizeCountryName(prev.country) : '';

    return {
        ...prev,
        city: nextCity,
        district: prev.district || ipLoc.district || '',
        state: prev.state || ipLoc.state || '',
        country: ipCountry || prevCountry || 'India',
        lat: prev.lat || (ipLoc.lat !== undefined ? String(ipLoc.lat) : ''),
        lng: prev.lng || (ipLoc.lng !== undefined ? String(ipLoc.lng) : ''),
    };
}

/**
 * Strips inline base64 data URIs before storing an onboarding draft in localStorage
 * so Step 4 photo selections never trigger mobile/WebView QuotaExceededError.
 */
export function buildSerializableOnboardingDraft<T extends Record<string, any>>(data: T): T {
    return {
        ...data,
        photos: Array.isArray(data?.photos)
            ? data.photos.filter((p: any) => typeof p === 'string' && !p.startsWith('data:'))
            : [],
        selfieUrl: (typeof data?.selfieUrl === 'string' && data.selfieUrl.startsWith('data:'))
            ? ''
            : data?.selfieUrl,
    };
}

/**
 * Resolves whether an authenticated user already completed onboarding.
 * Explicit `onboarding_completed: false` overrides legacy heuristics and fallback avatars.
 */
export function isProfileOnboardingComplete(
    profile: any,
    hasUploadedPhoto: boolean
): boolean {
    if (!profile) return false;
    if (profile.onboarding_completed === true) return true;
    if (profile.onboarding_completed === false) return false;
    return Boolean(
        profile.gender &&
        profile.age &&
        (hasUploadedPhoto || profile.city || profile.location?.city)
    );
}

/**
 * Resolves the safe post-login redirect path from persisted client state
 * without routing un-onboarded sessions into `/dashboard`.
 */
export function resolveAuthenticatedRedirectPath(
    localOnboardingFlag: string | null | undefined,
    storedUserJson: string | null | undefined
): '/dashboard' | '/onboarding' {
    if (localOnboardingFlag === 'true') return '/dashboard';
    if (storedUserJson) {
        try {
            const parsed = JSON.parse(storedUserJson);
            if (parsed?.onboarding_completed === true) return '/dashboard';
        } catch {
            // Ignore malformed JSON
        }
    }
    return '/onboarding';
}

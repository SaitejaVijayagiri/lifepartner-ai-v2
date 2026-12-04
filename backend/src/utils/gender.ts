const FEMALE_GENDER_VALUES = new Set(['female', 'woman', 'women', 'f']);
const MALE_GENDER_VALUES = new Set(['male', 'man', 'men', 'm']);

/**
 * Normalizes a raw gender input into canonical 'Female' | 'Male' | undefined.
 */
export function normalizeGender(raw?: unknown): 'Female' | 'Male' | undefined {
    if (typeof raw !== 'string') return undefined;
    const normalized = raw.trim().toLowerCase();
    if (!normalized) return undefined;
    if (FEMALE_GENDER_VALUES.has(normalized)) return 'Female';
    if (MALE_GENDER_VALUES.has(normalized)) return 'Male';
    return undefined;
}

/**
 * Returns true if the user record (or its profile metadata fallback) identifies as female.
 */
export function isFemaleUser(
    user?: { gender?: string | null; profiles?: { metadata?: any } | null } | null,
    metaOverride?: any
): boolean {
    const meta = metaOverride ?? (user?.profiles?.metadata as any) ?? {};
    return (normalizeGender(user?.gender) ?? normalizeGender(meta?.gender)) === 'Female';
}

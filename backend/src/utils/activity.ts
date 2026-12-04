/**
 * Parses a timestamp input into a valid Date, returning null when missing or invalid.
 */
export function parseValidTimestamp(value: unknown): Date | null {
    if (!value) return null;
    const dt = value instanceof Date
        ? value
        : (typeof value === 'number' ? new Date(value) : new Date(String(value)));
    if (isNaN(dt.getTime())) return null;
    return dt;
}

/**
 * Resolves the latest valid ISO timestamp across multiple activity/creation sources.
 */
export function resolveLatestActivityAt(...candidates: unknown[]): string | null {
    let latestMs = -1;
    for (const candidate of candidates) {
        const dt = parseValidTimestamp(candidate);
        if (dt && dt.getTime() > latestMs) {
            latestMs = dt.getTime();
        }
    }
    return latestMs >= 0 ? new Date(latestMs).toISOString() : null;
}

/**
 * Returns true if the candidate timestamp falls within the trailing `hours` window.
 */
export function isWithinHours(value: unknown, hours = 24, nowMs = Date.now()): boolean {
    const dt = parseValidTimestamp(value);
    if (!dt) return false;
    const ageMs = nowMs - dt.getTime();
    return ageMs >= -60_000 && ageMs <= hours * 60 * 60 * 1000;
}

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

const lastActivePingCache = new Map<string, number>();
const DEFAULT_LAST_ACTIVE_PING_TTL_MS = 5 * 60 * 1000;

/**
 * Persists a throttled, non-blocking `metadata.last_active_at` heartbeat (backfilling `last_seen_at`
 * if absent) so Live Radar and Admin Beta Tester activity reflect active mobile/web sessions cleanly.
 */
export function touchUserLastActive(
    prismaClient: any,
    userId: string,
    options?: { existingProfile?: { metadata?: any } | null; ttlMs?: number; force?: boolean }
): void {
    if (!userId || !prismaClient?.profiles || typeof prismaClient.profiles.update !== 'function') return;

    const nowMs = Date.now();
    const ttlMs = options?.ttlMs ?? DEFAULT_LAST_ACTIVE_PING_TTL_MS;
    const lastPinged = lastActivePingCache.get(userId) || 0;
    const existingMeta = options?.existingProfile ? ((options.existingProfile.metadata as any) || {}) : null;
    const missingLastActive = existingMeta ? !existingMeta.last_active_at : false;

    if (!options?.force && (nowMs - lastPinged < ttlMs) && !missingLastActive) {
        return;
    }

    if (lastActivePingCache.size > 10_000) {
        const oldestKey = lastActivePingCache.keys().next().value;
        if (oldestKey) lastActivePingCache.delete(oldestKey);
    }
    lastActivePingCache.set(userId, nowMs);

    const nowIso = new Date(nowMs).toISOString();
    const persistWithMeta = (meta: Record<string, any>) =>
        Promise.resolve(
            prismaClient.profiles.update({
                where: { user_id: userId },
                data: {
                    updated_at: new Date(nowMs),
                    metadata: {
                        ...meta,
                        last_active_at: nowIso,
                        ...(!meta.last_seen_at ? { last_seen_at: nowIso } : {})
                    }
                }
            })
        ).catch(() => {});

    if (existingMeta !== null) {
        void persistWithMeta(existingMeta);
        return;
    }

    if (typeof prismaClient.profiles.findUnique !== 'function') return;
    Promise.resolve(
        prismaClient.profiles.findUnique({
            where: { user_id: userId },
            select: { metadata: true }
        })
    )
        .then((prof: any) => {
            if (!prof) return;
            return persistWithMeta((prof.metadata as any) || {});
        })
        .catch(() => {});
}

import fs from 'fs';
import path from 'path';
import { prisma } from '../prisma';
import { resolveLatestActivityAt } from '../utils/activity';

export type TesterStatus = 'pending' | 'added_to_console';

export interface BetaTesterInput {
    email: string;
    name?: string;
    status?: string;
    source?: string;
}

export interface DailyAttendanceCell {
    date: string;
    label: string;
    active: boolean;
    android: boolean;
    eventCount: number;
}

export interface BetaTesterDetail {
    id: string;
    email: string;
    name: string;
    status: TesterStatus;
    source: string;
    createdAt: string;
    updatedAt: string;
    userId: string | null;
    userName: string | null;
    hasAccount: boolean;
    hasAndroidInstall: boolean;
    loggedInToday: boolean;
    loggedInTodayAndroid: boolean;
    activeDays14d: number;
    androidDays14d: number;
    lastLoginAt: string | null;
    lastPlatform: 'android' | 'web' | null;
    activeDates: string[];
    androidDates: string[];
    dailyMatrix: DailyAttendanceCell[];
}

export interface DailySummaryPoint {
    date: string;
    label: string;
    activeCount: number;
    androidActiveCount: number;
    activeEmails: string[];
}

export interface BetaTestersReport {
    testers: BetaTesterDetail[];
    summary: {
        totalTesters: number;
        addedToConsole: number;
        pendingConsole: number;
        withAppAccount: number;
        withAndroidApp: number;
        activeTodayCount: number;
        activeTodayAndroidCount: number;
        avgDailyActive14d: number;
        todayDate: string;
        timezone: string;
        dailySummary: DailySummaryPoint[];
    };
}

const IST_TIMEZONE = 'Asia/Kolkata';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let betaTestersTablePromise: Promise<void> | null = null;

function canRunRawSql(): boolean {
    return typeof (prisma as any).$executeRawUnsafe === 'function'
        && typeof (prisma as any).$queryRawUnsafe === 'function';
}

export function normalizeTesterStatus(status?: string | null): TesterStatus {
    return status === 'added_to_console' ? 'added_to_console' : 'pending';
}

export function parseTesterEmails(raw: string | string[]): { valid: string[]; invalid: string[] } {
    const items = Array.isArray(raw)
        ? raw
        : String(raw || '').split(/[\n,;]+/);

    const validSet = new Set<string>();
    const invalid: string[] = [];

    for (const item of items) {
        const cleaned = String(item || '').trim().toLowerCase();
        if (!cleaned) continue;
        if (EMAIL_REGEX.test(cleaned)) {
            validSet.add(cleaned);
        } else {
            invalid.push(cleaned);
        }
    }

    return { valid: Array.from(validSet), invalid };
}

export function getDataFilePath(): string {
    return path.join(__dirname, '..', '..', 'data', 'beta_testers.json');
}

function readJsonBackup(): Array<{
    id: string;
    email: string;
    name?: string;
    status?: string;
    source?: string;
    createdAt?: string;
    updatedAt?: string;
}> {
    try {
        const dataFile = getDataFilePath();
        if (!fs.existsSync(dataFile)) return [];
        const parsed = JSON.parse(fs.readFileSync(dataFile, 'utf-8') || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function writeJsonBackup(items: any[]): void {
    try {
        const dataFile = getDataFilePath();
        const dir = path.dirname(dataFile);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(dataFile, JSON.stringify(items, null, 2), 'utf-8');
    } catch (err) {
        console.warn('[BetaTesters] JSON backup write warning:', (err as any)?.message || err);
    }
}

/**
 * Ensures the persistent beta_testers table exists in PostgreSQL without needing a manual Prisma migration.
 */
export function ensureBetaTestersTable(): Promise<void> {
    if (betaTestersTablePromise) return betaTestersTablePromise;
    if (!canRunRawSql()) return Promise.resolve();

    betaTestersTablePromise = (async () => {
        try {
            await prisma.$executeRawUnsafe(`
                CREATE TABLE IF NOT EXISTS beta_testers (
                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                    email VARCHAR(255) UNIQUE NOT NULL,
                    name VARCHAR(120) DEFAULT 'Play Store Tester',
                    status VARCHAR(40) NOT NULL DEFAULT 'pending',
                    source VARCHAR(60) DEFAULT 'landing_page',
                    created_at TIMESTAMP(6) NOT NULL DEFAULT now(),
                    updated_at TIMESTAMP(6) NOT NULL DEFAULT now()
                );
            `);
            await prisma.$executeRawUnsafe(`
                CREATE INDEX IF NOT EXISTS idx_beta_testers_created_at
                ON beta_testers (created_at DESC);
            `);
        } catch (err: any) {
            betaTestersTablePromise = null;
            console.warn('[BetaTesters] ensureBetaTestersTable warning:', err?.message || err);
        }
    })();

    return betaTestersTablePromise;
}

/**
 * Computes YYYY-MM-DD in IST (+05:30) for consistent daily attendance grouping.
 */
function formatIstDateKey(date: Date): string {
    const istMs = date.getTime() + (5.5 * 60 * 60 * 1000);
    return new Date(istMs).toISOString().slice(0, 10);
}

function formatDayLabel(dateKey: string): string {
    try {
        const [y, m, d] = dateKey.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d));
        return dt.toLocaleDateString('en-US', { month: 'short', day: '2-digit', timeZone: 'UTC' });
    } catch {
        return dateKey;
    }
}

function buildRecentDateKeys(days: number): string[] {
    const now = new Date();
    const istNowMs = now.getTime() + (5.5 * 60 * 60 * 1000);
    const keys: string[] = [];
    for (let i = days - 1; i >= 0; i--) {
        const d = new Date(istNowMs - i * 86400000);
        keys.push(d.toISOString().slice(0, 10));
    }
    return keys;
}

/**
 * Adds or updates one or more beta testers in PostgreSQL (and JSON backup).
 */
export async function upsertBetaTesters(
    inputs: BetaTesterInput[],
    defaultSource: string = 'landing_page'
): Promise<{ added: number; existing: number; records: any[] }> {
    await ensureBetaTestersTable();

    const dedupMap = new Map<string, BetaTesterInput>();
    for (const item of inputs) {
        const email = String(item?.email || '').trim().toLowerCase();
        if (!email || !EMAIL_REGEX.test(email)) continue;
        if (!dedupMap.has(email)) {
            dedupMap.set(email, {
                email,
                name: item.name ? String(item.name).trim().slice(0, 120) : 'Play Store Tester',
                status: item.status,
                source: item.source || defaultSource
            });
        }
    }

    const cleanInputs = Array.from(dedupMap.values());
    if (cleanInputs.length === 0) {
        return { added: 0, existing: 0, records: [] };
    }

    let added = 0;
    let existing = 0;
    const savedRecords: any[] = [];

    if (canRunRawSql()) {
        for (const entry of cleanInputs) {
            const existingRows: any[] = await prisma.$queryRawUnsafe(
                `SELECT id, email, name, status, source, created_at, updated_at FROM beta_testers WHERE LOWER(email) = $1 LIMIT 1`,
                entry.email
            );

            if (existingRows && existingRows.length > 0) {
                existing++;
                const row = existingRows[0];
                const nextStatus = entry.status === 'added_to_console'
                    ? 'added_to_console'
                    : normalizeTesterStatus(row.status);
                const nextName = (entry.name && entry.name !== 'Play Store Tester' && entry.name !== 'Admin Manual Entry')
                    ? entry.name
                    : row.name;

                const updatedRows: any[] = await prisma.$queryRawUnsafe(
                    `UPDATE beta_testers
                     SET status = $2, name = $3, updated_at = now()
                     WHERE id = $1::uuid
                     RETURNING id, email, name, status, source, created_at, updated_at`,
                    row.id,
                    nextStatus,
                    nextName
                );
                savedRecords.push(updatedRows[0] || row);
            } else {
                added++;
                const insertedRows: any[] = await prisma.$queryRawUnsafe(
                    `INSERT INTO beta_testers (email, name, status, source, created_at, updated_at)
                     VALUES ($1, $2, $3, $4, now(), now())
                     ON CONFLICT (email) DO UPDATE SET
                        updated_at = now()
                     RETURNING id, email, name, status, source, created_at, updated_at`,
                    entry.email,
                    entry.name || 'Play Store Tester',
                    normalizeTesterStatus(entry.status),
                    entry.source || defaultSource
                );
                if (insertedRows && insertedRows[0]) {
                    savedRecords.push(insertedRows[0]);
                }
            }
        }
    }

    // Keep legacy JSON backup in sync for CLI scripts (non-blocking)
    const jsonList = readJsonBackup();
    for (const entry of cleanInputs) {
        const idx = jsonList.findIndex(t => String(t?.email || '').toLowerCase() === entry.email);
        const nowIso = new Date().toISOString();
        if (idx >= 0) {
            if (!canRunRawSql()) existing++;
            jsonList[idx].updatedAt = nowIso;
            if (entry.status === 'added_to_console') jsonList[idx].status = 'added_to_console';
        } else {
            if (!canRunRawSql()) added++;
            const rec = {
                id: savedRecords.find(r => r.email === entry.email)?.id || `tester_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                email: entry.email,
                name: entry.name || 'Play Store Tester',
                status: normalizeTesterStatus(entry.status),
                source: entry.source || defaultSource,
                createdAt: nowIso,
                updatedAt: nowIso
            };
            jsonList.unshift(rec);
            if (!canRunRawSql()) savedRecords.push(rec);
        }
    }
    writeJsonBackup(jsonList);

    return { added, existing, records: savedRecords };
}

const autoEnrolledEmailsCache = new Set<string>();

export function clearAutoEnrollCache(): void {
    autoEnrolledEmailsCache.clear();
}

/**
 * Automatically enrolls any user signing into or opening the native Android app into beta_testers.
 * Preserves existing 'added_to_console' status and avoids repeated DB writes via in-memory set.
 */
export async function autoEnrollAndroidTester(params: {
    email?: string | null;
    name?: string | null;
}): Promise<boolean> {
    if (!canRunRawSql()) return false;
    const email = String(params.email || '').trim().toLowerCase();
    if (!email || !EMAIL_REGEX.test(email)) return false;
    if (email.endsWith('.local') || email.includes('placeholder')) return false;
    if (autoEnrolledEmailsCache.has(email)) return false;

    if (autoEnrolledEmailsCache.size > 10000) {
        const first = autoEnrolledEmailsCache.keys().next().value;
        if (first) autoEnrolledEmailsCache.delete(first);
    }
    autoEnrolledEmailsCache.add(email);

    await upsertBetaTesters(
        [{
            email,
            name: params.name ? String(params.name).trim() : 'Android App Tester',
            status: 'pending',
            source: 'android_app_auto'
        }],
        'android_app_auto'
    );
    return true;
}

/**
 * Updates tester Play Console status in PostgreSQL (beta_testers + legacy contact_inquiries) and JSON backup.
 */
export async function updateBetaTesterStatus(params: {
    id?: string;
    email?: string;
    status: string;
}): Promise<boolean> {
    await ensureBetaTestersTable();
    const nextStatus = normalizeTesterStatus(params.status);
    const cleanEmail = params.email ? String(params.email).trim().toLowerCase() : null;
    const cleanId = params.id ? String(params.id).trim() : null;
    let updated = false;

    if (canRunRawSql()) {
        if (cleanEmail) {
            const rows: any[] = await prisma.$queryRawUnsafe(
                `UPDATE beta_testers SET status = $2, updated_at = now() WHERE LOWER(email) = $1 RETURNING id`,
                cleanEmail,
                nextStatus
            );
            if (rows.length > 0) updated = true;
        }
        if (!updated && cleanId && /^[0-9a-f-]{36}$/i.test(cleanId)) {
            const rows: any[] = await prisma.$queryRawUnsafe(
                `UPDATE beta_testers SET status = $2, updated_at = now() WHERE id = $1::uuid RETURNING id`,
                cleanId,
                nextStatus
            );
            if (rows.length > 0) updated = true;
        }
    }

    // Legacy contact_inquiries support
    try {
        if ((prisma as any).contact_inquiries?.updateMany) {
            const legacyStatus = nextStatus === 'added_to_console' ? 'added_to_console' : 'beta_tester';
            if (cleanEmail) {
                const res = await prisma.contact_inquiries.updateMany({
                    where: { email: { equals: cleanEmail, mode: 'insensitive' } },
                    data: { status: legacyStatus }
                });
                if (res.count > 0) updated = true;
            } else if (cleanId && cleanId.length > 20) {
                const res = await prisma.contact_inquiries.updateMany({
                    where: { id: cleanId },
                    data: { status: legacyStatus }
                });
                if (res.count > 0) updated = true;
            }
        }
    } catch (_) {}

    // If it only existed in legacy JSON/contact_inquiries and now has an email, ensure it's saved in beta_testers
    if (!updated && cleanEmail && EMAIL_REGEX.test(cleanEmail)) {
        await upsertBetaTesters([{ email: cleanEmail, status: nextStatus }], 'admin_status_sync');
        updated = true;
    }

    // Sync JSON backup
    const jsonList = readJsonBackup();
    const idx = jsonList.findIndex(t =>
        (cleanId && t.id === cleanId) ||
        (cleanEmail && String(t.email || '').toLowerCase() === cleanEmail)
    );
    if (idx >= 0) {
        jsonList[idx].status = nextStatus;
        jsonList[idx].updatedAt = new Date().toISOString();
        writeJsonBackup(jsonList);
        updated = true;
    }

    return updated;
}

/**
 * Deletes a beta tester by id or email across PostgreSQL and JSON backup.
 */
export async function deleteBetaTester(params: { id?: string; email?: string }): Promise<boolean> {
    await ensureBetaTestersTable();
    const cleanEmail = params.email ? String(params.email).trim().toLowerCase() : null;
    const cleanId = params.id ? String(params.id).trim() : null;
    let deleted = false;

    if (canRunRawSql()) {
        let targetEmail = cleanEmail;
        if (!targetEmail && cleanId && /^[0-9a-f-]{36}$/i.test(cleanId)) {
            const rows: any[] = await prisma.$queryRawUnsafe(
                `SELECT email FROM beta_testers WHERE id = $1::uuid LIMIT 1`,
                cleanId
            );
            if (rows[0]?.email) targetEmail = String(rows[0].email).toLowerCase();
        }

        if (targetEmail) {
            const resCount = await prisma.$executeRawUnsafe(
                `DELETE FROM beta_testers WHERE LOWER(email) = $1`,
                targetEmail
            );
            if (Number(resCount) > 0) deleted = true;
        } else if (cleanId && /^[0-9a-f-]{36}$/i.test(cleanId)) {
            const resCount = await prisma.$executeRawUnsafe(
                `DELETE FROM beta_testers WHERE id = $1::uuid`,
                cleanId
            );
            if (Number(resCount) > 0) deleted = true;
        }
    }

    try {
        if ((prisma as any).contact_inquiries?.deleteMany) {
            if (cleanEmail) {
                const res = await prisma.contact_inquiries.deleteMany({
                    where: {
                        email: { equals: cleanEmail, mode: 'insensitive' },
                        OR: [
                            { status: 'beta_tester' },
                            { status: 'added_to_console' },
                            { message: { contains: 'Closed Beta', mode: 'insensitive' } },
                            { message: { contains: 'Google Play', mode: 'insensitive' } },
                            { message: { contains: 'Tester', mode: 'insensitive' } }
                        ]
                    }
                });
                if (res.count > 0) deleted = true;
            } else if (cleanId && cleanId.length > 20) {
                const res = await prisma.contact_inquiries.deleteMany({ where: { id: cleanId } });
                if (res.count > 0) deleted = true;
            }
        }
    } catch (_) {}

    const jsonList = readJsonBackup();
    const filtered = jsonList.filter(t => {
        if (cleanId && t.id === cleanId) return false;
        if (cleanEmail && String(t.email || '').toLowerCase() === cleanEmail) return false;
        return true;
    });
    if (filtered.length !== jsonList.length) {
        writeJsonBackup(filtered);
        deleted = true;
    }

    return deleted;
}

/**
 * Lists all registered closed beta testers merged across beta_testers, legacy contact_inquiries, and JSON backup,
 * enriched with per-day login/activity stats over the trailing `days` window (default 14 days, IST).
 */
export async function getTestersWithDailyLoginStats(days: number = 14): Promise<BetaTestersReport> {
    await ensureBetaTestersTable();
    const safeDays = Math.max(1, Math.min(30, days));
    const dateKeys = buildRecentDateKeys(safeDays);
    const todayDate = dateKeys[dateKeys.length - 1];

    const baseMap = new Map<string, {
        id: string;
        email: string;
        name: string;
        status: TesterStatus;
        source: string;
        createdAt: string;
        updatedAt: string;
    }>();

    // 1. Primary source: PostgreSQL beta_testers table
    if (canRunRawSql()) {
        try {
            const dbRows: any[] = await prisma.$queryRawUnsafe(`
                SELECT id, email, name, status, source, created_at, updated_at
                FROM beta_testers
                ORDER BY created_at DESC;
            `);
            for (const row of dbRows) {
                const email = String(row.email || '').trim().toLowerCase();
                if (!email) continue;
                baseMap.set(email, {
                    id: String(row.id),
                    email,
                    name: row.name || 'Play Store Tester',
                    status: normalizeTesterStatus(row.status),
                    source: row.source || 'landing_page',
                    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
                    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : new Date().toISOString()
                });
            }
        } catch (err: any) {
            console.warn('[BetaTesters] Failed reading beta_testers table:', err?.message || err);
        }
    }

    // 2. Legacy contact_inquiries rows (auto-backfill into beta_testers if missing)
    try {
        if ((prisma as any).contact_inquiries?.findMany) {
            const legacyRows = await prisma.contact_inquiries.findMany({
                where: {
                    OR: [
                        { status: 'beta_tester' },
                        { status: 'added_to_console' },
                        { message: { contains: 'Closed Beta', mode: 'insensitive' } },
                        { message: { contains: 'Google Play', mode: 'insensitive' } },
                        { message: { contains: 'Tester', mode: 'insensitive' } }
                    ]
                },
                orderBy: { created_at: 'desc' }
            });
            for (const row of legacyRows) {
                const email = String(row.email || '').trim().toLowerCase();
                if (!email || !EMAIL_REGEX.test(email) || baseMap.has(email)) continue;
                baseMap.set(email, {
                    id: String(row.id),
                    email,
                    name: row.name || 'Play Store Tester',
                    status: normalizeTesterStatus(row.status),
                    source: 'legacy_inquiry',
                    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
                    updatedAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString()
                });
            }
        }
    } catch (err: any) {
        console.warn('[BetaTesters] Legacy contact_inquiries read warning:', err?.message || err);
    }

    // 3. Local JSON backup
    for (const row of readJsonBackup()) {
        const email = String(row?.email || '').trim().toLowerCase();
        if (!email || !EMAIL_REGEX.test(email) || baseMap.has(email)) continue;
        baseMap.set(email, {
            id: String(row.id || `tester_${email}`),
            email,
            name: row.name || 'Play Store Tester',
            status: normalizeTesterStatus(row.status),
            source: row.source || 'json_backup',
            createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
            updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : new Date().toISOString()
        });
    }

    const baseTesters = Array.from(baseMap.values());
    const emails = baseTesters.map(t => t.email);

    // 4. Enrich with user accounts, Android push tokens, and daily activity across growth_events, messages, interactions
    const userByEmail = new Map<string, { id: string; fullName: string | null; lastSeenAt: string | null }>();
    const androidTokenUsers = new Set<string>();
    const activityByUser = new Map<string, Map<string, { android: boolean; count: number; maxTs: number }>>();
    const latestMetaByUser = new Map<string, { ts: number; platform: 'android' | 'web' | null }>();

    const recordDayHit = (userId: string, dateKey: string, isAndroid: boolean, tsMs: number, countDelta = 1) => {
        if (!userId || !dateKey) return;
        let userDays = activityByUser.get(userId);
        if (!userDays) {
            userDays = new Map();
            activityByUser.set(userId, userDays);
        }
        const existing = userDays.get(dateKey) || { android: false, count: 0, maxTs: 0 };
        existing.android = existing.android || isAndroid;
        existing.count += countDelta;
        if (tsMs > existing.maxTs) existing.maxTs = tsMs;
        userDays.set(dateKey, existing);

        const prevLatest = latestMetaByUser.get(userId);
        if (!prevLatest || tsMs > prevLatest.ts) {
            latestMetaByUser.set(userId, { ts: tsMs, platform: isAndroid ? 'android' : 'web' });
        } else if (tsMs === prevLatest.ts && isAndroid) {
            prevLatest.platform = 'android';
        }
    };

    if (emails.length > 0 && canRunRawSql()) {
        try {
            const userRows: any[] = await prisma.$queryRawUnsafe(`
                SELECT
                    u.id,
                    LOWER(u.email) AS email,
                    u.full_name,
                    p.metadata->>'last_seen_at' AS last_seen_at,
                    p.metadata->>'last_active_at' AS last_active_at
                FROM users u
                LEFT JOIN profiles p ON p.user_id = u.id
                WHERE LOWER(u.email) = ANY($1::text[]);
            `, emails);

            const userIds: string[] = [];
            for (const u of userRows) {
                const email = String(u.email || '').toLowerCase();
                const uid = String(u.id);
                const latestMetaTsIso = resolveLatestActivityAt(u.last_seen_at, u.last_active_at);
                userByEmail.set(email, {
                    id: uid,
                    fullName: u.full_name || null,
                    lastSeenAt: latestMetaTsIso
                });
                userIds.push(uid);

                if (latestMetaTsIso) {
                    const dt = new Date(latestMetaTsIso);
                    if (!isNaN(dt.getTime())) {
                        latestMetaByUser.set(uid, { ts: dt.getTime(), platform: null });
                        // Also treat last_seen_at / last_active_at within the window as an active day if no growth_events row exists
                        const dKey = formatIstDateKey(dt);
                        if (dateKeys.includes(dKey)) {
                            recordDayHit(uid, dKey, false, dt.getTime(), 1);
                        }
                    }
                }
            }

            if (userIds.length > 0) {
                const [tokenRows, eventRows, msgRows, interactionRows] = await Promise.all([
                    (prisma.$queryRawUnsafe(`
                        SELECT DISTINCT user_id
                        FROM device_tokens
                        WHERE user_id = ANY($1::uuid[])
                          AND LOWER(COALESCE(platform, 'android')) = 'android';
                    `, userIds) as Promise<any[]>).catch(() => [] as any[]),

                    (prisma.$queryRawUnsafe(`
                        SELECT
                            user_id,
                            to_char((created_at AT TIME ZONE 'UTC' AT TIME ZONE '${IST_TIMEZONE}')::date, 'YYYY-MM-DD') AS active_date,
                            BOOL_OR(LOWER(COALESCE(metadata->>'platform', '')) = 'android') AS is_android,
                            COUNT(*)::int AS hits,
                            MAX(created_at) AS last_ts
                        FROM growth_events
                        WHERE user_id = ANY($1::uuid[])
                          AND created_at >= NOW() - ($2 || ' days')::interval
                        GROUP BY user_id, (created_at AT TIME ZONE 'UTC' AT TIME ZONE '${IST_TIMEZONE}')::date;
                    `, userIds, safeDays + 1) as Promise<any[]>).catch(() => [] as any[]),

                    (prisma.$queryRawUnsafe(`
                        SELECT
                            sender_id AS user_id,
                            to_char((created_at AT TIME ZONE 'UTC' AT TIME ZONE '${IST_TIMEZONE}')::date, 'YYYY-MM-DD') AS active_date,
                            COUNT(*)::int AS hits,
                            MAX(created_at) AS last_ts
                        FROM messages
                        WHERE sender_id = ANY($1::uuid[])
                          AND created_at >= NOW() - ($2 || ' days')::interval
                        GROUP BY sender_id, (created_at AT TIME ZONE 'UTC' AT TIME ZONE '${IST_TIMEZONE}')::date;
                    `, userIds, safeDays + 1) as Promise<any[]>).catch(() => [] as any[]),

                    (prisma.$queryRawUnsafe(`
                        SELECT
                            from_user_id AS user_id,
                            to_char((created_at AT TIME ZONE 'UTC' AT TIME ZONE '${IST_TIMEZONE}')::date, 'YYYY-MM-DD') AS active_date,
                            COUNT(*)::int AS hits,
                            MAX(created_at) AS last_ts
                        FROM interactions
                        WHERE from_user_id = ANY($1::uuid[])
                          AND created_at >= NOW() - ($2 || ' days')::interval
                        GROUP BY from_user_id, (created_at AT TIME ZONE 'UTC' AT TIME ZONE '${IST_TIMEZONE}')::date;
                    `, userIds, safeDays + 1) as Promise<any[]>).catch(() => [] as any[])
                ]);

                for (const r of tokenRows) {
                    if (r.user_id) androidTokenUsers.add(String(r.user_id));
                }
                for (const r of eventRows) {
                    const tsMs = r.last_ts ? new Date(r.last_ts).getTime() : 0;
                    recordDayHit(String(r.user_id), String(r.active_date), Boolean(r.is_android), tsMs, Number(r.hits || 1));
                }
                for (const r of msgRows) {
                    const tsMs = r.last_ts ? new Date(r.last_ts).getTime() : 0;
                    recordDayHit(String(r.user_id), String(r.active_date), false, tsMs, Number(r.hits || 1));
                }
                for (const r of interactionRows) {
                    const tsMs = r.last_ts ? new Date(r.last_ts).getTime() : 0;
                    recordDayHit(String(r.user_id), String(r.active_date), false, tsMs, Number(r.hits || 1));
                }
            }
        } catch (err: any) {
            console.warn('[BetaTesters] Activity enrichment warning:', err?.message || err);
        }
    }

    // 5. Build per-tester detail rows and daily summary
    const dailyTotals = new Map<string, { activeEmails: Set<string>; androidEmails: Set<string> }>();
    for (const dk of dateKeys) {
        dailyTotals.set(dk, { activeEmails: new Set(), androidEmails: new Set() });
    }

    const enriched: BetaTesterDetail[] = baseTesters.map((t) => {
        const userInfo = userByEmail.get(t.email);
        const uid = userInfo?.id || null;
        const userDays = uid ? activityByUser.get(uid) : undefined;
        const latestMeta = uid ? latestMetaByUser.get(uid) : undefined;

        const activeDatesDesc: string[] = [];
        const androidDatesDesc: string[] = [];

        const dailyMatrix: DailyAttendanceCell[] = dateKeys.map((dk) => {
            const hit = userDays?.get(dk);
            const active = Boolean(hit && hit.count > 0);
            const android = Boolean(hit && hit.android);
            if (active) {
                dailyTotals.get(dk)?.activeEmails.add(t.email);
            }
            if (android) {
                dailyTotals.get(dk)?.androidEmails.add(t.email);
            }
            return {
                date: dk,
                label: formatDayLabel(dk),
                active,
                android,
                eventCount: hit?.count || 0
            };
        });

        for (let i = dailyMatrix.length - 1; i >= 0; i--) {
            if (dailyMatrix[i].active) activeDatesDesc.push(dailyMatrix[i].date);
            if (dailyMatrix[i].android) androidDatesDesc.push(dailyMatrix[i].date);
        }

        const todayCell = dailyMatrix[dailyMatrix.length - 1];
        const hasAndroidInstall = Boolean(uid && (androidTokenUsers.has(uid) || androidDatesDesc.length > 0));

        return {
            ...t,
            userId: uid,
            userName: userInfo?.fullName || null,
            hasAccount: Boolean(uid),
            hasAndroidInstall,
            loggedInToday: Boolean(todayCell?.active),
            loggedInTodayAndroid: Boolean(todayCell?.android),
            activeDays14d: activeDatesDesc.length,
            androidDays14d: androidDatesDesc.length,
            lastLoginAt: latestMeta?.ts ? new Date(latestMeta.ts).toISOString() : null,
            lastPlatform: latestMeta?.platform || (hasAndroidInstall ? 'android' : null),
            activeDates: activeDatesDesc,
            androidDates: androidDatesDesc,
            dailyMatrix
        };
    });

    const dailySummary: DailySummaryPoint[] = dateKeys.map((dk) => {
        const bucket = dailyTotals.get(dk)!;
        return {
            date: dk,
            label: formatDayLabel(dk),
            activeCount: bucket.activeEmails.size,
            androidActiveCount: bucket.androidEmails.size,
            activeEmails: Array.from(bucket.activeEmails).sort()
        };
    });

    const totalDailySum = dailySummary.reduce((acc, d) => acc + d.activeCount, 0);
    const avgDailyActive14d = dailySummary.length > 0 ? Number((totalDailySum / dailySummary.length).toFixed(1)) : 0;

    return {
        testers: enriched,
        summary: {
            totalTesters: enriched.length,
            addedToConsole: enriched.filter(t => t.status === 'added_to_console').length,
            pendingConsole: enriched.filter(t => t.status !== 'added_to_console').length,
            withAppAccount: enriched.filter(t => t.hasAccount).length,
            withAndroidApp: enriched.filter(t => t.hasAndroidInstall).length,
            activeTodayCount: enriched.filter(t => t.loggedInToday).length,
            activeTodayAndroidCount: enriched.filter(t => t.loggedInTodayAndroid).length,
            avgDailyActive14d,
            todayDate,
            timezone: IST_TIMEZONE,
            dailySummary
        }
    };
}

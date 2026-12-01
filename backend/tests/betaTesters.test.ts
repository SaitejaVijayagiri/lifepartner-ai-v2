import fs from 'fs';
import request from 'supertest';

jest.mock('../src/prisma', () => ({
    prisma: {
        users: {
            count: jest.fn(),
            findMany: jest.fn(),
            findUnique: jest.fn(),
            update: jest.fn(),
        },
        profiles: {
            findUnique: jest.fn(),
            update: jest.fn(),
        },
        transactions: {
            aggregate: jest.fn(),
            findMany: jest.fn(),
        },
        reports: {
            count: jest.fn(),
            findMany: jest.fn(),
            update: jest.fn(),
        },
        contact_inquiries: {
            findMany: jest.fn().mockResolvedValue([]),
            updateMany: jest.fn().mockResolvedValue({ count: 0 }),
            deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        },
        $executeRawUnsafe: jest.fn().mockResolvedValue(1),
        $queryRawUnsafe: jest.fn().mockResolvedValue([]),
    }
}));

jest.mock('../src/middleware/auth', () => ({
    authenticateToken: (req: any, _res: any, next: any) => {
        req.user = { userId: 'admin-id' };
        next();
    },
    authenticateOptional: (req: any, _res: any, next: any) => {
        req.user = { userId: 'admin-id' };
        next();
    },
    requireAdmin: (_req: any, _res: any, next: any) => next()
}));

jest.mock('../src/middleware/adminAuth', () => ({
    adminAuth: (_req: any, _res: any, next: any) => next()
}));

import { prisma } from '../src/prisma';
import {
    parseTesterEmails,
    getDataFilePath,
    getTestersWithDailyLoginStats,
    autoEnrollAndroidTester,
    clearAutoEnrollCache
} from '../src/services/betaTesters';
import { detectRequestPlatform, recordDailyUserActive } from '../src/services/growthAnalytics';

let app: any;

describe('Beta Testers & Daily Login Tracking', () => {
    const backupFile = getDataFilePath();
    let originalBackup: string | null = null;

    beforeAll(() => {
        if (fs.existsSync(backupFile)) {
            originalBackup = fs.readFileSync(backupFile, 'utf-8');
        }
        const mod = require('../src/server');
        app = mod.app;
    });

    afterAll(() => {
        if (originalBackup !== null) {
            fs.writeFileSync(backupFile, originalBackup, 'utf-8');
        } else if (fs.existsSync(backupFile)) {
            fs.writeFileSync(backupFile, '[]', 'utf-8');
        }
    });

    beforeEach(() => {
        jest.clearAllMocks();
        if (fs.existsSync(backupFile)) {
            fs.writeFileSync(backupFile, '[]', 'utf-8');
        }
    });

    it('parses, deduplicates, and separates valid and invalid tester emails', () => {
        const parsed = parseTesterEmails('Tester1@Gmail.com, invalid-email\n tester2@gmail.com; tester1@gmail.com');
        expect(parsed.valid).toEqual(['tester1@gmail.com', 'tester2@gmail.com']);
        expect(parsed.invalid).toEqual(['invalid-email']);
    });

    it('detects native Android app requests via Capacitor user agent', () => {
        expect(detectRequestPlatform({ headers: { 'user-agent': 'Mozilla/5.0 LifePartnerApp/1.0.9 CapacitorApp NativeAndroidApp' } })).toBe('android');
        expect(detectRequestPlatform({ headers: { 'user-agent': 'Mozilla/5.0 Chrome/120.0' } })).toBe('web');
        expect(detectRequestPlatform({ headers: {} }, 'android')).toBe('android');
    });

    it('records daily user_active growth event with platform metadata and throttles duplicate pings', async () => {
        await recordDailyUserActive('11111111-1111-4111-8111-111111111111', 'android', 'session_me', 'Female');
        await recordDailyUserActive('11111111-1111-4111-8111-111111111111', 'android', 'session_me', 'Female');

        const insertCalls = (prisma.$executeRawUnsafe as jest.Mock).mock.calls.filter(
            (call) => typeof call[0] === 'string' && call[0].includes('INSERT INTO growth_events')
        );
        expect(insertCalls).toHaveLength(1);
        expect(insertCalls[0][1]).toBe('user_active');
        expect(insertCalls[0][2]).toBe('11111111-1111-4111-8111-111111111111');
        expect(insertCalls[0][7]).toContain('"platform":"android"');
    });

    it('POST /admin/testers persists bulk emails and returns enriched daily attendance report', async () => {
        const todayIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);

        (prisma.$queryRawUnsafe as jest.Mock).mockImplementation(async (sql: string) => {
            if (sql.includes('SELECT id, email, name, status, source, created_at, updated_at FROM beta_testers WHERE LOWER(email)')) {
                return [];
            }
            if (sql.includes('INSERT INTO beta_testers')) {
                return [{
                    id: '22222222-2222-4222-8222-222222222222',
                    email: 'alpha@gmail.com',
                    name: 'Admin Manual Entry',
                    status: 'added_to_console',
                    source: 'admin_manual',
                    created_at: new Date(),
                    updated_at: new Date(),
                }];
            }
            if (sql.includes('FROM beta_testers')) {
                return [
                    {
                        id: '22222222-2222-4222-8222-222222222222',
                        email: 'alpha@gmail.com',
                        name: 'Admin Manual Entry',
                        status: 'added_to_console',
                        source: 'admin_manual',
                        created_at: new Date(),
                        updated_at: new Date(),
                    },
                    {
                        id: '33333333-3333-4333-8333-333333333333',
                        email: 'beta@gmail.com',
                        name: 'Admin Manual Entry',
                        status: 'added_to_console',
                        source: 'admin_manual',
                        created_at: new Date(),
                        updated_at: new Date(),
                    }
                ];
            }
            if (sql.includes('FROM users u')) {
                return [{
                    id: 'aaaa1111-1111-4111-8111-111111111111',
                    email: 'alpha@gmail.com',
                    full_name: 'Alpha Tester',
                    last_seen_at: new Date().toISOString(),
                }];
            }
            if (sql.includes('FROM device_tokens')) {
                return [{ user_id: 'aaaa1111-1111-4111-8111-111111111111' }];
            }
            if (sql.includes('FROM growth_events')) {
                return [{
                    user_id: 'aaaa1111-1111-4111-8111-111111111111',
                    active_date: todayIst,
                    is_android: true,
                    hits: 3,
                    last_ts: new Date().toISOString(),
                }];
            }
            return [];
        });

        const res = await request(app)
            .post('/admin/testers')
            .send({
                emails: ['alpha@gmail.com', 'beta@gmail.com', 'not-an-email'],
                status: 'added_to_console'
            });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.added).toBe(2);
        expect(res.body.invalid).toEqual(['not-an-email']);
        expect(res.body.summary.totalTesters).toBe(2);
        expect(res.body.summary.activeTodayCount).toBe(1);
        expect(res.body.summary.activeTodayAndroidCount).toBe(1);

        const alpha = res.body.testers.find((t: any) => t.email === 'alpha@gmail.com');
        expect(alpha.hasAccount).toBe(true);
        expect(alpha.hasAndroidInstall).toBe(true);
        expect(alpha.loggedInToday).toBe(true);
        expect(alpha.loggedInTodayAndroid).toBe(true);
        expect(alpha.activeDays14d).toBe(1);
        expect(alpha.dailyMatrix).toHaveLength(14);
    });

    it('POST /admin/testers/status and DELETE /admin/testers update and remove testers', async () => {
        (prisma.$queryRawUnsafe as jest.Mock).mockResolvedValue([{ id: '22222222-2222-4222-8222-222222222222', email: 'alpha@gmail.com' }]);

        const statusRes = await request(app)
            .post('/admin/testers/status')
            .send({ id: '22222222-2222-4222-8222-222222222222', email: 'alpha@gmail.com', status: 'added_to_console' });
        expect(statusRes.status).toBe(200);
        expect(statusRes.body.status).toBe('added_to_console');

        const delRes = await request(app)
            .delete('/admin/testers?email=alpha@gmail.com');
        expect(delRes.status).toBe(200);
        expect(delRes.body.success).toBe(true);
    });

    it('GET /admin/testers returns 14-day summary even with empty list', async () => {
        (prisma.$queryRawUnsafe as jest.Mock).mockResolvedValue([]);
        const report = await getTestersWithDailyLoginStats(14);
        expect(report.testers).toEqual([]);
        expect(report.summary.dailySummary).toHaveLength(14);
        expect(report.summary.activeTodayCount).toBe(0);
    });

    it('autoEnrollAndroidTester inserts new Android users once and preserves existing added_to_console status', async () => {
        clearAutoEnrollCache();

        (prisma.$queryRawUnsafe as jest.Mock).mockImplementation(async (sql: string) => {
            if (sql.includes('SELECT id, email, name, status, source, created_at, updated_at FROM beta_testers WHERE LOWER(email)')) {
                return [{
                    id: '44444444-4444-4444-8444-444444444444',
                    email: 'existing.tester@gmail.com',
                    name: 'Existing Tester',
                    status: 'added_to_console',
                    source: 'landing_page'
                }];
            }
            if (sql.includes('UPDATE beta_testers') || sql.includes('INSERT INTO beta_testers')) {
                return [{
                    id: '44444444-4444-4444-8444-444444444444',
                    email: 'existing.tester@gmail.com',
                    name: 'Existing Tester',
                    status: 'added_to_console',
                    source: 'landing_page'
                }];
            }
            return [];
        });

        const first = await autoEnrollAndroidTester({ email: 'Existing.Tester@gmail.com', name: 'Android User' });
        const second = await autoEnrollAndroidTester({ email: 'existing.tester@gmail.com', name: 'Android User' });

        expect(first).toBe(true);
        expect(second).toBe(false);

        const updateCalls = (prisma.$queryRawUnsafe as jest.Mock).mock.calls.filter(
            (call) => typeof call[0] === 'string' && call[0].includes('UPDATE beta_testers')
        );
        expect(updateCalls).toHaveLength(1);
        expect(updateCalls[0][2]).toBe('added_to_console');
    });
});

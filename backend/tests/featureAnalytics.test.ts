import request from 'supertest';
import express from 'express';

jest.mock('../src/prisma', () => ({
    prisma: {
        users: {
            count: jest.fn(),
        },
        app_feedback: {
            create: jest.fn(),
            count: jest.fn().mockResolvedValue(0),
            aggregate: jest.fn().mockResolvedValue({ _avg: { rating: 0 } }),
            groupBy: jest.fn().mockResolvedValue([]),
            findMany: jest.fn().mockResolvedValue([]),
        },
        $executeRawUnsafe: jest.fn().mockResolvedValue(0),
        $queryRawUnsafe: jest.fn().mockResolvedValue([]),
    }
}));

jest.mock('../src/middleware/auth', () => ({
    authenticateToken: (req: any, _res: any, next: any) => {
        req.user = { userId: '11111111-1111-4111-8111-111111111111', isAdmin: true };
        next();
    },
    authenticateOptional: (req: any, _res: any, next: any) => {
        if (req.headers['x-mock-auth']) {
            req.user = { userId: req.headers['x-mock-auth'] };
        }
        next();
    },
}));

jest.mock('../src/middleware/adminAuth', () => ({
    adminAuth: (_req: any, _res: any, next: any) => next(),
}));

import analyticsRoutes from '../src/routes/analytics';
import { prisma } from '../src/prisma';
import {
    FEATURE_CATALOG,
    normalizeFeatureKey,
    trackFeatureActivity
} from '../src/services/featureAnalytics';

const app = express();
app.use(express.json());
app.use('/analytics', analyticsRoutes);

describe('Feature Activity Tracking & Improvement Analytics', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.$executeRawUnsafe as jest.Mock).mockResolvedValue(0);
        (prisma.$queryRawUnsafe as jest.Mock).mockResolvedValue([]);
    });

    it('normalizes canonical feature keys and rejects invalid ones', () => {
        expect(normalizeFeatureKey('live_radar')).toBe('live_radar');
        expect(normalizeFeatureKey('feature:ai_search')).toBe('ai_search');
        expect(normalizeFeatureKey('  FEATURE:KUNDLI_ASTROLOGY  ')).toBe('kundli_astrology');
        expect(normalizeFeatureKey('unknown_junk')).toBeNull();
        expect(normalizeFeatureKey(null)).toBeNull();
    });

    it('tracks and throttles duplicate feature activity per user+feature+action', async () => {
        await trackFeatureActivity('kundli_astrology', {
            userId: '22222222-2222-4222-8222-222222222222',
            action: 'open_kundli_modal',
            platform: 'android',
            throttleMs: 60_000
        });

        await trackFeatureActivity('kundli_astrology', {
            userId: '22222222-2222-4222-8222-222222222222',
            action: 'open_kundli_modal',
            platform: 'android',
            throttleMs: 60_000
        });

        const insertCalls = (prisma.$executeRawUnsafe as jest.Mock).mock.calls.filter(
            (call: any[]) => typeof call[0] === 'string' && call[0].includes('INSERT INTO growth_events')
        );
        expect(insertCalls).toHaveLength(1);
        expect(insertCalls[0][1]).toBe('feature:kundli_astrology');
        expect(insertCalls[0][2]).toBe('22222222-2222-4222-8222-222222222222');
        expect(JSON.parse(insertCalls[0][7])).toMatchObject({
            feature: 'kundli_astrology',
            action: 'open_kundli_modal',
            platform: 'android'
        });
    });

    it('records frontend feature events via POST /analytics/track using optional JWT user_id', async () => {
        const res = await request(app)
            .post('/analytics/track')
            .set('x-mock-auth', '33333333-3333-4333-8333-333333333333')
            .send({
                event_name: 'feature:live_radar',
                metadata: { action: 'manual_rescan', platform: 'web', throttleMs: 0 }
            });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);

        const insertCalls = (prisma.$executeRawUnsafe as jest.Mock).mock.calls.filter(
            (call: any[]) => typeof call[0] === 'string' && call[0].includes('INSERT INTO growth_events')
        );
        expect(insertCalls).toHaveLength(1);
        expect(insertCalls[0][1]).toBe('feature:live_radar');
        expect(insertCalls[0][2]).toBe('33333333-3333-4333-8333-333333333333');
    });

    it('persists drop_off_detected telemetry via POST /analytics/event', async () => {
        const res = await request(app)
            .post('/analytics/event')
            .set('x-mock-auth', '44444444-4444-4444-8444-444444444444')
            .send({
                event_type: 'drop_off_detected',
                page: '/onboarding',
                metadata: { stage: 'photo_step' }
            });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);

        const insertCalls = (prisma.$executeRawUnsafe as jest.Mock).mock.calls.filter(
            (call: any[]) => typeof call[0] === 'string' && call[0].includes('INSERT INTO growth_events')
        );
        expect(insertCalls).toHaveLength(1);
        expect(insertCalls[0][1]).toBe('drop_off_detected');
        expect(insertCalls[0][2]).toBe('44444444-4444-4444-8444-444444444444');
    });

    it('returns full feature catalog, user breakdown, and actionable improvement diagnostics on GET /analytics/feature-usage', async () => {
        (prisma.users.count as jest.Mock)
            .mockResolvedValueOnce(100) // totalUsers
            .mockResolvedValueOnce(50); // usersWithPhotos (50% < 70% threshold)

        (prisma.$queryRawUnsafe as jest.Mock).mockImplementation(async (sql: string) => {
            if (sql.includes('GROUP BY ge.event_name') && sql.includes('female_users')) {
                return [
                    {
                        event_name: 'feature:live_radar',
                        total_events: 140,
                        unique_users: 35,
                        female_users: 15,
                        male_users: 20,
                        android_users: 18,
                        web_users: 17,
                        last_used_at: '2026-12-04T15:00:00.000Z'
                    },
                    {
                        event_name: 'feature:match_request',
                        total_events: 80,
                        unique_users: 25,
                        female_users: 8,
                        male_users: 17,
                        android_users: 10,
                        web_users: 15,
                        last_used_at: '2026-12-04T14:50:00.000Z'
                    },
                    {
                        event_name: 'feature:chat_messaging',
                        total_events: 15,
                        unique_users: 5,
                        female_users: 2,
                        male_users: 3,
                        android_users: 2,
                        web_users: 3,
                        last_used_at: '2026-12-04T14:30:00.000Z'
                    }
                ];
            }
            if (sql.includes('action_name')) {
                return [
                    { event_name: 'feature:live_radar', action_name: 'wave_live_user', hits: 90 },
                    { event_name: 'feature:live_radar', action_name: 'switch_tab_active_today', hits: 50 }
                ];
            }
            if (sql.includes('active_pool')) {
                return [{ active_users: 50 }];
            }
            if (sql.includes('zero_result_searches')) {
                return [{ total_searches: 10, zero_result_searches: 4 }];
            }
            if (sql.includes('app_feedback')) {
                return [{ category: 'match_quality', low_count: 3 }];
            }
            if (sql.includes('features_used')) {
                return [
                    {
                        id: 'u1',
                        full_name: 'Ananya Sharma',
                        email: 'ananya@example.com',
                        gender: 'Female',
                        is_verified: true,
                        total_actions: 14,
                        distinct_features: 4,
                        last_active_at: '2026-12-04T15:00:00.000Z',
                        features_used: ['live_radar', 'chat_messaging'],
                        used_android: true
                    }
                ];
            }
            return [];
        });

        const res = await request(app).get('/analytics/feature-usage?range=30d');

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.features).toHaveLength(FEATURE_CATALOG.length);

        const radar = res.body.features.find((f: any) => f.key === 'live_radar');
        expect(radar).toMatchObject({
            uniqueUsers: 35,
            totalEvents: 140,
            adoptionRate: 70,
            femaleUsers: 15,
            maleUsers: 20,
            androidUsers: 18,
            webUsers: 17,
            healthStatus: 'Strong'
        });
        expect(radar.topActions).toEqual([
            { action: 'wave_live_user', count: 90 },
            { action: 'switch_tab_active_today', count: 50 }
        ]);

        const improvementIds = res.body.improvements.map((i: any) => i.id);
        expect(improvementIds).toContain('photo_onboarding_dropoff');
        expect(improvementIds).toContain('request_to_chat_gap');
        expect(improvementIds).toContain('search_zero_results');
        expect(improvementIds).toContain('low_selfie_verification');
        expect(improvementIds).toContain('underused_differentiators');
        expect(improvementIds).toContain('feedback_pain_point');
        expect(improvementIds).toContain('top_performing_feature');

        expect(res.body.engagedUsers).toHaveLength(1);
        expect(res.body.engagedUsers[0]).toMatchObject({
            name: 'Ananya Sharma',
            usedAndroid: true,
            distinctFeatures: 4
        });
    });
});

import request from 'supertest';
import express from 'express';

jest.mock('../src/prisma', () => ({
    prisma: {
        app_feedback: {
            create: jest.fn(),
            count: jest.fn(),
            aggregate: jest.fn(),
            groupBy: jest.fn(),
            findMany: jest.fn(),
        },
        users: {
            count: jest.fn().mockResolvedValue(10),
            findMany: jest.fn().mockResolvedValue([]),
        },
        matches: {
            count: jest.fn().mockResolvedValue(0),
        },
        messages: {
            count: jest.fn().mockResolvedValue(0),
        },
        reports: {
            count: jest.fn().mockResolvedValue(0),
        },
        blocks: {
            count: jest.fn().mockResolvedValue(0),
        },
        $executeRawUnsafe: jest.fn().mockResolvedValue(0),
        $queryRawUnsafe: jest.fn().mockResolvedValue([]),
    }
}));

jest.mock('../src/middleware/auth', () => ({
    authenticateToken: (req: any, _res: any, next: any) => {
        req.user = { userId: 'admin-user-id', isAdmin: true };
        next();
    },
    authenticateOptional: (_req: any, _res: any, next: any) => next(),
}));

jest.mock('../src/middleware/adminAuth', () => ({
    adminAuth: (_req: any, _res: any, next: any) => next(),
}));

import analyticsRoutes from '../src/routes/analytics';
import { prisma } from '../src/prisma';

const app = express();
app.use(express.json());
app.use('/analytics', analyticsRoutes);

describe('Analytics App Feedback Persistence', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('rejects out-of-range ratings on POST /analytics/feedback', async () => {
        const res = await request(app)
            .post('/analytics/feedback')
            .send({ rating: 7, feedback_text: 'Too high' });

        expect(res.status).toBe(400);
        expect((prisma as any).app_feedback.create).not.toHaveBeenCalled();
    });

    it('persists feedback in PostgreSQL and sanitizes non-UUID user_id', async () => {
        ((prisma as any).app_feedback.create as jest.Mock).mockResolvedValue({
            id: '11111111-1111-4111-8111-111111111111',
            created_at: new Date('2026-11-12T15:00:00Z'),
        });

        const res = await request(app)
            .post('/analytics/feedback')
            .send({
                rating: 5,
                category: 'match_quality',
                feedback_text: 'Nearby international search is super fast!',
                user_id: 'not-a-valid-uuid',
                user_name: 'Elena',
            });

        expect(res.status).toBe(201);
        expect(res.body.success).toBe(true);
        expect(res.body.id).toBe('11111111-1111-4111-8111-111111111111');
        expect((prisma as any).app_feedback.create).toHaveBeenCalledWith({
            data: expect.objectContaining({
                rating: 5,
                category: 'match_quality',
                feedback_text: 'Nearby international search is super fast!',
                user_id: null,
                user_name: 'Elena',
            })
        });
    });

    it('returns persistent feedback counts, average rating, and rows on GET /analytics/insights', async () => {
        ((prisma as any).app_feedback.count as jest.Mock).mockResolvedValue(2);
        ((prisma as any).app_feedback.aggregate as jest.Mock).mockResolvedValue({ _avg: { rating: 4.5 } });
        ((prisma as any).app_feedback.groupBy as jest.Mock).mockResolvedValue([
            { rating: 5, _count: { _all: 1 } },
            { rating: 4, _count: { _all: 1 } },
        ]);
        ((prisma as any).app_feedback.findMany as jest.Mock).mockResolvedValue([
            {
                id: 'fb-1',
                rating: 5,
                category: 'overall_experience',
                feedback_text: 'Great!',
                user_name: 'Elena',
                created_at: new Date('2026-11-12T15:00:00Z'),
            },
            {
                id: 'fb-2',
                rating: 4,
                category: 'chat_experience',
                feedback_text: 'Smooth',
                user_name: 'Arjun',
                created_at: new Date('2026-11-12T14:00:00Z'),
            }
        ]);

        const res = await request(app).get('/analytics/insights');

        expect(res.status).toBe(200);
        expect(res.body.summary.totalFeedbackSubmitted).toBe(2);
        expect(res.body.summary.averageRating).toBe(4.5);
        expect(res.body.summary.ratingCounts).toEqual({ 5: 1, 4: 1, 3: 0, 2: 0, 1: 0 });
        expect(res.body.recentFeedback).toHaveLength(2);
    });

    it('ignores automated search engine crawlers on /analytics/pageview and /analytics/track', async () => {
        const res = await request(app)
            .post('/analytics/pageview')
            .set('User-Agent', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)')
            .send({ path: '/', is_unique: true });

        expect(res.status).toBe(200);
        expect(res.body.ignoredBot).toBe(true);
        expect((prisma as any).$queryRawUnsafe).not.toHaveBeenCalled();
    });

    it('returns monthlyTrends array on GET /analytics/growth-metrics', async () => {
        ((prisma as any).users.count as jest.Mock).mockResolvedValue(10);
        ((prisma as any).$queryRawUnsafe as jest.Mock).mockResolvedValue([]);

        const res = await request(app).get('/analytics/growth-metrics?range=all');
        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(Array.isArray(res.body.monthlyTrends)).toBe(true);
    });

    it('detects visitor country accurately from Vercel geo header or timezone without en-US bias', async () => {
        ((prisma as any).$queryRawUnsafe as jest.Mock).mockResolvedValue([
            { total_views: 1, today_views: 1, unique_visitors: 1, countries_count: 1 }
        ]);

        const headerRes = await request(app)
            .post('/analytics/pageview')
            .set('x-vercel-ip-country', 'in')
            .set('Accept-Language', 'en-US,en;q=0.9')
            .send({ path: '/', is_unique: true, language: 'en-US' });
        expect(headerRes.status).toBe(200);
        expect(headerRes.body.detected_country).toBe('IN');

        const tzRes = await request(app)
            .post('/analytics/pageview')
            .set('Accept-Language', 'en-US')
            .send({ path: '/free-matrimony', timezone: 'Asia/Kolkata', language: 'en-US' });
        expect(tzRes.status).toBe(200);
        expect(tzRes.body.detected_country).toBe('IN');

        const neutralRes = await request(app)
            .post('/analytics/pageview')
            .set('Accept-Language', 'en-US')
            .send({ path: '/', timezone: 'UTC', language: 'en-US' });
        expect(neutralRes.status).toBe(200);
        expect(neutralRes.body.detected_country).toBe('GLOBAL');
    });
});

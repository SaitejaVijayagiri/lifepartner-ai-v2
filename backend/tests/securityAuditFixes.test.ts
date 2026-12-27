import request from 'supertest';

const mockEmit = jest.fn();
const mockToEmit = jest.fn();

jest.mock('../src/prisma', () => ({
    prisma: {
        users: {
            findUnique: jest.fn(),
            findFirst: jest.fn().mockResolvedValue(null),
            update: jest.fn().mockResolvedValue({ id: 'u1' }),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        profiles: {
            findUnique: jest.fn().mockResolvedValue(null),
            upsert: jest.fn().mockResolvedValue({}),
        },
        blocks: {
            findFirst: jest.fn().mockResolvedValue(null),
            upsert: jest.fn().mockResolvedValue({}),
        },
        transactions: {
            findFirst: jest.fn().mockResolvedValue(null),
            create: jest.fn().mockResolvedValue({ id: 'tx-1' }),
        },
        reports: {
            create: jest.fn().mockResolvedValue({ id: 'rep-1' }),
            findMany: jest.fn().mockResolvedValue([]),
        },
        notifications: {
            findUnique: jest.fn().mockResolvedValue(null),
            update: jest.fn().mockResolvedValue({}),
        },
        $transaction: jest.fn(async (fn: any) => fn({
            users: {
                findUnique: (require('../src/prisma').prisma.users.findUnique),
                updateMany: (require('../src/prisma').prisma.users.updateMany),
            },
            transactions: {
                findFirst: (require('../src/prisma').prisma.transactions.findFirst),
                create: (require('../src/prisma').prisma.transactions.create),
            },
        })),
    },
}));

jest.mock('../src/middleware/auth', () => ({
    authenticateToken: (req: any, _res: any, next: any) => {
        req.user = { userId: req.headers['x-test-user-id'] || 'u1' };
        next();
    },
    authenticateOptional: (req: any, _res: any, next: any) => next(),
    invalidateAuthCache: jest.fn(),
}));

jest.mock('../src/middleware/adminAuth', () => ({
    adminAuth: (_req: any, _res: any, next: any) => next(),
}));

jest.mock('../src/socket', () => ({
    initSocket: jest.fn(),
    isUserOnline: jest.fn().mockReturnValue(false),
    getIO: () => ({
        emit: mockEmit,
        to: () => ({ emit: mockToEmit }),
    }),
}));

jest.mock('../src/services/featureAnalytics', () => ({
    trackFeatureActivity: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../src/services/growthAnalytics', () => ({
    trackGrowthEvent: jest.fn().mockResolvedValue(undefined),
}));

import { prisma } from '../src/prisma';

let app: any;

describe('Security Audit Regression Tests', () => {
    beforeAll(() => {
        app = require('../src/server').app;
    });

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.blocks.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.users.findUnique as jest.Mock).mockResolvedValue({
            id: 'u2',
            coins: 500,
            is_banned: false,
            is_deactivated: false,
        });
        (prisma.users.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
        (prisma.transactions.create as jest.Mock).mockResolvedValue({ id: 'tx-1' });
    });

    it('POST /wallet/gift enforces server-side catalog price and ignores tampered client cost', async () => {
        const res = await request(app)
            .post('/wallet/gift')
            .send({ toUserId: 'u2', giftId: 'rose', cost: 1 });

        expect(res.status).toBe(200);
        expect(prisma.users.updateMany).toHaveBeenCalledWith({
            where: { id: 'u1', coins: { gte: 10 } },
            data: { coins: { decrement: 10 } },
        });
        expect(prisma.transactions.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({ amount: 10 }),
            })
        );
    });

    it('POST /wallet/gift deduplicates repeated requests with same Idempotency-Key', async () => {
        (prisma.transactions.findFirst as jest.Mock).mockResolvedValueOnce({ id: 'existing-tx' });
        const res = await request(app)
            .post('/wallet/gift')
            .set('Idempotency-Key', 'gift-idem-1')
            .send({ toUserId: 'u2', giftId: 'rose', cost: 10 });

        expect(res.status).toBe(200);
        expect(res.body.duplicate).toBe(true);
        expect(prisma.users.updateMany).not.toHaveBeenCalled();
        expect(prisma.transactions.create).not.toHaveBeenCalled();
    });

    it('POST /wallet/gift rejects unknown gift IDs', async () => {
        const res = await request(app)
            .post('/wallet/gift')
            .send({ toUserId: 'u2', giftId: 'free_hack_gift', cost: 1 });

        expect(res.status).toBe(400);
    });

    it('GET /photo/r2 blocks private verification and chat prefixes', async () => {
        const verRes = await request(app).get('/photo/r2/verifications/u1/doc_123.jpg');
        expect(verRes.status).toBe(403);

        const chatRes = await request(app).get('/photo/r2/chat/u1/private.jpg');
        expect(chatRes.status).toBe(403);
    });

    it('POST /reports rejects self-reports', async () => {
        const res = await request(app)
            .post('/reports')
            .send({ reportedId: 'u1', reason: 'test' });

        expect(res.status).toBe(400);
    });

    it('POST /notifications/:id/click rejects invalid UUIDs', async () => {
        const res = await request(app)
            .post('/notifications/not-a-valid-uuid/click')
            .send({ action: 'open' });

        expect(res.status).toBe(400);
    });

    it('POST /ai/compatibility blocks requests when users are blocked', async () => {
        (prisma.blocks.findFirst as jest.Mock).mockResolvedValueOnce({ blocker_id: 'u1' });

        const res = await request(app)
            .post('/ai/compatibility')
            .send({ targetUserId: 'u2' });

        expect(res.status).toBe(403);
    });

    it('POST /games/scenario/start blocks requests when users are blocked', async () => {
        (prisma.blocks.findFirst as jest.Mock).mockResolvedValueOnce({ blocker_id: 'u2' });

        const res = await request(app)
            .post('/games/scenario/start')
            .send({ partnerId: 'u2' });

        expect(res.status).toBe(403);
    });

    it('POST /games/start blocks requests when users are blocked', async () => {
        (prisma.blocks.findFirst as jest.Mock).mockResolvedValueOnce({ blocker_id: 'u2' });

        const res = await request(app)
            .post('/games/start')
            .send({ partnerId: 'u2' });

        expect(res.status).toBe(403);
    });
});

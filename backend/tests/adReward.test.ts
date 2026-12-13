import request from 'supertest';
import express from 'express';

jest.mock('../src/prisma', () => ({
    prisma: {
        users: {
            findUnique: jest.fn(),
            update: jest.fn(),
        },
        profiles: {
            findUnique: jest.fn(),
            upsert: jest.fn(),
        },
        transactions: {
            create: jest.fn(),
            findMany: jest.fn(),
        },
        $transaction: jest.fn((callback) => callback(require('../src/prisma').prisma)),
    },
}));

jest.mock('../src/middleware/auth', () => ({
    authenticateToken: (req: any, _res: any, next: any) => {
        req.user = { userId: 'test-user-1' };
        next();
    },
}));

jest.mock('../src/services/featureAnalytics', () => ({
    trackFeatureActivity: jest.fn(() => Promise.resolve()),
}));

import walletRouter from '../src/routes/wallet';
import { prisma } from '../src/prisma';

const app = express();
app.use(express.json());
app.use('/wallet', walletRouter);

describe('POST /wallet/ad-reward', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('rejects invalid reward types with 400', async () => {
        const res = await request(app)
            .post('/wallet/ad-reward')
            .send({ rewardType: 'invalid_type' });

        expect(res.status).toBe(400);
    });

    it('awards +15 coins and increments today counter when under daily cap', async () => {
        const todayStr = new Date().toISOString().split('T')[0];
        (prisma.profiles.findUnique as jest.Mock).mockResolvedValue({
            metadata: { ad_rewards: { date: todayStr, coins_count: 1, dm_count: 0, media_pass_count: 0 } },
        });
        (prisma.profiles.upsert as jest.Mock).mockResolvedValue({});
        (prisma.users.update as jest.Mock).mockResolvedValue({ coins: 45, free_direct_messages: 3 });
        (prisma.transactions.create as jest.Mock).mockResolvedValue({});

        const res = await request(app)
            .post('/wallet/ad-reward')
            .send({ rewardType: 'coins' });

        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({
            success: true,
            rewardType: 'coins',
            coinsAwarded: 15,
            newBalance: 45,
            dailyRemaining: 3,
        });
        expect(prisma.users.update).toHaveBeenCalledWith(
            expect.objectContaining({
                where: { id: 'test-user-1' },
                data: { coins: { increment: 15 } },
            })
        );
    });

    it('enforces daily cap (5 coin ads/day) with 429', async () => {
        const todayStr = new Date().toISOString().split('T')[0];
        (prisma.profiles.findUnique as jest.Mock).mockResolvedValue({
            metadata: { ad_rewards: { date: todayStr, coins_count: 5, dm_count: 0, media_pass_count: 0 } },
        });

        const res = await request(app)
            .post('/wallet/ad-reward')
            .send({ rewardType: 'coins' });

        expect(res.status).toBe(429);
        expect(res.body.limitReached).toBe(true);
        expect(prisma.users.update).not.toHaveBeenCalled();
    });

    it('awards +1 free direct message and increments dm_count', async () => {
        (prisma.profiles.findUnique as jest.Mock).mockResolvedValue({ metadata: {} });
        (prisma.profiles.upsert as jest.Mock).mockResolvedValue({});
        (prisma.users.update as jest.Mock).mockResolvedValue({ coins: 30, free_direct_messages: 1 });
        (prisma.transactions.create as jest.Mock).mockResolvedValue({});

        const res = await request(app)
            .post('/wallet/ad-reward')
            .send({ rewardType: 'direct_message' });

        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({
            success: true,
            rewardType: 'direct_message',
            dmAwarded: 1,
            freeDirectMessages: 1,
            dailyRemaining: 2,
        });
    });

    it('acquires FOR UPDATE transaction lock and prevents duplicate daily spark claim', async () => {
        const executeRawMock = jest.fn().mockResolvedValue(1);
        (prisma as any).$executeRaw = executeRawMock;
        const todayStr = new Date().toISOString().split('T')[0];

        (prisma.profiles.findUnique as jest.Mock).mockResolvedValue({
            metadata: { last_spark_claimed_date: todayStr }
        });

        const res = await request(app).post('/wallet/spark/claim');

        expect(res.status).toBe(200);
        expect(res.body.alreadyClaimed).toBe(true);
        expect(executeRawMock).toHaveBeenCalled();
        expect(prisma.users.update).not.toHaveBeenCalled();

        delete (prisma as any).$executeRaw;
    });
});

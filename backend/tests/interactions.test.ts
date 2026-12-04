
import request from 'supertest';

// Mock Prisma
jest.mock('../src/prisma', () => ({
    prisma: {
        users: {
            findUnique: jest.fn(),
            findMany: jest.fn(),
            findFirst: jest.fn().mockResolvedValue(null),
        },
        interactions: {
            count: jest.fn(),
            upsert: jest.fn(),
            findMany: jest.fn(),
            findFirst: jest.fn().mockResolvedValue(null),
            update: jest.fn(),
            deleteMany: jest.fn(),
            create: jest.fn(),
            findUnique: jest.fn(),
        },
        notifications: {
            create: jest.fn(),
        },
        matches: {
            deleteMany: jest.fn(),
            findMany: jest.fn(),
            findFirst: jest.fn().mockResolvedValue(null),
        },
        blocks: {
            create: jest.fn(),
            upsert: jest.fn(),
            deleteMany: jest.fn(),
            findMany: jest.fn(),
            findFirst: jest.fn().mockResolvedValue(null),
        },
        contact_inquiries: {
            create: jest.fn(),
        },
        reports: {
            create: jest.fn(),
        }
    }
}));

// Mock Auth
jest.mock('../src/middleware/auth', () => ({
    authenticateToken: (req: any, res: any, next: any) => {
        req.user = { userId: 'my-user-id' };
        next();
    },
    authenticateOptional: (req: any, res: any, next: any) => {
        req.user = { userId: 'my-user-id' };
        next();
    },
    requireAdmin: (req: any, res: any, next: any) => next()
}));

// Mock Services
jest.mock('../src/services/email', () => ({
    EmailService: {
        sendInterestReceivedEmail: jest.fn(),
        sendMatchAcceptedEmail: jest.fn(),
    }
}));

import { prisma } from '../src/prisma';

let app: any;

describe('Interactions Routes (Prisma)', () => {
    beforeAll(() => {
        const mod = require('../src/server');
        app = mod.app;
    });

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.users.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.interactions.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.interactions.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.interactions.count as jest.Mock).mockResolvedValue(0);
        (prisma.interactions.upsert as jest.Mock).mockResolvedValue({ id: 'int1' });
        (prisma.notifications.create as jest.Mock).mockResolvedValue({ id: 'notif1' });
        (prisma.matches.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.blocks.findFirst as jest.Mock).mockResolvedValue(null);
    });

    describe('POST /interest', () => {
        it('should send interest (upsert interaction)', async () => {
            // Mock users
            (prisma.users.findUnique as jest.Mock)
                .mockResolvedValueOnce({ full_name: 'Me', is_premium: false }) // Me
                .mockResolvedValueOnce({ full_name: 'Target', email: 't@example.com' }); // Target



            // Mock upsert
            (prisma.interactions.upsert as jest.Mock).mockResolvedValue({ id: 'int1' });

            const res = await request(app)
                .post('/interactions/interest')
                .send({ toUserId: 'target-id' });

            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            expect(prisma.interactions.upsert).toHaveBeenCalledWith(expect.objectContaining({
                where: expect.objectContaining({
                    from_user_id_to_user_id_type: expect.anything()
                })
            }));
        });
    });

    describe('POST /interest unlimited female friend requests', () => {
        it('allows females (even non-premium) to send unlimited friend requests past 25/day', async () => {
            (prisma.interactions.count as jest.Mock).mockResolvedValue(100);

            for (let i = 0; i < 30; i++) {
                (prisma.users.findUnique as jest.Mock)
                    .mockResolvedValueOnce({
                        full_name: 'Ananya',
                        gender: 'Female',
                        is_premium: false,
                        profiles: { photos: [], metadata: {} }
                    })
                    .mockResolvedValueOnce({ full_name: `Target ${i}`, email: `t${i}@example.com` });

                const res = await request(app)
                    .post('/interactions/interest')
                    .send({ toUserId: `female-unlimited-target-${i}` });

                expect(res.status).toBe(200);
                expect(res.body.success).toBe(true);
            }

            expect(prisma.interactions.count).not.toHaveBeenCalled();
            expect(prisma.interactions.upsert).toHaveBeenCalledTimes(30);
        });

        it('recognizes trimmed, synonym, and profile-metadata female genders for unlimited requests', async () => {
            (prisma.interactions.count as jest.Mock).mockResolvedValue(50);

            const femaleSenderVariants = [
                { id: 'v1', user: { full_name: 'Riya', gender: ' female ', is_premium: false, profiles: { metadata: {} } } },
                { id: 'v2', user: { full_name: 'Meera', gender: 'Woman', is_premium: false, profiles: { metadata: {} } } },
                { id: 'v3', user: { full_name: 'Neha', gender: null, is_premium: false, profiles: { metadata: { gender: 'Female' } } } },
            ];

            for (const variant of femaleSenderVariants) {
                (prisma.users.findUnique as jest.Mock)
                    .mockResolvedValueOnce(variant.user)
                    .mockResolvedValueOnce({ full_name: 'Target', email: 't@example.com' });

                const res = await request(app)
                    .post('/interactions/interest')
                    .send({ toUserId: `variant-target-${variant.id}` });

                expect(res.status).toBe(200);
                expect(res.body.success).toBe(true);
            }

            expect(prisma.interactions.count).not.toHaveBeenCalled();
        });

        it('caps non-premium male users at 25 requests per 24h while allowing premium males', async () => {
            (prisma.interactions.count as jest.Mock).mockResolvedValueOnce(25);
            (prisma.users.findUnique as jest.Mock)
                .mockResolvedValueOnce({ full_name: 'Rahul', gender: 'Male', is_premium: false, profiles: { metadata: {} } })
                .mockResolvedValueOnce({ full_name: 'Target', email: 't@example.com' });

            const cappedRes = await request(app)
                .post('/interactions/interest')
                .send({ toUserId: 'male-capped-target' });

            expect(cappedRes.status).toBe(429);
            expect(cappedRes.body.requiresUpgrade).toBe(true);
            expect(prisma.interactions.upsert).not.toHaveBeenCalled();

            (prisma.users.findUnique as jest.Mock)
                .mockResolvedValueOnce({ full_name: 'Vikram', gender: 'Male', is_premium: true, profiles: { metadata: {} } })
                .mockResolvedValueOnce({ full_name: 'Target', email: 't@example.com' });

            const premiumRes = await request(app)
                .post('/interactions/interest')
                .send({ toUserId: 'male-premium-target' });

            expect(premiumRes.status).toBe(200);
            expect(premiumRes.body.success).toBe(true);
        });
    });

    describe('GET /who-liked-me', () => {
        it('should return blurred likes for free user', async () => {
            // Mock user as NON-premium
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({ is_premium: false });

            // Mock matches
            (prisma.matches.findMany as jest.Mock).mockResolvedValue([
                {
                    user_a_id: 'u2',
                    created_at: new Date(),
                    is_liked: true,
                    users_matches_user_a_idTousers: {
                        id: 'u2',
                        full_name: 'Admirer',
                        profiles: { metadata: { location: { city: 'Paris' } } }
                    }
                }
            ]);

            const res = await request(app).get('/interactions/who-liked-me');
            expect(res.status).toBe(200);
            expect(res.body.isPremium).toBe(false);
            expect(res.body.likes[0].isBlurred).toBe(true);
            expect(res.body.likes[0].name).toBe("???");
        });
    });
});

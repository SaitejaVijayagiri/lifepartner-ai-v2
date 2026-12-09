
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

        it('blocks male accounts without a real photo from sending unsolicited interest to female profiles, while allowing men with a real photo', async () => {
            (prisma.users.findUnique as jest.Mock)
                .mockResolvedValueOnce({
                    full_name: 'PhotoLess Guy',
                    gender: 'Male',
                    is_premium: false,
                    avatar_url: 'https://api.dicebear.com/7.x/avataaars/svg?seed=photoless',
                    profiles: { photos: [], metadata: {} }
                })
                .mockResolvedValueOnce({
                    full_name: 'Priya',
                    email: 'priya@example.com',
                    gender: 'Female',
                    profiles: { metadata: {} }
                });

            const blockedRes = await request(app)
                .post('/interactions/interest')
                .send({ toUserId: 'female-target-1' });

            expect(blockedRes.status).toBe(403);
            expect(blockedRes.body.error).toBe('Photo Required');
            expect(blockedRes.body.requiresPhoto).toBe(true);
            expect(prisma.interactions.upsert).not.toHaveBeenCalled();

            (prisma.users.findUnique as jest.Mock)
                .mockResolvedValueOnce({
                    full_name: 'Photo Guy',
                    gender: 'Male',
                    is_premium: false,
                    avatar_url: 'https://cdn.lifepartnerai.in/u/arjun.jpg',
                    profiles: { photos: ['https://cdn.lifepartnerai.in/u/arjun.jpg'], metadata: {} }
                })
                .mockResolvedValueOnce({
                    full_name: 'Priya',
                    email: 'priya@example.com',
                    gender: 'Female',
                    profiles: { metadata: {} }
                });

            const allowedRes = await request(app)
                .post('/interactions/interest')
                .send({ toUserId: 'female-target-1' });

            expect(allowedRes.status).toBe(200);
            expect(allowedRes.body.success).toBe(true);
            expect(prisma.interactions.upsert).toHaveBeenCalled();
        });
    });

    describe('GET /interactions/requests smart sorting', () => {
        it('prioritizes verified real-photo senders first, then photo senders, then photo-less senders', async () => {
            const now = Date.now();
            (prisma.interactions.findMany as jest.Mock).mockResolvedValue([
                {
                    id: 'req-nophoto',
                    created_at: new Date(now),
                    users_interactions_from_user_idTousers: {
                        id: 'u-nophoto',
                        full_name: 'Newest NoPhoto',
                        avatar_url: 'https://api.dicebear.com/7.x/initials/svg?seed=np',
                        age: 28,
                        gender: 'Male',
                        profiles: { photos: [], metadata: {} }
                    }
                },
                {
                    id: 'req-photo',
                    created_at: new Date(now - 60_000),
                    users_interactions_from_user_idTousers: {
                        id: 'u-photo',
                        full_name: 'Photo Sender',
                        avatar_url: 'https://cdn.lifepartnerai.in/u/photo.jpg',
                        age: 29,
                        gender: 'Male',
                        profiles: { photos: ['https://cdn.lifepartnerai.in/u/photo.jpg'], metadata: {} }
                    }
                },
                {
                    id: 'req-verified',
                    created_at: new Date(now - 120_000),
                    users_interactions_from_user_idTousers: {
                        id: 'u-verified',
                        full_name: 'Verified Photo Sender',
                        avatar_url: 'https://cdn.lifepartnerai.in/u/verified.jpg',
                        age: 30,
                        gender: 'Male',
                        profiles: { photos: ['https://cdn.lifepartnerai.in/u/verified.jpg'], metadata: { id_verified: true } }
                    }
                }
            ]);

            const res = await request(app).get('/interactions/requests');

            expect(res.status).toBe(200);
            expect(res.body.map((r: any) => r.interactionId)).toEqual([
                'req-verified',
                'req-photo',
                'req-nophoto'
            ]);
            expect(res.body[0].fromUser.hasValidPhoto).toBe(true);
            expect(res.body[2].fromUser.hasValidPhoto).toBe(false);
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

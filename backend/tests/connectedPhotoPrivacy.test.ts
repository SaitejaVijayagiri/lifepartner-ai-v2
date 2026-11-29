import request from 'supertest';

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
            updateMany: jest.fn(),
            deleteMany: jest.fn(),
            create: jest.fn(),
            findUnique: jest.fn(),
        },
        notifications: {
            create: jest.fn().mockResolvedValue({ id: 'n1' }),
        },
        matches: {
            deleteMany: jest.fn(),
            findMany: jest.fn().mockResolvedValue([]),
            findFirst: jest.fn().mockResolvedValue(null),
            findUnique: jest.fn().mockResolvedValue(null),
        },
        messages: {
            groupBy: jest.fn().mockResolvedValue([]),
            findMany: jest.fn().mockResolvedValue([]),
        },
        blocks: {
            create: jest.fn(),
            upsert: jest.fn(),
            deleteMany: jest.fn(),
            findMany: jest.fn().mockResolvedValue([]),
            findFirst: jest.fn().mockResolvedValue(null),
        },
        verification_requests: {
            findFirst: jest.fn().mockResolvedValue(null),
            findMany: jest.fn().mockResolvedValue([]),
        },
        contact_inquiries: {
            create: jest.fn(),
        },
        reports: {
            create: jest.fn(),
        }
    }
}));

jest.mock('../src/middleware/auth', () => ({
    authenticateToken: (req: any, _res: any, next: any) => {
        req.user = { userId: 'viewer-user-id' };
        next();
    },
    authenticateOptional: (req: any, _res: any, next: any) => {
        req.user = { userId: 'viewer-user-id' };
        next();
    },
    requireAdmin: (_req: any, _res: any, next: any) => next()
}));

jest.mock('../src/services/email', () => ({
    EmailService: {
        sendInterestReceivedEmail: jest.fn().mockResolvedValue(undefined),
        sendMatchAcceptedEmail: jest.fn().mockResolvedValue(undefined),
    }
}));

import { prisma } from '../src/prisma';
import { matchCache, invalidateUserMatchCache } from '../src/routes/matches';

let app: any;

describe('Connected Match Photo Unblurring & Privacy Regression Tests', () => {
    beforeAll(() => {
        const mod = require('../src/server');
        app = mod.app;
    });

    beforeEach(() => {
        jest.clearAllMocks();
        matchCache.clear(false);
    });

    it('unblurs photos and returns photo array for connected users in GET /interactions/connections while keeping direct_pending blurred', async () => {
        (prisma.interactions.findMany as jest.Mock).mockResolvedValueOnce([
            {
                id: 'conn-1',
                status: 'connected',
                created_at: new Date(),
                from_user_id: 'partner-connected',
                to_user_id: 'viewer-user-id',
                users_interactions_from_user_idTousers: {
                    id: 'partner-connected',
                    full_name: 'Ananya Sharma',
                    avatar_url: 'https://cdn.example.com/ananya-1.jpg',
                    city: 'Hyderabad',
                    location_name: 'Hyderabad, Telangana',
                    profiles: {
                        photos: ['https://cdn.example.com/ananya-1.jpg', 'https://cdn.example.com/ananya-2.jpg'],
                        stories: [],
                        metadata: { photo_privacy: 'blurred_until_accept', career: { profession: 'Architect' } }
                    }
                },
                users_interactions_to_user_idTousers: {
                    id: 'viewer-user-id',
                    full_name: 'Viewer',
                    avatar_url: null,
                    city: 'Hyderabad',
                    location_name: 'Hyderabad',
                    profiles: { photos: [], stories: [], metadata: {} }
                }
            },
            {
                id: 'conn-2',
                status: 'direct_pending',
                created_at: new Date(),
                from_user_id: 'viewer-user-id',
                to_user_id: 'partner-pending',
                users_interactions_from_user_idTousers: {
                    id: 'viewer-user-id',
                    full_name: 'Viewer',
                    avatar_url: null,
                    city: 'Hyderabad',
                    location_name: 'Hyderabad',
                    profiles: { photos: [], stories: [], metadata: {} }
                },
                users_interactions_to_user_idTousers: {
                    id: 'partner-pending',
                    full_name: 'Priya Nair',
                    avatar_url: 'https://cdn.example.com/priya-1.jpg',
                    city: 'Bengaluru',
                    location_name: 'Bengaluru',
                    profiles: {
                        photos: ['https://cdn.example.com/priya-1.jpg'],
                        stories: [],
                        metadata: { photo_privacy: 'blurred_until_accept' }
                    }
                }
            }
        ]);

        const res = await request(app).get('/interactions/connections');
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);

        const connectedEntry = res.body.find((c: any) => c.partner?.id === 'partner-connected');
        expect(connectedEntry).toBeDefined();
        expect(connectedEntry.partner.isBlurred).toBe(false);
        expect(connectedEntry.partner.hasValidPhoto).toBe(true);
        expect(connectedEntry.partner.photoUrl).toBe('https://cdn.example.com/ananya-1.jpg');
        expect(connectedEntry.partner.photos).toEqual([
            'https://cdn.example.com/ananya-1.jpg',
            'https://cdn.example.com/ananya-2.jpg'
        ]);

        const pendingEntry = res.body.find((c: any) => c.partner?.id === 'partner-pending');
        expect(pendingEntry).toBeDefined();
        expect(pendingEntry.partner.isBlurred).toBe(true);
        expect(pendingEntry.partner.photoUrl).toBe('/avatar-fallback.svg');
        expect(pendingEntry.partner.photos).toEqual([]);
    });

    it('unblurs GET /profile/:id when connected via interaction fallback and stays blurred for unconnected users', async () => {
        const targetUuid = '11111111-1111-4111-8111-111111111111';

        (prisma.users.findUnique as jest.Mock).mockImplementation((args: any) => {
            if (args?.where?.id === targetUuid) {
                return Promise.resolve({
                    id: targetUuid,
                    full_name: 'Kavya Reddy',
                    age: 26,
                    gender: 'Female',
                    city: 'Hyderabad',
                    location_name: 'Hyderabad',
                    avatar_url: 'https://cdn.example.com/kavya-1.jpg',
                    is_premium: false,
                    is_banned: false,
                    is_deactivated: false,
                    referral_code: 'KAVYA26',
                    profiles: {
                        photos: ['https://cdn.example.com/kavya-1.jpg'],
                        stories: [],
                        raw_prompt: 'Family-oriented designer.',
                        metadata: { photo_privacy: 'blurred_until_accept' }
                    },
                    _count: { matches_matches_user_b_idTousers: 4 }
                });
            }
            return Promise.resolve({
                id: 'viewer-user-id',
                full_name: 'Rahul',
                is_premium: true,
                profiles: { metadata: {} }
            });
        });

        // Case 1: Request record is absent/null, but areUsersConnected finds a connected interaction/match
        (prisma.interactions.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.interactions.findFirst as jest.Mock).mockResolvedValueOnce({ id: 'connected-direct-row' });

        const connectedRes = await request(app).get(`/profile/${targetUuid}`);
        expect(connectedRes.status).toBe(200);
        expect(connectedRes.body.match_status).toBe('connected');
        expect(connectedRes.body.isBlurred).toBe(false);
        expect(connectedRes.body.hasValidPhoto).toBe(true);
        expect(connectedRes.body.photoUrl).toBe('https://cdn.example.com/kavya-1.jpg');
        expect(connectedRes.body.photos).toEqual(['https://cdn.example.com/kavya-1.jpg']);

        // Case 2: Not connected at all -> must remain strictly blurred
        (prisma.interactions.findFirst as jest.Mock).mockResolvedValueOnce(null);
        (prisma.matches.findFirst as jest.Mock).mockResolvedValueOnce(null);

        const blurredRes = await request(app).get(`/profile/${targetUuid}`);
        expect(blurredRes.status).toBe(200);
        expect(blurredRes.body.isBlurred).toBe(true);
        expect(blurredRes.body.photoUrl).toBe('/avatar-fallback.svg');
        expect(blurredRes.body.photos).toEqual([]);
    });

    it('invalidates both recommendation and daily AI soulmate caches on request accept and returns unblurred partner photos', async () => {
        matchCache.set('viewer-user-id_rec_sall_c', { data: [], expiresAt: Date.now() + 60000 });
        matchCache.set('partner-1_rec_sall_c', { data: [], expiresAt: Date.now() + 60000 });
        matchCache.set('ai_soulmate_viewer-user-id_2026-11-30', { data: { id: 'partner-1' }, expiresAt: Date.now() + 60000 });
        matchCache.set('ai_soulmate_partner-1_2026-11-30', { data: { id: 'viewer-user-id' }, expiresAt: Date.now() + 60000 });

        (prisma.interactions.updateMany as jest.Mock).mockResolvedValueOnce({ count: 1 });
        (prisma.interactions.findUnique as jest.Mock)
            .mockResolvedValueOnce({ from_user_id: 'partner-1', to_user_id: 'viewer-user-id' })
            .mockResolvedValueOnce({
                from_user_id: 'partner-1',
                users_interactions_from_user_idTousers: {
                    id: 'partner-1',
                    full_name: 'Divya Rao',
                    avatar_url: 'https://cdn.example.com/divya-1.jpg',
                    city: 'Hyderabad',
                    location_name: 'Hyderabad',
                    profiles: {
                        photos: ['https://cdn.example.com/divya-1.jpg', 'https://cdn.example.com/divya-2.jpg'],
                        metadata: { photo_privacy: 'blurred_until_accept', career: { profession: 'Product Designer' } }
                    }
                }
            });
        (prisma.users.findUnique as jest.Mock).mockResolvedValue(null);

        const res = await request(app).post('/interactions/requests/int-99/accept');
        expect(res.status).toBe(200);
        expect(res.body.connected).toBe(true);
        expect(res.body.partner.isBlurred).toBe(false);
        expect(res.body.partner.hasValidPhoto).toBe(true);
        expect(res.body.partner.photoUrl).toBe('https://cdn.example.com/divya-1.jpg');
        expect(res.body.partner.photos).toEqual([
            'https://cdn.example.com/divya-1.jpg',
            'https://cdn.example.com/divya-2.jpg'
        ]);

        expect(matchCache.get('viewer-user-id_rec_sall_c')).toBeUndefined();
        expect(matchCache.get('partner-1_rec_sall_c')).toBeUndefined();
        expect(matchCache.get('ai_soulmate_viewer-user-id_2026-11-30')).toBeUndefined();
        expect(matchCache.get('ai_soulmate_partner-1_2026-11-30')).toBeUndefined();

        invalidateUserMatchCache('viewer-user-id');
    });
});

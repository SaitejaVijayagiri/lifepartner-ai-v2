
import request from 'supertest';
import express from 'express';

// Mock Prisma
jest.mock('../src/prisma', () => ({
    prisma: {
        users: {
            findMany: jest.fn(),
            findUnique: jest.fn(),
            count: jest.fn(),
        },
        matches: {
            findMany: jest.fn().mockResolvedValue([]),
        },
        interactions: {
            findMany: jest.fn().mockResolvedValue([]),
            findFirst: jest.fn().mockResolvedValue(null),
        },
        blocks: {
            findMany: jest.fn().mockResolvedValue([]),
        },
        $queryRaw: jest.fn(),
        $queryRawUnsafe: jest.fn(),
    }
}));

// Mock Auth Middleware
jest.mock('../src/middleware/auth', () => ({
    authenticateToken: (req: any, res: any, next: any) => {
        req.user = { userId: 'my-user-id' };
        next();
    },
    authenticateOptional: (req: any, res: any, next: any) => {
        req.user = { userId: 'my-user-id' };
        next();
    }
}));

// Mock Socket
jest.mock('../src/socket', () => ({
    isUserOnline: jest.fn(() => true),
    getOnlineUserIds: jest.fn(() => []),
    getOnlineUserIdsAsync: jest.fn(async () => [])
}));

// Mock AI Service (Constructed in route)
jest.mock('../src/services/ai', () => {
    return {
        AIService: jest.fn().mockImplementation(() => ({
            parseSearchQuery: jest.fn().mockResolvedValue({}),
            generateEmbedding: jest.fn().mockResolvedValue([]),
            analyzeSentiment: jest.fn().mockResolvedValue('NEUTRAL')
        })),
    };
});


import matchesRoutes, { matchCache, resolveViewerGender } from '../src/routes/matches';
import { prisma } from '../src/prisma';

const app = express();
app.use(express.json());
app.use('/matches', matchesRoutes);

describe('Matches Routes', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        if (matchCache) {
            matchCache.deletePrefix('');
        }
    });

    describe('GET /matches/public-preview', () => {
        it('should return matches', async () => {
            // Mock findMany result
            (prisma.users.findMany as jest.Mock).mockResolvedValue([
                {
                    id: 'u1',
                    full_name: 'User One',
                    age: 25,
                    location_name: 'City',
                    avatar_url: 'http://pic.com',
                    profiles: {
                        metadata: { career: { profession: 'Engineer' } }
                    }
                }
            ]);

            // To simulate SQL query result if not yet migrated? 
            // The current code uses pool.query. I need to mock pool OR migrate immediately.
            // I'll assume I migrate immediately.

            const res = await request(app).get('/matches/public-preview?category=profession&value=Engineer');
            expect(res.status).toBe(200);
            expect(res.body.matches).toHaveLength(1);
            expect(res.body.matches[0].role).toBe('Engineer');

            // Note: If I run this BEFORE migration, it will fail because valid pool mock is missing or logic differs.
            // I should migrate first.

        });
    });

    describe('GET /matches/recommendations', () => {
        it('should return recommendations with scores including age similarity, mother tongue, and education boosts', async () => {
            // Mock findUnique for "Me"
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                id: 'my-user-id',
                gender: 'Female',
                age: 30,
                profiles: {
                    metadata: { 
                        religion: { religion: 'Hindu' },
                        motherTongue: 'Telugu',
                        career: { educationLevel: 'Masters' }
                    }
                }
            });

            // Mock $queryRaw candidates IDs
            (prisma.$queryRaw as jest.Mock).mockResolvedValue([{ id: 'c1' }]);

            // Mock findMany for "Candidates" (Male, age 31, similar age boost +10, mother tongue match +10, education match +10)
            (prisma.users.findMany as jest.Mock).mockResolvedValue([
                {
                    id: 'c1',
                    full_name: 'Candidate One',
                    age: 31,
                    gender: 'Male',
                    avatar_url: 'http://pic.com',
                    profiles: {
                        metadata: { 
                            religion: { religion: 'Hindu' }, 
                            career: { profession: 'Doctor', educationLevel: 'Masters' },
                            motherTongue: 'Telugu'
                        }
                    },
                    matches_matches_user_b_idTousers: [],
                    _count: { matches_matches_user_b_idTousers: 5 },
                    interactions_interactions_to_user_idTousers: [],
                    interactions_interactions_from_user_idTousers: []
                }
            ]);

            const res = await request(app).get('/matches/recommendations');

            expect(res.status).toBe(200);
            expect(res.body.matches).toHaveLength(1);
            expect(res.body.matches[0].name).toBe('Candidate One');
            // Base 50 + Religion 10 + Age similarity 10 + Mother Tongue 10 + Education 10 = 90
            expect(res.body.matches[0].score).toBe(94);
            expect(res.body.matches[0].match_reasons).toEqual(
                expect.arrayContaining(['Same Mother Tongue', 'Education Match', '⚡ Active Online Now'])
            );
        });

        it('should apply penalty for male candidates over 40 and large age gap', async () => {
            // Mock findUnique for "Me"
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                id: 'my-user-id',
                gender: 'Female',
                age: 30,
                profiles: {
                    metadata: {}
                }
            });

            // Mock $queryRaw candidates IDs
            (prisma.$queryRaw as jest.Mock).mockResolvedValue([{ id: 'c2' }]);

            // Mock findMany for "Candidates" (Male, age 45, penalty -15, age gap penalty -20)
            (prisma.users.findMany as jest.Mock).mockResolvedValue([
                {
                    id: 'c2',
                    full_name: 'Candidate Two',
                    age: 45,
                    gender: 'Male',
                    avatar_url: 'http://pic.com',
                    profiles: {
                        metadata: {}
                    },
                    matches_matches_user_b_idTousers: [],
                    _count: { matches_matches_user_b_idTousers: 0 },
                    interactions_interactions_to_user_idTousers: [],
                    interactions_interactions_from_user_idTousers: []
                }
            ]);

            const res = await request(app).get('/matches/recommendations');

            expect(res.status).toBe(200);
            expect(res.body.matches).toHaveLength(1);
            expect(res.body.matches[0].name).toBe('Candidate Two');
            // Base 50 - over40 male penalty 15 - ageGap(15 yrs >= 12) penalty 20 = 15
            expect(res.body.matches[0].score).toBe(64);
        });
    });

    describe('POST /matches/search', () => {
        it('should return search results', async () => {
            // Mock "Me"
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                id: 'my-user-id',
                gender: 'Male',
                profiles: { metadata: {} }
            });

            // Mock $queryRawUnsafe search results
            (prisma.users.findMany as jest.Mock).mockResolvedValueOnce([]);
            (prisma.$queryRaw as jest.Mock).mockResolvedValueOnce([
                {
                    id: 's1',
                    full_name: 'Search Result',
                    age: 28,
                    gender: 'Female',
                    city: 'Bangalore',
                    state: 'Karnataka',
                    location_name: 'Bangalore, India',
                    avatar_url: 'http://pic.com',
                    is_premium: false,
                    raw_prompt: 'Engineer',
                    metadata: { career: { profession: 'Engineer' } },
                    ai_similarity: 0.8
                }
            ]);

            (prisma.$queryRaw as jest.Mock).mockResolvedValueOnce([]);
            const res = await request(app).post('/matches/search').send({ query: 'engineer' });

            expect(res.status).toBe(200);
            expect(res.body.matches).toHaveLength(1);
        });
    });

    describe('AI Matchmaker & Smart Filter Search', () => {
        it('enforces verifiedOnly, diet, education, and income when structured Smart Filters are applied', async () => {
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                id: 'my-user-id',
                gender: 'Male',
                age: 27,
                profiles: { metadata: {} }
            });
            (prisma.blocks.findMany as jest.Mock).mockResolvedValue([]);

            (prisma.$queryRaw as jest.Mock).mockResolvedValueOnce([
                {
                    id: 'match-strict',
                    full_name: 'Dr. Kavya',
                    age: 26,
                    gender: 'Female',
                    city: 'Hyderabad',
                    state: 'Telangana',
                    location_name: 'Hyderabad, India',
                    avatar_url: 'https://cdn.example.com/kavya.jpg',
                    is_premium: true,
                    raw_prompt: 'Vegetarian doctor',
                    metadata: {
                        id_verified: true,
                        lifestyle: { diet: 'Vegetarian' },
                        career: { profession: 'Doctor', educationLevel: 'MBA', income: '15-20 LPA' }
                    },
                    photos: ['https://cdn.example.com/kavya.jpg'],
                    ai_similarity: 0.9
                },
                {
                    id: 'match-unverified',
                    full_name: 'Unverified User',
                    age: 26,
                    gender: 'Female',
                    city: 'Hyderabad',
                    avatar_url: 'https://cdn.example.com/u2.jpg',
                    is_premium: false,
                    raw_prompt: 'Vegetarian',
                    metadata: {
                        id_verified: false,
                        lifestyle: { diet: 'Vegetarian' },
                        career: { educationLevel: 'Masters', income: '18 LPA' }
                    },
                    photos: ['https://cdn.example.com/u2.jpg'],
                    ai_similarity: 0.95
                },
                {
                    id: 'match-nonveg',
                    full_name: 'NonVeg User',
                    age: 26,
                    gender: 'Female',
                    city: 'Hyderabad',
                    avatar_url: 'https://cdn.example.com/u3.jpg',
                    is_premium: false,
                    raw_prompt: 'Non-Veg',
                    metadata: {
                        id_verified: true,
                        lifestyle: { diet: 'Non-Vegetarian' },
                        career: { educationLevel: 'Masters', income: '18 LPA' }
                    },
                    photos: ['https://cdn.example.com/u3.jpg'],
                    ai_similarity: 0.96
                }
            ]);

            const res = await request(app).post('/matches/search').send({
                query: '',
                filters: {
                    verifiedOnly: true,
                    diet: 'Vegetarian',
                    education: ["Master's", 'Professional Degree'],
                    minIncome: 12,
                    ageRange: [24, 30]
                }
            });

            expect(res.status).toBe(200);
            expect(res.body.is_broad_fallback).toBe(false);
            expect(res.body.strict_count).toBe(1);
            expect(res.body.matches.map((m: any) => m.id)).toEqual(['match-strict']);
        });

        it('ranks strict AI search matches ahead of multi-photo broad fallback suggestions', async () => {
            const { AIService } = require('../src/services/ai');
            (AIService as jest.Mock).mockImplementationOnce(() => ({
                parseSearchQuery: jest.fn().mockResolvedValue({ profession: 'Doctor', location: 'Hyderabad' }),
                generateEmbedding: jest.fn().mockResolvedValue([]),
                analyzeSentiment: jest.fn().mockResolvedValue('NEUTRAL')
            }));
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                id: 'my-user-id',
                gender: 'Male',
                age: 28,
                profiles: { metadata: {} }
            });
            (prisma.blocks.findMany as jest.Mock).mockResolvedValue([]);

            (prisma.$queryRaw as jest.Mock)
                .mockResolvedValueOnce([
                    {
                        id: 'strict-doc-1photo',
                        full_name: 'Dr. Meera',
                        age: 27,
                        gender: 'Female',
                        city: 'Hyderabad',
                        avatar_url: 'https://cdn.example.com/meera.jpg',
                        is_premium: false,
                        raw_prompt: 'Physician',
                        metadata: { career: { profession: 'Physician' } },
                        photos: ['https://cdn.example.com/meera.jpg'],
                        ai_similarity: 0.88
                    }
                ])
                .mockResolvedValueOnce([
                    {
                        id: 'broad-fallback-3photos',
                        full_name: 'Broad MultiPhoto',
                        age: 27,
                        gender: 'Female',
                        city: 'Delhi',
                        avatar_url: 'https://cdn.example.com/b1.jpg',
                        is_premium: false,
                        raw_prompt: 'Designer',
                        metadata: { career: { profession: 'Designer' } },
                        photos: [
                            'https://cdn.example.com/b1.jpg',
                            'https://cdn.example.com/b2.jpg',
                            'https://cdn.example.com/b3.jpg'
                        ],
                        ai_similarity: 0.99
                    }
                ]);

            const res = await request(app).post('/matches/search').send({ query: 'doctor in hyderabad' });

            expect(res.status).toBe(200);
            expect(res.body.strict_count).toBe(1);
            expect(res.body.is_broad_fallback).toBe(true);
            expect(res.body.matches.map((m: any) => m.id)).toEqual([
                'strict-doc-1photo',
                'broad-fallback-3photos'
            ]);
            expect(res.body.matches[0].isStrictMatch).toBe(true);
            expect(res.body.matches[1].isBroadFallback).toBe(true);
        });
    });

    describe('GET /matches/online-now', () => {
        it('returns live onlineMembers and activeTodayMembers including newly joined and session-active users', async () => {
            const { getOnlineUserIdsAsync } = require('../src/socket');
            (getOnlineUserIdsAsync as jest.Mock).mockResolvedValueOnce(['live-female-1', 'blocked-user-1', 'same-gender-male']);

            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                id: 'my-user-id',
                gender: 'Male',
                profiles: { metadata: {} }
            });
            (prisma.blocks.findMany as jest.Mock).mockResolvedValue([
                { blocker_id: 'my-user-id', blocked_id: 'blocked-user-1' }
            ]);

            const now = Date.now();
            const joined1hAgo = new Date(now - 60 * 60 * 1000);
            const active2hAgo = new Date(now - 2 * 60 * 60 * 1000).toISOString();
            const stale3dAgo = new Date(now - 3 * 24 * 60 * 60 * 1000);

            (prisma.$queryRaw as jest.Mock).mockResolvedValueOnce([]);
            (prisma.$queryRawUnsafe as jest.Mock).mockResolvedValueOnce([]);

            (prisma.users.findMany as jest.Mock)
                .mockResolvedValueOnce([
                    {
                        id: 'live-female-1',
                        full_name: 'Swetha Reddy',
                        age: 25,
                        gender: ' Woman ',
                        avatar_url: 'https://cdn.example.com/swetha.jpg',
                        city: 'Hyderabad',
                        state: 'Telangana',
                        location_name: 'Hyderabad, India',
                        created_at: stale3dAgo,
                        profiles: { photos: ['https://cdn.example.com/swetha.jpg'], metadata: {}, updated_at: stale3dAgo }
                    },
                    {
                        id: 'same-gender-male',
                        full_name: 'Kiran Male',
                        age: 27,
                        gender: 'Male',
                        avatar_url: 'https://cdn.example.com/kiran.jpg',
                        created_at: joined1hAgo,
                        profiles: { photos: [], metadata: {}, updated_at: joined1hAgo }
                    }
                ])
                .mockResolvedValueOnce([
                    {
                        id: 'new-female-photo',
                        full_name: 'Ananya Joined',
                        age: 24,
                        gender: 'Female',
                        avatar_url: 'https://cdn.example.com/ananya.jpg',
                        city: 'Bengaluru',
                        state: 'Karnataka',
                        created_at: joined1hAgo,
                        profiles: { photos: ['https://cdn.example.com/ananya.jpg'], metadata: {}, updated_at: joined1hAgo }
                    },
                    {
                        id: 'new-female-nophoto',
                        full_name: 'Divya New',
                        age: 23,
                        gender: null,
                        avatar_url: null,
                        city: 'Chennai',
                        state: 'Tamil Nadu',
                        created_at: joined1hAgo,
                        profiles: { photos: [], metadata: { gender: 'Female' }, updated_at: joined1hAgo }
                    },
                    {
                        id: 'active-female-session',
                        full_name: 'Meera Active',
                        age: 26,
                        gender: 'Female',
                        avatar_url: 'https://cdn.example.com/meera.jpg',
                        city: 'Pune',
                        state: 'Maharashtra',
                        created_at: stale3dAgo,
                        profiles: { photos: ['https://cdn.example.com/meera.jpg'], metadata: { last_active_at: active2hAgo }, updated_at: stale3dAgo }
                    },
                    {
                        id: 'inactive-female-old',
                        full_name: 'Old Inactive',
                        age: 28,
                        gender: 'Female',
                        avatar_url: 'https://cdn.example.com/old.jpg',
                        created_at: stale3dAgo,
                        profiles: { photos: ['https://cdn.example.com/old.jpg'], metadata: { last_seen_at: stale3dAgo.toISOString() }, updated_at: stale3dAgo }
                    }
                ]);

            const res = await request(app).get('/matches/online-now');

            expect(res.status).toBe(200);
            expect(res.body.onlineMembers).toHaveLength(1);
            expect(res.body.onlineMembers[0].id).toBe('live-female-1');
            expect(res.body.onlineMembers[0].isOnline).toBe(true);

            const activeIds = res.body.activeTodayMembers.map((m: any) => m.id);
            expect(activeIds).toContain('new-female-photo');
            expect(activeIds).toContain('new-female-nophoto');
            expect(activeIds).toContain('active-female-session');
            expect(activeIds).not.toContain('inactive-female-old');
            expect(activeIds).not.toContain('live-female-1');

            const divya = res.body.activeTodayMembers.find((m: any) => m.id === 'new-female-nophoto');
            expect(divya.isNewToday).toBe(true);
            expect(divya.hasValidPhoto).toBe(false);

            const ananya = res.body.activeTodayMembers.find((m: any) => m.id === 'new-female-photo');
            expect(ananya.isNewToday).toBe(true);
            expect(ananya.hasValidPhoto).toBe(true);
            expect(res.body.activeTodayMembers[0].hasValidPhoto).toBe(true);
        });

        it('uses SQL activity hints when $queryRaw returns recent signups, messages, and growth events', async () => {
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                id: 'my-user-id',
                gender: 'Female',
                profiles: { metadata: {} }
            });
            (prisma.blocks.findMany as jest.Mock).mockResolvedValue([]);

            const now = Date.now();
            const active10mAgo = new Date(now - 10 * 60 * 1000);
            const stale5dAgo = new Date(now - 5 * 24 * 60 * 60 * 1000);

            (prisma.$queryRaw as jest.Mock).mockResolvedValueOnce([
                { user_id: 'hinted-male-1', latest_activity_at: active10mAgo }
            ]);
            (prisma.$queryRawUnsafe as jest.Mock).mockResolvedValueOnce([
                { user_id: 'hinted-male-2', latest_activity_at: new Date(now - 5 * 60 * 1000) }
            ]);

            (prisma.users.findMany as jest.Mock).mockResolvedValueOnce([
                {
                    id: 'hinted-male-1',
                    full_name: 'Arjun Active',
                    age: 29,
                    gender: 'Male',
                    avatar_url: 'https://cdn.example.com/arjun.jpg',
                    created_at: stale5dAgo,
                    profiles: { photos: ['https://cdn.example.com/arjun.jpg'], metadata: {}, updated_at: stale5dAgo }
                },
                {
                    id: 'hinted-male-2',
                    full_name: 'Rohan AppUser',
                    age: 27,
                    gender: 'Male',
                    avatar_url: 'https://cdn.example.com/rohan.jpg',
                    created_at: stale5dAgo,
                    profiles: { photos: ['https://cdn.example.com/rohan.jpg'], metadata: {}, updated_at: stale5dAgo }
                }
            ]);

            const res = await request(app).get('/matches/online-now');

            expect(res.status).toBe(200);
            expect(res.body.onlineMembers).toEqual([]);
            expect(res.body.activeTodayMembers.map((m: any) => m.id)).toEqual(['hinted-male-2', 'hinted-male-1']);
        });

        it('excludes dormant profiles whose only recent timestamp is profiles.updated_at from admin updates', async () => {
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                id: 'my-user-id',
                gender: 'Female',
                profiles: { metadata: {} }
            });
            (prisma.blocks.findMany as jest.Mock).mockResolvedValue([]);
            (prisma.$queryRaw as jest.Mock).mockResolvedValueOnce([]);
            (prisma.$queryRawUnsafe as jest.Mock).mockResolvedValueOnce([]);

            const now = Date.now();
            const recent15mAgo = new Date(now - 15 * 60 * 1000).toISOString();
            const stale30dAgo = new Date(now - 30 * 24 * 60 * 60 * 1000);

            (prisma.users.findMany as jest.Mock).mockResolvedValueOnce([
                {
                    id: 'dormant-admin-touched',
                    full_name: 'Dormant Male',
                    age: 32,
                    gender: 'Male',
                    avatar_url: 'https://cdn.example.com/dormant.jpg',
                    created_at: stale30dAgo,
                    profiles: {
                        photos: ['https://cdn.example.com/dormant.jpg'],
                        metadata: { last_seen_at: stale30dAgo.toISOString() },
                        updated_at: new Date(now - 5 * 60 * 1000)
                    }
                },
                {
                    id: 'truly-active-male',
                    full_name: 'Real Active Male',
                    age: 28,
                    gender: 'Male',
                    avatar_url: 'https://cdn.example.com/real.jpg',
                    created_at: stale30dAgo,
                    profiles: {
                        photos: ['https://cdn.example.com/real.jpg'],
                        metadata: { last_active_at: recent15mAgo },
                        updated_at: stale30dAgo
                    }
                }
            ]);

            const res = await request(app).get('/matches/online-now');

            expect(res.status).toBe(200);
            expect(res.body.activeTodayMembers.map((m: any) => m.id)).toEqual(['truly-active-male']);
        });
    });

    describe('GET /matches/recommendations active priority for female viewers', () => {
        it('ranks recently active verified male profiles ahead of inactive profiles with identical base compatibility', async () => {
            const { isUserOnline } = require('../src/socket');
            (isUserOnline as jest.Mock).mockReturnValue(false);

            try {
                const now = Date.now();
                const active6hAgo = new Date(now - 6 * 3600 * 1000).toISOString();
                const stale20dAgo = new Date(now - 20 * 24 * 3600 * 1000).toISOString();

                (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                    id: 'my-user-id',
                    gender: 'Female',
                    age: 27,
                    profiles: { metadata: {} }
                });
                (prisma.$queryRaw as jest.Mock).mockResolvedValue([{ id: 'male-stale' }, { id: 'male-active' }]);
                (prisma.users.findMany as jest.Mock).mockResolvedValue([
                    {
                        id: 'male-stale',
                        full_name: 'Stale Unverified',
                        age: 28,
                        gender: 'Male',
                        avatar_url: 'https://cdn.example.com/stale.jpg',
                        created_at: new Date(stale20dAgo),
                        profiles: { photos: ['https://cdn.example.com/stale.jpg'], metadata: { last_seen_at: stale20dAgo } },
                        matches_matches_user_b_idTousers: [],
                        _count: { matches_matches_user_b_idTousers: 0 },
                        interactions_interactions_to_user_idTousers: [],
                        interactions_interactions_from_user_idTousers: []
                    },
                    {
                        id: 'male-active',
                        full_name: 'Active Verified',
                        age: 28,
                        gender: 'Male',
                        avatar_url: 'https://cdn.example.com/active.jpg',
                        created_at: new Date(stale20dAgo),
                        profiles: { photos: ['https://cdn.example.com/active.jpg'], metadata: { id_verified: true, last_seen_at: active6hAgo } },
                        matches_matches_user_b_idTousers: [],
                        _count: { matches_matches_user_b_idTousers: 0 },
                        interactions_interactions_to_user_idTousers: [],
                        interactions_interactions_from_user_idTousers: []
                    }
                ]);

                const res = await request(app).get('/matches/recommendations');
                expect(res.status).toBe(200);
                expect(res.body.matches.map((m: any) => m.id)).toEqual(['male-active', 'male-stale']);
                expect(res.body.matches[0].match_reasons).toContain('🟢 Active Recently');
            } finally {
                (isUserOnline as jest.Mock).mockReturnValue(true);
            }
        });
    });

    describe('GET /matches/ai-perfect-match', () => {
        it('should return a daily rotated top soulmate with rotation date and AI dimensions', async () => {
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                id: 'my-user-id',
                gender: 'Female',
                age: 26,
                profiles: {
                    metadata: {
                        career: { profession: 'Doctor', educationLevel: 'Masters' },
                        lifestyle: { diet: 'Vegetarian', smoking: 'No' },
                        religion: { religion: 'Hindu' }
                    }
                }
            });

            (prisma.users.findMany as jest.Mock).mockResolvedValue([
                {
                    id: 'soulmate-1',
                    full_name: 'Dr. Siddharth',
                    age: 28,
                    gender: 'Male',
                    city: 'Bengaluru',
                    avatar_url: 'https://images.unsplash.com/photo-1.jpg',
                    profiles: {
                        metadata: {
                            career: { profession: 'Cardiologist', educationLevel: 'Doctorate' },
                            lifestyle: { diet: 'Vegetarian', smoking: 'No' },
                            religion: { religion: 'Hindu' }
                        }
                    },
                    _count: { matches_matches_user_b_idTousers: 12 }
                }
            ]);

            const res = await request(app).get('/matches/ai-perfect-match');

            expect(res.status).toBe(200);
            expect(res.body.perfectMatch).toBeDefined();
            expect(res.body.perfectMatch.id).toBe('soulmate-1');
            expect(res.body.perfectMatch.name).toBe('Dr. Siddharth');
            expect(res.body.perfectMatch.rotationDate).toBeDefined();
            expect(res.body.perfectMatch.aiScore).toBeGreaterThanOrEqual(70);
            expect(res.body.perfectMatch.dimensions).toBeDefined();
        });
    });

    describe('resolveViewerGender', () => {
        it('does not confuse "female"/"women" with "male"/"men" when inferring from looking_for', () => {
            expect(resolveViewerGender({}, { looking_for: 'female' })).toBe('male');
            expect(resolveViewerGender({}, { looking_for: 'women' })).toBe('male');
            expect(resolveViewerGender({}, { looking_for: 'Woman' })).toBe('male');
            expect(resolveViewerGender({}, { looking_for: 'male' })).toBe('female');
            expect(resolveViewerGender({}, { looking_for: 'men' })).toBe('female');
            expect(resolveViewerGender({}, { looking_for: 'Man' })).toBe('female');
            expect(resolveViewerGender({ gender: 'Male' }, { looking_for: 'men' })).toBe('male');
            expect(resolveViewerGender({ gender: 'Female' }, { looking_for: 'women' })).toBe('female');
        });
    });
});



// Mock Prisma
jest.mock('../src/prisma', () => ({
    prisma: {
        users: {
            findUnique: jest.fn(),
            findFirst: jest.fn(),
            findMany: jest.fn(),
            update: jest.fn(),
        },
        profiles: {
            findUnique: jest.fn(),
            upsert: jest.fn(),
            update: jest.fn(),
        },
        verification_requests: {
            findFirst: jest.fn().mockResolvedValue(null),
            findMany: jest.fn().mockResolvedValue([]),
        },
        $transaction: jest.fn((callback) => callback(require('../src/prisma').prisma)),
    }
}));

import request from 'supertest';
import express from 'express';

// Mocks are handled in setup.ts but we need to define specific return values here.
// Re-import mocks to types
import { prisma } from '../src/prisma';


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
    requireAdmin: (req: any, res: any, next: any) => next() // Allow admin check to pass
}));

// Mock Image Optimizer to avoid real processing
jest.mock('../src/services/imageOptimizer', () => ({
    ImageOptimizer: {
        isBase64: jest.fn(() => false), // Default no processing
        optimize: jest.fn()
    }
}));

// Mock AI Service
jest.mock('../src/services/ai', () => ({
    AIService: jest.fn().mockImplementation(() => ({
        parseUserPrompt: jest.fn().mockResolvedValue({ traits: {}, values: [] })
    }))
}));

// Dynamic import for app to avoid top-level side effects (though mocked in setup, safe to be cautious)
let app: any;

describe('Profile Routes', () => {
    beforeAll(() => {
        // We need to require server to register routes
        // Ensure manual mock of pool in setup.ts is active
        const mod = require('../src/server');
        app = mod.app;
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('GET /profile/me', () => {
        it('should return my profile', async () => {
            // Mock findUnique
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                id: 'my-user-id',
                full_name: 'Test User',
                email: 'test@example.com',
                age: 30,
                gender: 'Male',
                location_name: 'Test City',
                avatar_url: 'http://img.com/a.jpg',
                is_premium: true,
                profiles: {
                    metadata: {
                        career: { profession: 'Engineer' },
                        religion: { religion: 'Hindu' }
                    },
                    raw_prompt: 'I am a test user'
                }
            });

            const res = await request(app).get('/profile/me');
            expect(res.status).toBe(200);
            expect(res.body.name).toBe('Test User');
            expect(res.body.career.profession).toBe('Engineer');
        });

        it('should return 404 if user not found', async () => {
            (prisma.users.findUnique as jest.Mock).mockResolvedValue(null);
            const res = await request(app).get('/profile/me');
            expect(res.status).toBe(404);
        });
    });

    describe('PUT /profile/me', () => {
        it('should update profile', async () => {
            // Mock transaction and updates
            // In Prisma mock setup, $transaction calls callback immediately
            (prisma.users.update as jest.Mock).mockResolvedValue({ id: 'my-user-id' });
            (prisma.profiles.upsert as jest.Mock).mockResolvedValue({ id: 'p-id' });
            // Note: Current migration plan suggests using upsert or update.
            // Old code had "INSERT ... ON CONFLICT". Prisma `upsert` is perfect.

            const res = await request(app).put('/profile/me').send({
                name: 'New Name',
                aboutMe: 'Updated Bio'
            });

            expect(res.status).toBe(200);
            expect(prisma.users.update).toHaveBeenCalled();
        });
    });

    describe('GET /profile/public/featured', () => {
        it('returns both girls and boys prioritizing real multi-photo public profiles', async () => {
            const multiPhotoGirls = [
                {
                    id: 'girl-multi-1',
                    full_name: 'Ananya Sharma',
                    age: 25,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/g1_a.jpg',
                    location_name: 'Hyderabad',
                    profiles: {
                        photos: ['https://cdn.example.com/g1_a.jpg', 'https://cdn.example.com/g1_b.jpg', 'https://cdn.example.com/g1_c.jpg'],
                        metadata: { photo_privacy: 'public', career: { profession: 'Product Designer' } }
                    }
                },
                {
                    id: 'girl-blurred',
                    full_name: 'Private User',
                    age: 26,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/g_blur.jpg',
                    location_name: 'Delhi',
                    profiles: {
                        photos: ['https://cdn.example.com/g_blur.jpg', 'https://cdn.example.com/g_blur2.jpg'],
                        metadata: { photo_privacy: 'blurred_until_accept' }
                    }
                },
                {
                    id: 'girl-dicebear-only',
                    full_name: 'No Photo User',
                    age: 24,
                    gender: 'Female',
                    avatar_url: 'https://api.dicebear.com/7.x/initials/svg?seed=NP',
                    location_name: 'Pune',
                    profiles: {
                        photos: ['https://api.dicebear.com/7.x/initials/svg?seed=NP', '/uploads/ephemeral-dead.jpg'],
                        metadata: { photo_privacy: 'public' }
                    }
                },
                {
                    id: 'girl-google-oauth-only',
                    full_name: 'Google Icon Only',
                    age: 25,
                    gender: 'Female',
                    avatar_url: 'https://lh3.googleusercontent.com/a/ACg8oc-default=s96-c',
                    location_name: 'Mumbai',
                    profiles: {
                        photos: ['https://lh3.googleusercontent.com/a/ACg8oc-default=s96-c'],
                        metadata: { photo_privacy: 'public' }
                    }
                }
            ];

            const multiPhotoBoys = [
                {
                    id: 'boy-multi-1',
                    full_name: 'Rohan Reddy',
                    age: 28,
                    gender: 'Male',
                    avatar_url: 'https://cdn.example.com/b1_a.jpg',
                    location_name: 'Bengaluru',
                    profiles: {
                        photos: ['https://cdn.example.com/b1_a.jpg', 'https://cdn.example.com/b1_b.jpg'],
                        metadata: { photo_privacy: 'public', career: { profession: 'Software Architect' } }
                    }
                }
            ];

            (prisma.users.findMany as jest.Mock)
                .mockResolvedValueOnce(multiPhotoGirls)
                .mockResolvedValueOnce(multiPhotoBoys);

            const res = await request(app).get('/profile/public/featured');

            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            const allReturned = [...(res.body.topRow || []), ...(res.body.bottomRow || [])];
            const returnedIds = allReturned.map((p: any) => p.id);
            expect(returnedIds).toContain('girl-multi-1');
            expect(returnedIds).toContain('boy-multi-1');
            expect(returnedIds).not.toContain('girl-blurred');
            expect(returnedIds).not.toContain('girl-dicebear-only');
            expect(returnedIds).not.toContain('girl-google-oauth-only');
            const girlCard = allReturned.find((p: any) => p.id === 'girl-multi-1');
            const boyCard = allReturned.find((p: any) => p.id === 'boy-multi-1');
            expect(girlCard.photos.length).toBe(3);
            expect(boyCard.photos.length).toBe(2);
        });

        it('excludes "Xr, 25", short placeholder names, and members >= 35 while prioritizing newly joined <35 multi-photo users for the daily marquee', async () => {
            const recentDate = new Date();
            const olderDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

            const femalePool = [
                {
                    id: 'bad-xr-user',
                    full_name: 'Xr',
                    age: 25,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/xr1.jpg',
                    location_name: 'Mumbai',
                    created_at: recentDate,
                    profiles: {
                        photos: ['https://cdn.example.com/xr1.jpg', 'https://cdn.example.com/xr2.jpg'],
                        metadata: { photo_privacy: 'public' }
                    }
                },
                {
                    id: 'older-female-user',
                    full_name: 'Meera Menon',
                    age: 38,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/m1.jpg',
                    location_name: 'Kochi',
                    created_at: recentDate,
                    profiles: {
                        photos: ['https://cdn.example.com/m1.jpg', 'https://cdn.example.com/m2.jpg'],
                        metadata: { photo_privacy: 'public' }
                    }
                },
                {
                    id: 'new-girl-multi',
                    full_name: 'Saanvi Kapoor',
                    age: 26,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/s1.jpg',
                    location_name: 'Hyderabad',
                    created_at: recentDate,
                    profiles: {
                        photos: ['https://cdn.example.com/s1.jpg', 'https://cdn.example.com/s2.jpg'],
                        metadata: { photo_privacy: 'public', career: { profession: 'Product Manager' } }
                    }
                },
                {
                    id: 'older-joiner-girl-multi',
                    full_name: 'Neha Verma',
                    age: 29,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/n1.jpg',
                    location_name: 'Bengaluru',
                    created_at: olderDate,
                    profiles: {
                        photos: ['https://cdn.example.com/n1.jpg', 'https://cdn.example.com/n2.jpg', 'https://cdn.example.com/n3.jpg'],
                        metadata: { photo_privacy: 'public', career: { profession: 'Architect' } }
                    }
                }
            ];

            const malePool = [
                {
                    id: 'new-boy-multi',
                    full_name: 'Aditya Nair',
                    age: 29,
                    gender: 'Male',
                    avatar_url: 'https://cdn.example.com/a1.jpg',
                    location_name: 'Chennai',
                    created_at: recentDate,
                    profiles: {
                        photos: ['https://cdn.example.com/a1.jpg', 'https://cdn.example.com/a2.jpg'],
                        metadata: { photo_privacy: 'public', career: { profession: 'Doctor' } }
                    }
                },
                {
                    id: 'short-boy-bad',
                    full_name: 'Ab',
                    age: 27,
                    gender: 'Male',
                    avatar_url: 'https://cdn.example.com/ab1.jpg',
                    location_name: 'Pune',
                    created_at: recentDate,
                    profiles: {
                        photos: ['https://cdn.example.com/ab1.jpg', 'https://cdn.example.com/ab2.jpg'],
                        metadata: { photo_privacy: 'public' }
                    }
                }
            ];

            const { clearFeaturedCache } = require('../src/routes/profile');
            clearFeaturedCache();

            (prisma.users.findMany as jest.Mock)
                .mockResolvedValueOnce(femalePool)
                .mockResolvedValueOnce(malePool);

            const res = await request(app).get('/profile/public/featured');

            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            expect(res.body.updatedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
            const allReturned = [...(res.body.topRow || []), ...(res.body.bottomRow || [])];
            const returnedIds = allReturned.map((p: any) => p.id);

            expect(returnedIds).not.toContain('bad-xr-user');
            expect(returnedIds).not.toContain('older-female-user');
            expect(returnedIds).not.toContain('short-boy-bad');
            expect(returnedIds).toContain('new-girl-multi');
            expect(returnedIds).toContain('older-joiner-girl-multi');
            expect(returnedIds).toContain('new-boy-multi');
            expect(allReturned.every((p: any) => p.age < 35 && p.photos.length >= 2)).toBe(true);

            const saanviCard = allReturned.find((p: any) => p.id === 'new-girl-multi');
            expect(saanviCard.isNew).toBe(true);
            // Newly joined <35 multi-photo user precedes older joiner
            expect(returnedIds.indexOf('new-girl-multi')).toBeLessThan(returnedIds.indexOf('older-joiner-girl-multi'));
        });

        it('balances girls and prioritizes international profiles across topRow and bottomRow', async () => {
            const recentDate = new Date();
            const femalePool = [
                {
                    id: 'intl-girl-usa',
                    full_name: 'Elena Rostova',
                    age: 26,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/elena.jpg',
                    location_name: 'New York, United States',
                    created_at: recentDate,
                    profiles: {
                        photos: ['https://cdn.example.com/elena.jpg'],
                        metadata: { photo_privacy: 'public', location: { city: 'New York', country: 'United States' } }
                    }
                },
                {
                    id: 'intl-girl-uae',
                    full_name: 'Zoya Khan',
                    age: 25,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/zoya1.jpg',
                    location_name: 'Dubai, UAE',
                    created_at: recentDate,
                    profiles: {
                        photos: ['https://cdn.example.com/zoya1.jpg', 'https://cdn.example.com/zoya2.jpg'],
                        metadata: { photo_privacy: 'public' }
                    }
                },
                {
                    id: 'in-girl-1',
                    full_name: 'Riya Patel',
                    age: 24,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/riya1.jpg',
                    location_name: 'Ahmedabad',
                    created_at: recentDate,
                    profiles: {
                        photos: ['https://cdn.example.com/riya1.jpg', 'https://cdn.example.com/riya2.jpg'],
                        metadata: { photo_privacy: 'public', location: { city: 'Ahmedabad', country: 'India' } }
                    }
                }
            ];

            const malePool = Array.from({ length: 12 }, (_, idx) => ({
                id: idx === 0 ? 'intl-boy-uk' : `in-boy-${idx}`,
                full_name: idx === 0 ? 'Aarav Mehta' : `Vikram Singh ${idx}`,
                age: 28,
                gender: 'Male',
                avatar_url: `https://cdn.example.com/boy-${idx}-1.jpg`,
                location_name: idx === 0 ? 'London, United Kingdom' : 'Bengaluru',
                created_at: recentDate,
                profiles: {
                    photos: [`https://cdn.example.com/boy-${idx}-1.jpg`, `https://cdn.example.com/boy-${idx}-2.jpg`],
                    metadata: {
                        photo_privacy: 'public',
                        location: idx === 0 ? { city: 'London', country: 'United Kingdom' } : { city: 'Bengaluru', country: 'India' }
                    }
                }
            }));

            const { clearFeaturedCache } = require('../src/routes/profile');
            clearFeaturedCache();

            (prisma.users.findMany as jest.Mock)
                .mockResolvedValueOnce(femalePool)
                .mockResolvedValueOnce(malePool);

            const res = await request(app).get('/profile/public/featured');
            expect(res.status).toBe(200);

            const allReturned = [...(res.body.topRow || []), ...(res.body.bottomRow || [])];
            const returnedIds = allReturned.map((p: any) => p.id);

            expect(returnedIds).toContain('intl-girl-usa');
            expect(returnedIds).toContain('intl-girl-uae');
            expect(returnedIds).toContain('in-girl-1');
            expect(returnedIds).toContain('intl-boy-uk');

            const uaeGirl = allReturned.find((p: any) => p.id === 'intl-girl-uae');
            expect(uaeGirl.isInternational).toBe(true);
            expect(uaeGirl.location).toContain('United Arab Emirates');
        });

        it('pins and displays Madhukar Pyata (24) prominently in topRow even when queried via fallback or holding 1 photo', async () => {
            const recentDate = new Date();
            const femalePool = [
                {
                    id: 'girl-a',
                    full_name: 'Pooja Reddy',
                    age: 24,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/pooja1.jpg',
                    location_name: 'Hyderabad',
                    created_at: recentDate,
                    profiles: {
                        photos: ['https://cdn.example.com/pooja1.jpg', 'https://cdn.example.com/pooja2.jpg'],
                        metadata: { photo_privacy: 'public' }
                    }
                }
            ];
            const malePool = Array.from({ length: 10 }, (_, idx) => ({
                id: `other-boy-${idx}`,
                full_name: `Kiran Rao ${idx}`,
                age: 27,
                gender: 'Male',
                avatar_url: `https://cdn.example.com/kb-${idx}-1.jpg`,
                location_name: 'Bengaluru',
                created_at: recentDate,
                profiles: {
                    photos: [`https://cdn.example.com/kb-${idx}-1.jpg`, `https://cdn.example.com/kb-${idx}-2.jpg`],
                    metadata: { photo_privacy: 'public' }
                }
            }));

            const { clearFeaturedCache } = require('../src/routes/profile');
            clearFeaturedCache();

            (prisma.users.findMany as jest.Mock)
                .mockResolvedValueOnce(femalePool)
                .mockResolvedValueOnce(malePool);
            (prisma.users.findFirst as jest.Mock).mockResolvedValueOnce({
                id: 'madhukar-pyata-id',
                full_name: 'madhukar pyata',
                age: 24,
                gender: 'Male',
                avatar_url: 'https://cdn.example.com/madhukar-1.jpg',
                location_name: 'Hyderabad, India',
                created_at: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
                profiles: {
                    photos: ['https://cdn.example.com/madhukar-1.jpg'],
                    metadata: { photo_privacy: 'public', career: { profession: 'Software Engineer' } }
                }
            });

            const res = await request(app).get('/profile/public/featured');
            expect(res.status).toBe(200);
            expect(Array.isArray(res.body.topRow)).toBe(true);

            const madhukarCard = res.body.topRow.find((p: any) => p.id === 'madhukar-pyata-id');
            expect(madhukarCard).toBeDefined();
            expect(madhukarCard.name).toBe('Madhukar Pyata');
            expect(madhukarCard.age).toBe(24);
        });

        it('excludes Shree (19), Swetha, Anitha (24), and Sofia (22) from marquee results', async () => {
            const recentDate = new Date();
            const femalePool = [
                {
                    id: 'exclude-shree',
                    full_name: 'Shree',
                    age: 19,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/shree.jpg',
                    location_name: 'Chennai',
                    created_at: recentDate,
                    profiles: { photos: ['https://cdn.example.com/shree1.jpg', 'https://cdn.example.com/shree2.jpg'], metadata: { photo_privacy: 'public' } }
                },
                {
                    id: 'exclude-swetha',
                    full_name: 'Swetha Reddy',
                    age: 23,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/swetha.jpg',
                    location_name: 'Hyderabad',
                    created_at: recentDate,
                    profiles: { photos: ['https://cdn.example.com/swetha1.jpg', 'https://cdn.example.com/swetha2.jpg'], metadata: { photo_privacy: 'public' } }
                },
                {
                    id: 'exclude-anitha',
                    full_name: 'Anitha',
                    age: 24,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/anitha.jpg',
                    location_name: 'Bengaluru',
                    created_at: recentDate,
                    profiles: { photos: ['https://cdn.example.com/anitha1.jpg', 'https://cdn.example.com/anitha2.jpg'], metadata: { photo_privacy: 'public' } }
                },
                {
                    id: 'exclude-sofia',
                    full_name: 'Sofia',
                    age: 22,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/sofia.jpg',
                    location_name: 'Mumbai',
                    created_at: recentDate,
                    profiles: { photos: ['https://cdn.example.com/sofia1.jpg', 'https://cdn.example.com/sofia2.jpg'], metadata: { photo_privacy: 'public' } }
                },
                {
                    id: 'keep-kavya',
                    full_name: 'Kavya Nair',
                    age: 25,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/kavya1.jpg',
                    location_name: 'Kochi',
                    created_at: recentDate,
                    profiles: { photos: ['https://cdn.example.com/kavya1.jpg', 'https://cdn.example.com/kavya2.jpg'], metadata: { photo_privacy: 'public' } }
                }
            ];

            const { clearFeaturedCache } = require('../src/routes/profile');
            clearFeaturedCache();

            (prisma.users.findMany as jest.Mock)
                .mockResolvedValueOnce(femalePool)
                .mockResolvedValueOnce([]);
            (prisma.users.findFirst as jest.Mock).mockResolvedValueOnce(null);

            const res = await request(app).get('/profile/public/featured');
            expect(res.status).toBe(200);
            const allReturned = [...(res.body.topRow || []), ...(res.body.bottomRow || [])];
            const returnedIds = allReturned.map((p: any) => p.id);

            expect(returnedIds).not.toContain('exclude-shree');
            expect(returnedIds).not.toContain('exclude-swetha');
            expect(returnedIds).not.toContain('exclude-anitha');
            expect(returnedIds).not.toContain('exclude-sofia');
            expect(returnedIds).toContain('keep-kavya');
        });

        it('never regresses onboarding_completed back to false on a late isDraft save', async () => {
            // Initial pre-fetch saw onboarding_completed: false (concurrent race),
            // while inside tx the DB row already committed onboarding_completed: true
            (prisma.users.findUnique as jest.Mock)
                .mockResolvedValueOnce({
                    id: 'my-user-id',
                    gender: 'Male',
                    avatar_url: null,
                    full_name: 'Sougata',
                    phone: null,
                    is_premium: false,
                    coins: 0,
                    profiles: {
                        metadata: { onboarding_completed: false },
                        raw_prompt: '',
                        photos: []
                    }
                })
                .mockResolvedValueOnce({
                    id: 'my-user-id',
                    full_name: 'Sougata',
                    age: 43,
                    gender: 'Male',
                    profiles: {
                        metadata: { onboarding_completed: true, profile_completed_tracked: true },
                        raw_prompt: 'Looking for partner',
                        photos: []
                    }
                });

            (prisma.profiles.findUnique as jest.Mock).mockResolvedValueOnce({
                metadata: { onboarding_completed: true, profile_completed_tracked: true }
            });
            (prisma.users.update as jest.Mock).mockResolvedValue({ id: 'my-user-id' });
            (prisma.profiles.upsert as jest.Mock).mockResolvedValue({ user_id: 'my-user-id' });

            const res = await request(app).put('/profile/me').send({
                isDraft: true,
                name: 'Sougata',
                age: 43,
                gender: 'Male'
            });

            expect(res.status).toBe(200);
            expect(res.body.onboarding_completed).toBe(true);
            expect(prisma.profiles.upsert).toHaveBeenCalledWith(expect.objectContaining({
                update: expect.objectContaining({
                    metadata: expect.objectContaining({
                        onboarding_completed: true,
                        profile_completed_tracked: true
                    })
                })
            }));
        });

        it('revokes unearned Queen VIP perks, 100 bonus coins, and blurred photo privacy when switching Female -> Male before onboarding completes', async () => {
            (prisma.users.findUnique as jest.Mock)
                .mockResolvedValueOnce({
                    id: 'my-user-id',
                    gender: 'Female',
                    avatar_url: null,
                    full_name: 'Trilochan',
                    phone: null,
                    is_premium: true,
                    coins: 125,
                    profiles: {
                        metadata: {
                            gender: 'Female',
                            photo_privacy: 'blurred_until_accept',
                            onboarding_completed: false
                        },
                        raw_prompt: '',
                        photos: []
                    }
                })
                .mockResolvedValueOnce({
                    id: 'my-user-id',
                    full_name: 'Trilochan',
                    age: 27,
                    gender: 'Male',
                    is_premium: false,
                    free_direct_messages: 3,
                    coins: 25,
                    profiles: {
                        metadata: {
                            gender: 'Male',
                            photo_privacy: 'public',
                            onboarding_completed: true
                        },
                        raw_prompt: '',
                        photos: []
                    }
                });

            (prisma.profiles.findUnique as jest.Mock).mockResolvedValueOnce({
                metadata: { onboarding_completed: false }
            });
            (prisma.users.update as jest.Mock).mockResolvedValue({ id: 'my-user-id' });
            (prisma.profiles.upsert as jest.Mock).mockResolvedValue({ user_id: 'my-user-id' });

            const res = await request(app).put('/profile/me').send({
                name: 'Trilochan',
                age: 27,
                gender: 'Male',
                photo_privacy: 'blurred_until_accept'
            });

            expect(res.status).toBe(200);
            expect(prisma.users.update).toHaveBeenCalledWith(expect.objectContaining({
                where: { id: 'my-user-id' },
                data: expect.objectContaining({
                    gender: 'Male',
                    is_premium: false,
                    free_direct_messages: 3,
                    coins: 25
                })
            }));
            expect(prisma.profiles.upsert).toHaveBeenCalledWith(expect.objectContaining({
                update: expect.objectContaining({
                    metadata: expect.objectContaining({
                        gender: 'Male',
                        photo_privacy: 'public'
                    })
                })
            }));
        });
    });
});

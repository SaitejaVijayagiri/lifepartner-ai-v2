const mockPrisma: any = {
    users: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
    },
    profiles: {
        findUnique: jest.fn(),
        create: jest.fn(),
        upsert: jest.fn(),
        update: jest.fn(),
    },
    transactions: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
    },
    verification_requests: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
    },
    $executeRaw: jest.fn(),
    $transaction: jest.fn(async (arg: any) => {
        if (typeof arg === 'function') return arg(mockPrisma);
        if (Array.isArray(arg)) return Promise.all(arg);
        return arg;
    }),
};

jest.mock('../src/prisma', () => ({ prisma: mockPrisma }));

jest.mock('../src/middleware/auth', () => ({
    authenticateToken: (req: any, _res: any, next: any) => {
        req.user = { userId: 'test-user-1' };
        next();
    },
    authenticateOptional: (req: any, _res: any, next: any) => {
        req.user = { userId: 'test-user-1' };
        next();
    },
}));

jest.mock('../src/services/imageOptimizer', () => ({
    ImageOptimizer: {
        isBase64: jest.fn(() => false),
        optimize: jest.fn(),
    }
}));

jest.mock('../src/services/ai', () => ({
    AIService: jest.fn().mockImplementation(() => ({
        parseUserPrompt: jest.fn().mockResolvedValue({ traits: {}, values: [] }),
        generateEmbedding: jest.fn().mockResolvedValue([]),
    }))
}));

import request from 'supertest';
import express from 'express';
import authRoutes from '../src/routes/auth';
import profileRoutes from '../src/routes/profile';
import {
    normalizeReferralCodeInput,
    resolveReferrerId,
    hasUploadedRealPhoto,
    processDeferredReferralReward,
} from '../src/utils/referral';

const app = express();
app.use(express.json());
app.use('/auth', authRoutes);
app.use('/profile', profileRoutes);

describe('Referral Flow & Coin Reward Integrity', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockPrisma.verification_requests.findFirst.mockResolvedValue(null);
        mockPrisma.verification_requests.findMany.mockResolvedValue([]);
    });

    describe('referral helper utilities', () => {
        it('normalizes bare codes and LP-prefixed profile IDs', () => {
            expect(normalizeReferralCodeInput('  lp-sait12ab ')).toBe('SAIT12AB');
            expect(normalizeReferralCodeInput('sait12ab')).toBe('SAIT12AB');
            expect(normalizeReferralCodeInput('   ')).toBe('');
            expect(normalizeReferralCodeInput(null)).toBe('');
        });

        it('prevents self-referral when resolving referrer ID', async () => {
            mockPrisma.users.findUnique.mockResolvedValueOnce({ id: 'user-self' });
            const resolved = await resolveReferrerId(mockPrisma, 'LP-SELF1234', 'user-self');
            expect(resolved).toBeNull();
        });

        it('treats Google OAuth default avatar as not a real uploaded photo', () => {
            expect(hasUploadedRealPhoto(['https://lh3.googleusercontent.com/a/default=s96-c'])).toBe(false);
            expect(hasUploadedRealPhoto(['https://api.dicebear.com/7.x/initials/svg?seed=Test'])).toBe(false);
            expect(hasUploadedRealPhoto(['https://cdn.example.com/real-photo.jpg'])).toBe(true);
        });
    });

    describe('POST /auth/register referral attribution & coin grants', () => {
        it('accepts LP-prefixed referral codes and starts Male accounts at 0 coins', async () => {
            mockPrisma.users.findFirst.mockResolvedValue(null);
            mockPrisma.users.findUnique
                .mockResolvedValueOnce({ id: 'referrer-1' }) // referrer lookup
                .mockResolvedValueOnce(null); // self code collision check
            mockPrisma.users.create.mockImplementation(async ({ data }: any) => ({
                id: 'new-male-1',
                full_name: data.full_name,
                gender: data.gender,
                age: data.age,
                is_premium: data.is_premium,
                coins: data.coins,
                referred_by: data.referred_by,
            }));

            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'rahul.test@example.com',
                    password: 'password123',
                    full_name: 'Rahul Sharma',
                    age: 27,
                    gender: 'Male',
                    referralCode: 'lp-adit1234',
                });

            expect(res.status).toBe(200);
            expect(mockPrisma.users.findUnique).toHaveBeenCalledWith({
                where: { referral_code: 'ADIT1234' }
            });
            expect(mockPrisma.users.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    referred_by: 'referrer-1',
                    coins: 0,
                })
            }));
        });
    });

    describe('POST /auth/google referral attribution', () => {
        const origSecret = process.env.GOOGLE_CLIENT_SECRET;
        const origFetch = global.fetch;

        afterEach(() => {
            if (origSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
            else process.env.GOOGLE_CLIENT_SECRET = origSecret;
            global.fetch = origFetch;
        });

        it('attaches referred_by on new Google OAuth signup using LP-prefixed code and keeps Male coins at 0', async () => {
            process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
            global.fetch = jest.fn()
                .mockResolvedValueOnce({ json: async () => ({ access_token: 'g-tok' }) })
                .mockResolvedValueOnce({
                    json: async () => ({
                        id: 'g-uid-1',
                        email: 'karthik.google@example.com',
                        name: 'Karthik Reddy',
                        picture: 'https://lh3.googleusercontent.com/a/avatar=s96-c'
                    })
                }) as any;

            mockPrisma.users.findFirst.mockResolvedValueOnce(null);
            mockPrisma.users.findUnique
                .mockResolvedValueOnce({ id: 'referrer-1' }) // resolveReferrerId
                .mockResolvedValueOnce(null); // self code collision check
            mockPrisma.users.create.mockImplementation(async ({ data }: any) => ({
                id: 'new-google-male',
                full_name: data.full_name,
                gender: data.gender,
                age: data.age,
                coins: data.coins,
                referred_by: data.referred_by,
                avatar_url: data.avatar_url,
            }));
            mockPrisma.profiles.findUnique.mockResolvedValueOnce({
                metadata: { onboarding_completed: false },
                photos: ['https://lh3.googleusercontent.com/a/avatar=s96-c']
            });

            const res = await request(app)
                .post('/auth/google')
                .send({
                    code: 'oauth-code',
                    gender: 'Male',
                    age: 27,
                    referralCode: 'LP-ADIT1234',
                    redirect_uri: 'https://www.lifepartnerai.in/auth/callback/google'
                });

            expect(res.status).toBe(200);
            expect(res.body.isNewUser).toBe(true);
            expect(mockPrisma.users.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    referred_by: 'referrer-1',
                    coins: 0,
                })
            }));
        });

        it('backfills referred_by for an existing un-onboarded Google user without overwriting completed users or self-referring', async () => {
            process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
            global.fetch = jest.fn()
                .mockResolvedValueOnce({ json: async () => ({ access_token: 'g-tok' }) })
                .mockResolvedValueOnce({
                    json: async () => ({
                        id: 'g-uid-existing',
                        email: 'incomplete.google@example.com',
                        name: 'Rohan Das',
                        picture: 'https://lh3.googleusercontent.com/a/avatar=s96-c'
                    })
                }) as any;

            mockPrisma.users.findFirst.mockResolvedValueOnce({
                id: 'existing-incomplete-1',
                full_name: 'Rohan Das',
                gender: 'Male',
                age: 28,
                coins: 0,
                referred_by: null,
                is_banned: false,
                is_deactivated: false,
            });
            mockPrisma.profiles.findUnique
                .mockResolvedValueOnce({ metadata: { onboarding_completed: false }, photos: [] })
                .mockResolvedValueOnce({ metadata: { onboarding_completed: false }, photos: [] });
            mockPrisma.profiles.upsert.mockResolvedValueOnce({});
            mockPrisma.users.findUnique.mockResolvedValueOnce({ id: 'referrer-2' });
            mockPrisma.users.update.mockResolvedValueOnce({
                id: 'existing-incomplete-1',
                full_name: 'Rohan Das',
                gender: 'Male',
                age: 28,
                coins: 0,
                referred_by: 'referrer-2',
            });

            const res = await request(app)
                .post('/auth/google')
                .send({
                    code: 'oauth-code',
                    referralCode: 'SAIT9999',
                    redirect_uri: 'https://www.lifepartnerai.in/auth/callback/google'
                });

            expect(res.status).toBe(200);
            expect(mockPrisma.users.update).toHaveBeenCalledWith(expect.objectContaining({
                where: { id: 'existing-incomplete-1' },
                data: expect.objectContaining({
                    referred_by: 'referrer-2'
                })
            }));
        });
    });

    describe('PUT /profile/me welcome & referral gating', () => {
        it('does NOT mint 25 welcome coins, photo bonus, or referral coins on Step-1 draft saves', async () => {
            mockPrisma.users.findUnique
                .mockResolvedValueOnce({
                    id: 'test-user-1',
                    gender: 'Male',
                    avatar_url: null,
                    full_name: 'Arjun Verma',
                    phone: null,
                    is_premium: false,
                    coins: 0,
                    profiles: { metadata: { onboarding_completed: false }, raw_prompt: '', photos: [] }
                })
                .mockResolvedValueOnce({
                    id: 'test-user-1',
                    full_name: 'Arjun Verma',
                    email: 'arjun@example.com',
                    age: 28,
                    gender: 'Male',
                    coins: 0,
                    is_premium: false,
                    referral_code: 'ARJU1234',
                    profiles: { metadata: { onboarding_completed: false }, photos: [] }
                });
            mockPrisma.users.update.mockResolvedValue({});
            mockPrisma.profiles.upsert.mockResolvedValue({});

            const res = await request(app)
                .put('/profile/me')
                .send({
                    isDraft: true,
                    name: 'Arjun Verma',
                    age: 28,
                    gender: 'Male',
                    location: { city: 'Hyderabad', country: 'India' },
                    photos: ['https://cdn.example.com/photo1.jpg'],
                });

            expect(res.status).toBe(200);
            expect(mockPrisma.transactions.create).not.toHaveBeenCalled();
            expect(mockPrisma.users.update).toHaveBeenCalledTimes(1); // Only main profile update
        });

        it('gives 0 free unreferred welcome coins on completed Male onboarding without photo', async () => {
            mockPrisma.users.findUnique
                .mockResolvedValueOnce({
                    id: 'test-user-1',
                    gender: 'Male',
                    avatar_url: null,
                    full_name: 'Arjun Verma',
                    phone: null,
                    is_premium: false,
                    coins: 0,
                    profiles: { metadata: { onboarding_completed: false }, raw_prompt: '', photos: [] }
                })
                .mockResolvedValueOnce({
                    id: 'test-user-1',
                    full_name: 'Arjun Verma',
                    email: 'arjun@example.com',
                    age: 28,
                    gender: 'Male',
                    coins: 0,
                    is_premium: false,
                    referral_code: 'ARJU1234',
                    profiles: { metadata: { onboarding_completed: true }, photos: [] }
                });
            mockPrisma.users.update.mockResolvedValue({});
            mockPrisma.profiles.upsert.mockResolvedValue({});

            const res = await request(app)
                .put('/profile/me')
                .send({
                    name: 'Arjun Verma',
                    age: 28,
                    gender: 'Male',
                    location: { city: 'Hyderabad', country: 'India' },
                    photos: [],
                });

            expect(res.status).toBe(200);
            expect(res.body.profile.coins).toBe(0);
            expect(mockPrisma.transactions.create).not.toHaveBeenCalled();
        });

        it('does NOT duplicate +100 coins when a Female signup completes onboarding', async () => {
            mockPrisma.users.findUnique
                .mockResolvedValueOnce({
                    id: 'test-user-1',
                    gender: 'Female',
                    avatar_url: null,
                    full_name: 'Diya Nair',
                    phone: null,
                    is_premium: true,
                    coins: 100,
                    profiles: { metadata: { onboarding_completed: false }, raw_prompt: '', photos: [] }
                })
                .mockResolvedValueOnce({
                    id: 'test-user-1',
                    full_name: 'Diya Nair',
                    email: 'diya@example.com',
                    age: 25,
                    gender: 'Female',
                    coins: 100,
                    is_premium: true,
                    referral_code: 'DIYA1234',
                    profiles: { metadata: { onboarding_completed: true }, photos: [] }
                });
            mockPrisma.users.update.mockResolvedValue({});
            mockPrisma.profiles.upsert.mockResolvedValue({});

            const res = await request(app)
                .put('/profile/me')
                .send({
                    name: 'Diya Nair',
                    age: 25,
                    gender: 'Female',
                    location: { city: 'Kochi', country: 'India' },
                    photos: [],
                });

            expect(res.status).toBe(200);
            expect(res.body.profile.coins).toBe(100);
            expect(mockPrisma.transactions.create).not.toHaveBeenCalled();
        });

        it('credits +50 photo bonus and +50/+20 referral rewards once onboarding and real photo complete', async () => {
            // 1. Initial existingUser in PUT /me
            // 2. awardPhotoUploadBonus inside TX -> does not call users.findUnique
            // 3. processDeferredReferralReward -> referred user findUnique -> referrer findUnique
            // 4. Final updatedUser fetch in PUT /me
            mockPrisma.users.findUnique
                .mockResolvedValueOnce({
                    id: 'test-user-1',
                    gender: 'Male',
                    avatar_url: null,
                    full_name: 'Arjun Verma',
                    phone: null,
                    is_premium: false,
                    coins: 0,
                    profiles: { metadata: { onboarding_completed: false }, raw_prompt: '', photos: [] }
                })
                .mockResolvedValueOnce({
                    id: 'test-user-1',
                    referred_by: 'referrer-1',
                    age: 28,
                    gender: 'Male',
                    avatar_url: 'https://cdn.example.com/photo1.jpg',
                    profiles: {
                        metadata: { onboarding_completed: true },
                        photos: ['https://cdn.example.com/photo1.jpg']
                    }
                })
                .mockResolvedValueOnce({ id: 'referrer-1' })
                .mockResolvedValueOnce({
                    id: 'test-user-1',
                    full_name: 'Arjun Verma',
                    email: 'arjun@example.com',
                    age: 28,
                    gender: 'Male',
                    coins: 70,
                    is_premium: false,
                    referral_code: 'ARJU1234',
                    profiles: {
                        metadata: { onboarding_completed: true },
                        photos: ['https://cdn.example.com/photo1.jpg']
                    }
                });

            mockPrisma.users.update.mockResolvedValue({});
            mockPrisma.profiles.upsert.mockResolvedValue({});
            mockPrisma.transactions.findFirst.mockResolvedValue(null);
            mockPrisma.transactions.count.mockResolvedValue(0);
            mockPrisma.transactions.create.mockResolvedValue({});

            const res = await request(app)
                .put('/profile/me')
                .send({
                    name: 'Arjun Verma',
                    age: 28,
                    gender: 'Male',
                    location: { city: 'Hyderabad', country: 'India' },
                    photos: ['https://cdn.example.com/photo1.jpg'],
                });

            expect(res.status).toBe(200);
            expect(mockPrisma.users.update).toHaveBeenCalledWith({
                where: { id: 'test-user-1' },
                data: { coins: { increment: 50 } }
            });
            expect(mockPrisma.users.update).toHaveBeenCalledWith({
                where: { id: 'referrer-1' },
                data: { coins: { increment: 50 } }
            });
            expect(mockPrisma.users.update).toHaveBeenCalledWith({
                where: { id: 'test-user-1' },
                data: { coins: { increment: 20 } }
            });
            expect(mockPrisma.transactions.create).toHaveBeenCalledTimes(3);
            expect(res.body.profile.coins).toBe(70);
        });
    });

    describe('processDeferredReferralReward edge cases', () => {
        it('withholds reward when user only has a Google placeholder avatar', async () => {
            mockPrisma.users.findUnique.mockResolvedValueOnce({
                id: 'google-ref-1',
                referred_by: 'referrer-1',
                age: 26,
                gender: 'Male',
                avatar_url: 'https://lh3.googleusercontent.com/a/avatar=s96-c',
                profiles: {
                    metadata: { onboarding_completed: true },
                    photos: ['https://lh3.googleusercontent.com/a/avatar=s96-c']
                }
            });

            const result = await processDeferredReferralReward(mockPrisma, 'google-ref-1');
            expect(result).toEqual({
                awarded: false,
                referrerCredited: false,
                reason: 'photo_required'
            });
            expect(mockPrisma.transactions.create).not.toHaveBeenCalled();
        });

        it('respects max 10 paid referral rewards per 24h for referrer while still awarding referee signup bonus', async () => {
            mockPrisma.users.findUnique
                .mockResolvedValueOnce({
                    id: 'referee-11',
                    referred_by: 'referrer-1',
                    age: 24,
                    gender: 'Female',
                    avatar_url: 'https://cdn.example.com/p.jpg',
                    profiles: {
                        metadata: { onboarding_completed: true },
                        photos: ['https://cdn.example.com/p.jpg']
                    }
                })
                .mockResolvedValueOnce({ id: 'referrer-1' });
            mockPrisma.transactions.findFirst.mockResolvedValueOnce(null);
            mockPrisma.transactions.count.mockResolvedValueOnce(10);

            const result = await processDeferredReferralReward(mockPrisma, 'referee-11');
            expect(result).toEqual({ awarded: true, referrerCredited: false });
            expect(mockPrisma.users.update).toHaveBeenCalledTimes(1);
            expect(mockPrisma.users.update).toHaveBeenCalledWith({
                where: { id: 'referee-11' },
                data: { coins: { increment: 20 } }
            });
        });
    });

    describe('GET /profile/referrals', () => {
        it('returns credited vs pending referral counts and actual coins earned from ledger', async () => {
            mockPrisma.users.findUnique.mockResolvedValueOnce({ referral_code: 'SAIT1234' });
            mockPrisma.users.count.mockResolvedValueOnce(2);
            mockPrisma.users.findMany.mockResolvedValueOnce([
                {
                    id: 'friend-completed',
                    full_name: 'Sneha Rao',
                    created_at: new Date('2026-12-01T00:00:00Z'),
                    is_verified: true,
                    avatar_url: 'https://cdn.example.com/sneha.jpg',
                    profiles: {
                        metadata: { onboarding_completed: true },
                        photos: ['https://cdn.example.com/sneha.jpg']
                    }
                },
                {
                    id: 'friend-pending',
                    full_name: 'Kiran Das',
                    created_at: new Date('2026-12-05T00:00:00Z'),
                    is_verified: true,
                    avatar_url: null,
                    profiles: {
                        metadata: { onboarding_completed: false },
                        photos: []
                    }
                }
            ]);
            mockPrisma.transactions.findMany.mockResolvedValueOnce([
                { amount: 50, metadata: { referredUser: 'friend-completed' } }
            ]);

            const res = await request(app).get('/profile/referrals');

            expect(res.status).toBe(200);
            expect(res.body.referralCode).toBe('SAIT1234');
            expect(res.body.totalReferrals).toBe(2);
            expect(res.body.creditedReferrals).toBe(1);
            expect(res.body.pendingReferrals).toBe(1);
            expect(res.body.totalCoinsEarned).toBe(50);
            expect(res.body.referrals).toEqual([
                expect.objectContaining({
                    id: 'friend-completed',
                    onboardingCompleted: true,
                    rewarded: true,
                    coinsEarned: 50
                }),
                expect.objectContaining({
                    id: 'friend-pending',
                    onboardingCompleted: false,
                    rewarded: false,
                    coinsEarned: 0
                })
            ]);
        });
    });
});

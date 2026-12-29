import request from 'supertest';
import express from 'express';
// We must mock prisma BEFORE importing routes
jest.mock('../src/prisma', () => ({
    prisma: {
        users: {
            findFirst: jest.fn(),
            findUnique: jest.fn(),
            create: jest.fn(),
            update: jest.fn(),
        },
        transactions: {
            create: jest.fn(),
        },
        profiles: {
            create: jest.fn(),
        },
        $transaction: jest.fn((cb) => cb(require('../src/prisma').prisma)),
    }
}));

import authRoutes from '../src/routes/auth';
import { prisma } from '../src/prisma'; // This will be the mock

const app = express();
app.use(express.json());
app.use('/auth', authRoutes);

describe('Auth Routes (Integration)', () => {

    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('POST /auth/register', () => {
        it('should register a new user as unverified with OTP and no session token', async () => {
            // Mock findFirst (users) -> null (user doesn't exist)
            (prisma.users.findFirst as jest.Mock).mockResolvedValue(null);

            // Mock create (users) -> newUser
            (prisma.users.create as jest.Mock).mockResolvedValue({
                id: 'user-123',
                full_name: 'Test User',
                email: 'test@example.com',
                gender: 'Male',
                age: 25,
                is_premium: false,
                coins: 0
            });

            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'test@example.com',
                    password: 'password123',
                    full_name: 'Test User',
                    age: 25,
                    gender: 'Male',
                    location_name: 'New York'
                });

            expect(res.status).toBe(200);
            expect(res.body).toHaveProperty('success', true);
            expect(res.body).toHaveProperty('requiresVerification', true);
            expect(res.body.token).toBeUndefined();
            expect(res.body.email).toBe('test@example.com');
            expect(prisma.users.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    is_verified: false,
                    otp_code: expect.stringMatching(/^\d{6}$/),
                    otp_expires_at: expect.any(Date),
                    is_premium: false,
                    coins: 0,
                    free_direct_messages: 3
                })
            }));
        });

        it('should fail if user already exists', async () => {
            // Mock findFirst (users) -> user exists
            (prisma.users.findFirst as jest.Mock).mockResolvedValue({ id: 'existing-123' });

            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'existing@example.com',
                    password: 'password123'
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('User already exists');
        });

        it('should fail if email is in suppression / bounce list', async () => {
            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'priyareddy14141@gmail.com',
                    password: 'password123',
                    full_name: 'Suppressed User',
                    age: 25,
                    gender: 'Male'
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('previously bounced');
            expect(prisma.users.create).not.toHaveBeenCalled();
        });

        it('should fail if email domain is disposable', async () => {
            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'kodic62937@adsprite.com',
                    password: 'password123',
                    full_name: 'Test User'
                });

            expect(res.status).toBe(400);
            expect(res.body).toHaveProperty('error', 'Please use a valid, non-disposable email address.');
            expect(prisma.users.create).not.toHaveBeenCalled();
        });

        it('rejects password overwrite on existing unverified user with non-matching password', async () => {
            (prisma.users.findFirst as jest.Mock).mockResolvedValue({
                id: 'unverified-123',
                is_verified: false,
                is_banned: false,
                password_hash: '$2b$10$someStoredBcryptHashThatWillNotMatch1234567890123456'
            });

            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'victim@example.com',
                    password: 'attackerPassword'
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('User already exists');
            expect(prisma.users.update).not.toHaveBeenCalled();
        });

        it('uppercases referral codes and stores default matrimony intent on signup', async () => {
            (prisma.users.findFirst as jest.Mock).mockResolvedValue(null);
            (prisma.users.findUnique as jest.Mock).mockResolvedValueOnce({ id: 'ref-user-1' });
            (prisma.users.create as jest.Mock).mockResolvedValue({
                id: 'user-456',
                full_name: 'Priya Sharma',
                gender: 'Female',
                age: 26,
                is_premium: true,
                coins: 100
            });

            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'priya@example.com',
                    password: 'password123',
                    full_name: 'Priya Sharma',
                    age: 26,
                    gender: 'Female',
                    referralCode: ' adit1234 '
                });

            expect(res.status).toBe(200);
            expect(prisma.users.findUnique).toHaveBeenCalledWith({
                where: { referral_code: 'ADIT1234' }
            });
            expect(prisma.profiles.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    metadata: expect.objectContaining({
                        intent: 'matrimony',
                        gender: 'Female',
                        age: 26
                    })
                })
            }));
        });

        it('normalizes female gender synonyms such as Woman to Female and defers Queen VIP perks until OTP verification', async () => {
            (prisma.users.findFirst as jest.Mock).mockResolvedValue(null);
            (prisma.users.create as jest.Mock).mockImplementation(async ({ data }: any) => ({
                id: 'user-woman-1',
                full_name: data.full_name,
                gender: data.gender,
                age: data.age,
                is_premium: data.is_premium,
                coins: data.coins
            }));

            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'kavya@example.com',
                    password: 'password123',
                    full_name: 'Kavya Nair',
                    age: 25,
                    gender: ' Woman '
                });

            expect(res.status).toBe(200);
            expect(res.body.requiresVerification).toBe(true);
            expect(res.body.token).toBeUndefined();
            expect(res.body.user.gender).toBe('Female');
            expect(res.body.user.is_premium).toBe(false);
            expect(prisma.users.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    gender: 'Female',
                    is_verified: false,
                    is_premium: false,
                    free_direct_messages: 3,
                    coins: 0
                })
            }));
        });

        it('rejects new registration when gender is missing or invalid', async () => {
            (prisma.users.findFirst as jest.Mock).mockResolvedValue(null);

            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'nogender@example.com',
                    password: 'password123',
                    full_name: 'New User',
                    age: 26
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('select your gender');
            expect(prisma.users.create).not.toHaveBeenCalled();
        });

        it('rejects registration when password is shorter than 6 characters', async () => {
            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'shortpw@example.com',
                    password: 'pw',
                    full_name: 'Short PW',
                    age: 25,
                    gender: 'Male'
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('at least 6 characters');
            expect(prisma.users.create).not.toHaveBeenCalled();
        });

        it('normalizes empty phone string to undefined on registration', async () => {
            (prisma.users.findFirst as jest.Mock).mockResolvedValue(null);
            (prisma.users.create as jest.Mock).mockResolvedValue({
                id: 'user-empty-phone',
                full_name: 'Empty Phone User',
                gender: 'Male',
                age: 27,
                is_premium: false,
                coins: 0
            });

            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'emptyphone@example.com',
                    phone: '   ',
                    password: 'password123',
                    full_name: 'Empty Phone User',
                    age: 27,
                    gender: 'Male'
                });

            expect(res.status).toBe(200);
            expect(prisma.users.findFirst).toHaveBeenCalledWith({
                where: {
                    OR: [{ email: { equals: 'emptyphone@example.com', mode: 'insensitive' } }]
                }
            });
            expect(prisma.users.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({ phone: undefined })
            }));
        });

        it('returns 400 instead of 500 when concurrent registration triggers P2002', async () => {
            (prisma.users.findFirst as jest.Mock).mockResolvedValue(null);
            (prisma.users.create as jest.Mock).mockRejectedValue({ code: 'P2002' });

            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'race@example.com',
                    password: 'password123',
                    full_name: 'Race User',
                    age: 28,
                    gender: 'Male'
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('User already exists');
        });
    });

    describe('POST /auth/google', () => {
        const origSecret = process.env.GOOGLE_CLIENT_SECRET;
        const origClientId = process.env.GOOGLE_CLIENT_ID;
        const origFetch = global.fetch;

        afterEach(() => {
            if (origSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
            else process.env.GOOGLE_CLIENT_SECRET = origSecret;
            if (origClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
            else process.env.GOOGLE_CLIENT_ID = origClientId;
            global.fetch = origFetch;
        });

        it('returns 400 when authorization code is missing', async () => {
            const res = await request(app)
                .post('/auth/google')
                .send({});

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('Authorization code is required');
        });

        it('returns 503 with clear message when GOOGLE_CLIENT_SECRET is missing', async () => {
            delete process.env.GOOGLE_CLIENT_SECRET;

            const res = await request(app)
                .post('/auth/google')
                .send({ code: 'auth-code-123' });

            expect(res.status).toBe(503);
            expect(res.body.error).toContain('Google Sign-In is temporarily unavailable');
        });

        it('returns 503 when Google OAuth responds with invalid_client', async () => {
            process.env.GOOGLE_CLIENT_ID = 'bad-client-id';
            process.env.GOOGLE_CLIENT_SECRET = 'bad-secret';
            global.fetch = jest.fn().mockResolvedValue({
                json: async () => ({
                    error: 'invalid_client',
                    error_description: 'The OAuth client was not found.'
                })
            }) as any;

            const res = await request(app)
                .post('/auth/google')
                .send({ code: 'auth-code-123', redirect_uri: 'https://www.lifepartnerai.in/auth/callback/google' });

            expect(res.status).toBe(503);
            expect(res.body.error).toContain('Google Sign-In is temporarily misconfigured');
        });

        it('creates a new verified Google OAuth user and trims client credentials', async () => {
            process.env.GOOGLE_CLIENT_ID = ' 326304538770-test.apps.googleusercontent.com\n';
            process.env.GOOGLE_CLIENT_SECRET = ' secret-value \n';

            global.fetch = jest.fn()
                .mockResolvedValueOnce({
                    json: async () => ({ access_token: 'google-access-token' })
                })
                .mockResolvedValueOnce({
                    json: async () => ({
                        id: 'google-uid-999',
                        email: 'NewGoogleUser@Gmail.com',
                        name: 'Ananya Rao',
                        picture: 'https://lh3.googleusercontent.com/avatar.jpg'
                    })
                }) as any;

            (prisma.users.findFirst as jest.Mock).mockResolvedValue(null);
            (prisma.users.findUnique as jest.Mock).mockResolvedValue(null);
            (prisma.users.create as jest.Mock).mockResolvedValue({
                id: 'google-user-1',
                full_name: 'Ananya Rao',
                gender: 'Female',
                age: 25,
                avatar_url: 'https://lh3.googleusercontent.com/avatar.jpg',
                is_premium: true,
                coins: 100
            });
            (prisma.profiles as any).findUnique = jest.fn().mockResolvedValue({
                metadata: { gender: 'Female', age: 25, onboarding_completed: false },
                photos: []
            });

            const res = await request(app)
                .post('/auth/google')
                .send({
                    code: 'valid-code',
                    gender: 'Female',
                    age: 25,
                    redirect_uri: 'https://www.lifepartnerai.in/auth/callback/google'
                });

            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            expect(res.body.isNewUser).toBe(true);
            expect(res.body.requiresOnboarding).toBe(true);
            expect(res.body.token).toBeTruthy();
        });

        it('does not guess Female gender or grant VIP perks from Google name when gender is omitted (new user)', async () => {
            process.env.GOOGLE_CLIENT_ID = '326304538770-test.apps.googleusercontent.com';
            process.env.GOOGLE_CLIENT_SECRET = 'secret-value';

            global.fetch = jest.fn()
                .mockResolvedValueOnce({
                    json: async () => ({ access_token: 'google-access-token' })
                })
                .mockResolvedValueOnce({
                    json: async () => ({
                        id: 'google-uid-unisex',
                        email: 'soumya.patel@gmail.com',
                        name: 'Soumya Patel',
                        picture: 'https://lh3.googleusercontent.com/avatar.jpg'
                    })
                }) as any;

            (prisma.users.findFirst as jest.Mock).mockResolvedValue(null);
            (prisma.users.findUnique as jest.Mock).mockResolvedValue(null);
            (prisma.users.create as jest.Mock).mockImplementation(async ({ data }: any) => ({
                id: 'google-user-unisex',
                full_name: data.full_name,
                gender: data.gender,
                age: data.age,
                avatar_url: data.avatar_url,
                is_premium: data.is_premium,
                coins: data.coins
            }));
            (prisma.profiles as any).findUnique = jest.fn().mockResolvedValue({
                metadata: { onboarding_completed: false },
                photos: []
            });

            const res = await request(app)
                .post('/auth/google')
                .send({
                    code: 'valid-code',
                    redirect_uri: 'https://www.lifepartnerai.in/auth/callback/google'
                });

            expect(res.status).toBe(200);
            expect(res.body.user.gender).toBeNull();
            expect(res.body.user.is_premium).toBe(false);
            expect(res.body.user.coins).toBe(0);
            expect(res.body.requiresOnboarding).toBe(true);
            expect(prisma.users.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    gender: null,
                    is_premium: false,
                    free_direct_messages: 3,
                    coins: 0
                })
            }));
        });

        it('does not guess Female gender from name for an existing Google user with null gender', async () => {
            process.env.GOOGLE_CLIENT_ID = '326304538770-test.apps.googleusercontent.com';
            process.env.GOOGLE_CLIENT_SECRET = 'secret-value';

            global.fetch = jest.fn()
                .mockResolvedValueOnce({
                    json: async () => ({ access_token: 'google-access-token' })
                })
                .mockResolvedValueOnce({
                    json: async () => ({
                        id: 'google-uid-existing',
                        email: 'priya.family@gmail.com',
                        name: 'Priya Family',
                        picture: 'https://lh3.googleusercontent.com/avatar.jpg'
                    })
                }) as any;

            (prisma.users.findFirst as jest.Mock).mockResolvedValue({
                id: 'existing-null-gender',
                email: 'priya.family@gmail.com',
                full_name: 'Priya Family',
                gender: null,
                age: 27,
                is_banned: false,
                is_deactivated: false,
                is_premium: false,
                coins: 0
            });
            (prisma.users.update as jest.Mock).mockResolvedValue({
                id: 'existing-null-gender',
                full_name: 'Priya Family',
                gender: null,
                age: 27,
                is_premium: false,
                coins: 0
            });
            (prisma.profiles as any).findUnique = jest.fn().mockResolvedValue({
                metadata: { onboarding_completed: false },
                photos: []
            });
            (prisma.profiles as any).upsert = jest.fn().mockResolvedValue({});

            const res = await request(app)
                .post('/auth/google')
                .send({
                    code: 'valid-code',
                    redirect_uri: 'https://www.lifepartnerai.in/auth/callback/google'
                });

            expect(res.status).toBe(200);
            expect(res.body.user.gender).toBeNull();
            expect(res.body.user.is_premium).toBe(false);
            expect(res.body.requiresOnboarding).toBe(true);
            const updateArg = (prisma.users.update as jest.Mock).mock.calls[0][0].data;
            expect(updateArg.gender).toBeUndefined();
            expect(updateArg.is_premium).toBeUndefined();
        });
    });

    describe('Security & Privilege-Escalation Guards', () => {
        it('prevents unverified /register retry from auto-verifying or flipping Male account gender to Female VIP', async () => {
            const bcrypt = require('bcrypt');
            const existingHash = await bcrypt.hash('secret123', 4);

            (prisma.users.findFirst as jest.Mock).mockResolvedValue({
                id: 'male-user-1',
                email: 'rahul@example.com',
                phone: '9876543210',
                full_name: 'Rahul Verma',
                gender: 'Male',
                age: 28,
                password_hash: existingHash,
                is_verified: false,
                is_banned: false,
                is_premium: false,
                coins: 0,
                referred_by: null
            });
            (prisma.users.update as jest.Mock).mockResolvedValue({
                id: 'male-user-1',
                email: 'rahul@example.com',
                full_name: 'Rahul Verma',
                gender: 'Male',
                age: 28,
                is_premium: false,
                coins: 0
            });

            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'rahul@example.com',
                    password: 'secret123',
                    full_name: 'Rahul Verma',
                    gender: 'Female'
                });

            expect(res.status).toBe(200);
            expect(res.body.requiresVerification).toBe(true);
            expect(res.body.token).toBeUndefined();
            expect(res.body.user.gender).toBe('Male');
            expect(res.body.user.is_premium).toBe(false);
            const updateArg = (prisma.users.update as jest.Mock).mock.calls[0][0].data;
            expect(updateArg.gender).toBe('Male');
            expect(updateArg.is_verified).toBe(false);
            expect(updateArg.free_direct_messages).toBeUndefined();
            expect(updateArg.is_premium).toBeUndefined();
        });

        it('rejects /register retry for already-verified existing user even with matching password', async () => {
            const bcrypt = require('bcrypt');
            const existingHash = await bcrypt.hash('secret123', 4);

            (prisma.users.findFirst as jest.Mock).mockResolvedValue({
                id: 'verified-user-1',
                email: 'verified@example.com',
                password_hash: existingHash,
                is_verified: true,
                is_banned: false
            });

            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'verified@example.com',
                    password: 'secret123',
                    full_name: 'Verified User',
                    gender: 'Male'
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('User already exists');
            expect(prisma.users.update).not.toHaveBeenCalled();
        });

        it('grants Female VIP perks and issues JWT only after valid OTP verification', async () => {
            (prisma.users.findFirst as jest.Mock).mockResolvedValue({
                id: 'female-otp-1',
                email: 'meera@example.com',
                full_name: 'Meera Iyer',
                gender: 'Female',
                age: 25,
                otp_code: '654321',
                otp_expires_at: new Date(Date.now() + 60000),
                is_verified: false,
                is_banned: false,
                is_premium: false,
                coins: 0
            });
            (prisma.users.update as jest.Mock).mockResolvedValue({});

            const res = await request(app)
                .post('/auth/verify-otp')
                .send({ email: 'meera@example.com', otp: '654321' });

            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            expect(res.body.token).toBeTruthy();
            expect(res.body.user.is_verified).toBe(true);
            expect(res.body.user.is_premium).toBe(true);
            expect(res.body.user.coins).toBe(100);
            expect(prisma.users.update).toHaveBeenCalledWith(expect.objectContaining({
                where: { id: 'female-otp-1' },
                data: expect.objectContaining({
                    is_verified: true,
                    otp_code: null,
                    otp_expires_at: null,
                    is_premium: true,
                    free_direct_messages: 999999,
                    coins: 100
                })
            }));
        });

        it('blocks password login for unverified user and requires OTP instead of auto-verifying', async () => {
            const bcrypt = require('bcrypt');
            const existingHash = await bcrypt.hash('secret123', 4);

            (prisma.users.findFirst as jest.Mock).mockResolvedValue({
                id: 'unverified-login-1',
                email: 'pending@example.com',
                full_name: 'Pending User',
                password_hash: existingHash,
                is_verified: false,
                is_banned: false,
                is_deactivated: false
            });
            (prisma.users.update as jest.Mock).mockResolvedValue({});

            const res = await request(app)
                .post('/auth/login')
                .send({ email: 'pending@example.com', password: 'secret123' });

            expect(res.status).toBe(403);
            expect(res.body.requiresVerification).toBe(true);
            expect(res.body.token).toBeUndefined();
            expect(prisma.users.update).toHaveBeenCalledWith(expect.objectContaining({
                where: { id: 'unverified-login-1' },
                data: expect.objectContaining({
                    otp_code: expect.stringMatching(/^\d{6}$/),
                    otp_expires_at: expect.any(Date)
                })
            }));
        });

        it('returns 502 and no token when OTP verification email fails to send', async () => {
            const { EmailService } = require('../src/services/email');
            const spy = jest.spyOn(EmailService, 'sendVerificationOtpEmail').mockResolvedValueOnce({
                sent: false,
                error: 'Resend rejected recipient'
            });
            (prisma.users.findFirst as jest.Mock).mockResolvedValue(null);
            (prisma.users.create as jest.Mock).mockResolvedValue({
                id: 'user-mail-fail',
                email: 'bounce@example.com',
                full_name: 'Bounce User',
                gender: 'Male',
                age: 26,
                is_premium: false,
                coins: 0
            });

            try {
                const res = await request(app)
                    .post('/auth/register')
                    .send({
                        email: 'bounce@example.com',
                        password: 'password123',
                        full_name: 'Bounce User',
                        age: 26,
                        gender: 'Male'
                    });

                expect(res.status).toBe(502);
                expect(res.body.token).toBeUndefined();
                expect(res.body.error).toContain("couldn't send a verification email");
            } finally {
                spy.mockRestore();
            }
        });

        it('rejects Google OAuth login when verified_email is explicitly false', async () => {
            process.env.GOOGLE_CLIENT_ID = '326304538770-test.apps.googleusercontent.com';
            process.env.GOOGLE_CLIENT_SECRET = 'secret-value';
            const origFetch = global.fetch;
            global.fetch = jest.fn()
                .mockResolvedValueOnce({ json: async () => ({ access_token: 'tok' }) })
                .mockResolvedValueOnce({
                    json: async () => ({
                        id: 'g-unverified',
                        email: 'unverified.google@example.com',
                        verified_email: false
                    })
                }) as any;

            try {
                const res = await request(app)
                    .post('/auth/google')
                    .send({ code: 'valid-code' });
                expect(res.status).toBe(400);
                expect(res.body.error).toContain('verify your Google account email');
            } finally {
                global.fetch = origFetch;
            }
        });

        it('reuses a still-valid OTP on resend-otp so delayed emails remain usable', async () => {
            const validExpiry = new Date(Date.now() + 20 * 60 * 1000);
            (prisma.users.findFirst as jest.Mock).mockResolvedValue({
                id: 'reuse-otp-user',
                full_name: 'Utkarsh',
                is_verified: false,
                otp_code: '482913',
                otp_expires_at: validExpiry
            });
            (prisma.users.update as jest.Mock).mockResolvedValue({});

            const res = await request(app)
                .post('/auth/resend-otp')
                .send({ email: 'reuse.otp@example.com' });

            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            expect(res.body.retryAfter).toBe(60);
            expect(prisma.users.update).toHaveBeenCalledWith(expect.objectContaining({
                where: { id: 'reuse-otp-user' },
                data: expect.objectContaining({
                    otp_code: '482913'
                })
            }));
        });

        it('returns remainingAttempts when OTP is incorrect', async () => {
            (prisma.users.findFirst as jest.Mock).mockResolvedValue({
                id: 'attempts-user',
                email: 'attempts@example.com',
                otp_code: '112233',
                otp_expires_at: new Date(Date.now() + 600000),
                is_verified: false,
                is_banned: false
            });

            const res = await request(app)
                .post('/auth/verify-otp')
                .send({ email: 'attempts@example.com', otp: '999999' });

            expect(res.status).toBe(400);
            expect(res.body.remainingAttempts).toBe(4);
            expect(res.body.error).toContain('4 attempts remaining');
        });

        it('excludes internal @lifepartnerai.in and @example.com from marketing campaigns', () => {
            const { EmailTracker } = require('../src/services/emailTracker');
            const tracker = EmailTracker.getInstance();
            expect(tracker.isMarketingExcluded('reviewer@lifepartnerai.in')).toBe(true);
            expect(tracker.isMarketingExcluded('test@example.com')).toBe(true);
            expect(tracker.isMarketingExcluded('real.user@gmail.com')).toBe(false);
        });

        it('rejects reset-password shorter than 6 characters', async () => {
            const res = await request(app)
                .post('/auth/reset-password')
                .send({
                    email: 'user@example.com',
                    otp: '123456',
                    newPassword: '123'
                });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('at least 6 characters');
            expect(prisma.users.update).not.toHaveBeenCalled();
        });

        it('locks out verify-otp after 5 consecutive invalid attempts', async () => {
            (prisma.users.findFirst as jest.Mock).mockResolvedValue({
                id: 'otp-user-1',
                email: 'locked@example.com',
                otp_code: '654321',
                otp_expires_at: new Date(Date.now() + 60000),
                is_verified: false,
                is_banned: false
            });

            for (let i = 0; i < 4; i++) {
                const wrong = await request(app)
                    .post('/auth/verify-otp')
                    .send({ email: 'locked@example.com', otp: '000000' });
                expect(wrong.status).toBe(400);
            }

            const lockedRes = await request(app)
                .post('/auth/verify-otp')
                .send({ email: 'locked@example.com', otp: '000000' });
            expect(lockedRes.status).toBe(429);
            expect(lockedRes.body.error).toContain('Too many invalid OTP attempts');
        });

        it('persists UTM attribution into profiles metadata on signup', async () => {
            (prisma.users.findFirst as jest.Mock).mockResolvedValue(null);
            (prisma.users.create as jest.Mock).mockResolvedValue({
                id: 'user-utm-1',
                full_name: 'Saanvi Reddy',
                gender: 'Female',
                age: 25,
                is_premium: true,
                coins: 100
            });

            const res = await request(app)
                .post('/auth/register')
                .send({
                    email: 'saanvi@example.com',
                    password: 'password123',
                    full_name: 'Saanvi Reddy',
                    age: 25,
                    gender: 'Female',
                    utm_source: 'ig_women',
                    utm_medium: 'reel'
                });

            expect(res.status).toBe(200);
            expect(prisma.profiles.create).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    metadata: expect.objectContaining({
                        utm_source: 'ig_women',
                        utm_medium: 'reel',
                        gender: 'Female'
                    })
                })
            }));
        });
    });
});

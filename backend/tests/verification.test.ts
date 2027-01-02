import request from 'supertest';

// Mock Prisma
jest.mock('../src/prisma', () => ({
    prisma: {
        verification_requests: {
            findFirst: jest.fn(),
            findUnique: jest.fn(),
            create: jest.fn(),
            findMany: jest.fn(),
            update: jest.fn(),
            updateMany: jest.fn(),
        },
        users: {
            findUnique: jest.fn(),
            update: jest.fn(),
        },
        profiles: {
            findUnique: jest.fn(),
            upsert: jest.fn(),
        },
        notifications: {
            create: jest.fn().mockResolvedValue({ id: 'n1' }),
        },
        $transaction: jest.fn((callback) => callback(require('../src/prisma').prisma)),
    }
}));

const mockValidateProfilePhoto = jest.fn().mockResolvedValue({ isValid: true, isProhibited: false });
jest.mock('../src/services/moderation', () => ({
    ModerationService: {
        validateProfilePhoto: (...args: any[]) => mockValidateProfilePhoto(...args),
    }
}));

const mockCallGeminiGenerate = jest.fn();
jest.mock('../src/utils/geminiClient', () => ({
    isGeminiConfigured: jest.fn(() => true),
    callGeminiGenerate: (...args: any[]) => mockCallGeminiGenerate(...args),
}));

// Mock Auth
jest.mock('../src/middleware/auth', () => ({
    authenticateToken: (req: any, res: any, next: any) => {
        req.user = { userId: 'my-user-id', id: 'my-user-id' };
        next();
    },
    authenticateOptional: (req: any, res: any, next: any) => {
        req.user = { userId: 'my-user-id', id: 'my-user-id' };
        next();
    },
    requireAdmin: (req: any, res: any, next: any) => next()
}));

jest.mock('../src/middleware/adminAuth', () => ({
    adminAuth: (req: any, res: any, next: any) => next()
}));

import { prisma } from '../src/prisma';
import { buildVerificationChallenge, verifyChallengeToken } from '../src/utils/idVerification';

let app: any;

describe('Verification Routes', () => {
    beforeAll(() => {
        const mod = require('../src/server');
        app = mod.app;
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('GET /verification/challenge', () => {
        it('issues a valid signed pose challenge bound to the caller', async () => {
            (prisma.verification_requests.findFirst as jest.Mock).mockResolvedValue(null);
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                avatar_url: 'https://cdn.example.org/me.jpg',
                profiles: { photos: ['https://cdn.example.org/me.jpg'], metadata: {} }
            });

            const res = await request(app).get('/verification/challenge');

            expect(res.status).toBe(200);
            expect(res.body.challengeToken).toBeTruthy();
            expect(res.body.poseId).toBeTruthy();
            expect(res.body.hasRealProfilePhoto).toBe(true);
            expect(verifyChallengeToken(res.body.challengeToken, 'my-user-id', false).valid).toBe(true);
            expect(verifyChallengeToken(res.body.challengeToken, 'other-user-id', false).valid).toBe(false);
        });

        it('rejects tampered challenge tokens', () => {
            const c = buildVerificationChallenge('user-1');
            expect(verifyChallengeToken(`${c.challengeToken}tamper`, 'user-1', false).valid).toBe(false);
        });
    });

    describe('POST /verification/request', () => {
        it('should create request', async () => {
            (prisma.verification_requests.findFirst as jest.Mock).mockResolvedValue(null);
            (prisma.verification_requests.create as jest.Mock).mockResolvedValue({ id: 'v1' });

            const res = await request(app).post('/verification/request').send({ documentUrl: 'https://cdn.example.org/selfie.jpg' });

            expect(res.status).toBe(200);
            expect(prisma.verification_requests.create).toHaveBeenCalled();
        });

        it('should reject missing or mock documentUrl', async () => {
            const missingRes = await request(app).post('/verification/request').send({});
            expect(missingRes.status).toBe(400);

            const mockRes = await request(app).post('/verification/request').send({ documentUrl: 'https://example.com/mock-id.jpg' });
            expect(mockRes.status).toBe(400);
            expect(prisma.verification_requests.create).not.toHaveBeenCalled();
        });

        it('should reject duplicate submission if user is already APPROVED', async () => {
            (prisma.verification_requests.findFirst as jest.Mock).mockResolvedValue({ status: 'APPROVED' });

            const res = await request(app).post('/verification/request').send({ documentUrl: 'https://cdn.example.org/selfie.jpg' });

            expect(res.status).toBe(400);
            expect(res.body.error).toContain('already verified');
            expect(prisma.verification_requests.create).not.toHaveBeenCalled();
        });

        it('auto-approves verification immediately with DPDP purge when Gemini confirms HIGH confidence match', async () => {
            const origFetch = global.fetch;
            const prevFlag = process.env.ENABLE_AI_VERIFICATION_IN_TESTS;
            process.env.ENABLE_AI_VERIFICATION_IN_TESTS = 'true';
            (global as any).fetch = jest.fn().mockResolvedValue({
                ok: true,
                headers: { get: () => 'image/jpeg' },
                arrayBuffer: async () => Buffer.from('fake-profile-photo-bytes'),
            });

            try {
                const c = buildVerificationChallenge('my-user-id');
                (prisma.verification_requests.findFirst as jest.Mock).mockResolvedValue(null);
                (prisma.verification_requests.create as jest.Mock).mockResolvedValue({ id: 'v-auto-1' });
                (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                    avatar_url: 'https://cdn.example.org/profile-face.jpg',
                    profiles: { photos: ['https://cdn.example.org/profile-face.jpg'], metadata: {} }
                });
                ((prisma as any).profiles.findUnique as jest.Mock).mockResolvedValue({ metadata: {} });
                ((prisma as any).profiles.upsert as jest.Mock).mockResolvedValue({});
                mockValidateProfilePhoto.mockResolvedValue({ isValid: true, isProhibited: false });
                mockCallGeminiGenerate.mockResolvedValue({
                    text: JSON.stringify({
                        observations: 'Same facial geometry, natural lighting, no screen glare.',
                        isGenuineCapture: true,
                        isSpoofOrScreenOrPrint: false,
                        framesAreSamePerson: true,
                        poseMatchesChallenge: true,
                        faceMatchesProfile: true,
                        confidenceTier: 'HIGH',
                        docType: 'LIVE_SELFIE',
                        summary: 'Same person clear live selfie.'
                    })
                });

                const res = await request(app)
                    .post('/verification/request')
                    .send({
                        documentUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
                        poseDocumentUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
                        challengeToken: c.challengeToken
                    });

                expect(res.status).toBe(200);
                expect(res.body.status).toBe('APPROVED');
                expect(res.body.isVerified).toBe(true);
                expect(res.body.isIdVerified).toBe(true);
                expect(prisma.verification_requests.create).toHaveBeenCalledWith(expect.objectContaining({
                    data: expect.objectContaining({
                        status: 'APPROVED',
                        document_url: 'purged:auto-approved'
                    })
                }));
                expect(prisma.users.update).toHaveBeenCalledWith(expect.objectContaining({
                    data: { is_verified: true }
                }));
                expect((prisma as any).profiles.upsert).toHaveBeenCalledWith(expect.objectContaining({
                    update: expect.objectContaining({
                        metadata: expect.objectContaining({
                            id_verified: true,
                            id_verification_method: 'AI_CHALLENGE_MATCH',
                            verified_photo_hashes: expect.any(Array)
                        })
                    })
                }));
            } finally {
                (global as any).fetch = origFetch;
                if (prevFlag === undefined) delete process.env.ENABLE_AI_VERIFICATION_IN_TESTS;
                else process.env.ENABLE_AI_VERIFICATION_IN_TESTS = prevFlag;
            }
        });

        it('rejects screen/spoof captures with 400 and helpful tip', async () => {
            const origFetch = global.fetch;
            const prevFlag = process.env.ENABLE_AI_VERIFICATION_IN_TESTS;
            process.env.ENABLE_AI_VERIFICATION_IN_TESTS = 'true';
            (global as any).fetch = jest.fn().mockResolvedValue({
                ok: true,
                headers: { get: () => 'image/jpeg' },
                arrayBuffer: async () => Buffer.from('fake-profile-photo-bytes'),
            });

            try {
                (prisma.verification_requests.findFirst as jest.Mock).mockResolvedValue(null);
                (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                    avatar_url: 'https://cdn.example.org/profile-face.jpg',
                    profiles: { photos: ['https://cdn.example.org/profile-face.jpg'], metadata: {} }
                });
                mockValidateProfilePhoto.mockResolvedValue({ isValid: true, isProhibited: false });
                mockCallGeminiGenerate.mockResolvedValue({
                    text: JSON.stringify({
                        observations: 'Moire pattern and phone bezel visible.',
                        isGenuineCapture: false,
                        isSpoofOrScreenOrPrint: true,
                        faceMatchesProfile: false,
                        confidenceTier: 'LOW',
                        docType: 'SUSPICIOUS',
                        userTip: 'Please use your live camera directly rather than photographing a screen.',
                        summary: 'Screen replay detected.'
                    })
                });

                const res = await request(app)
                    .post('/verification/request')
                    .send({ documentUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' });

                expect(res.status).toBe(400);
                expect(res.body.error).toContain('live camera');
                expect(prisma.verification_requests.create).not.toHaveBeenCalled();
            } finally {
                (global as any).fetch = origFetch;
                if (prevFlag === undefined) delete process.env.ENABLE_AI_VERIFICATION_IN_TESTS;
                else process.env.ENABLE_AI_VERIFICATION_IN_TESTS = prevFlag;
            }
        });
    });

    describe('GET /verification/status', () => {
        it('should return status', async () => {
            (prisma.verification_requests.findFirst as jest.Mock).mockResolvedValue({ status: 'PENDING' });
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({ is_verified: false });

            const res = await request(app).get('/verification/status');

            expect(res.status).toBe(200);
            expect(res.body.request.status).toBe('PENDING');
            expect(res.body.isVerified).toBe(false);
        });

        it('should NOT treat email-verified (users.is_verified=true) as ID-verified without an approved verification request', async () => {
            (prisma.verification_requests.findFirst as jest.Mock).mockResolvedValue(null);
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                is_verified: true,
                profiles: { metadata: {} }
            });

            const res = await request(app).get('/verification/status');

            expect(res.status).toBe(200);
            expect(res.body.isEmailVerified).toBe(true);
            expect(res.body.isVerified).toBe(false);
        });

        it('should return isVerified=true when an APPROVED verification request exists', async () => {
            (prisma.verification_requests.findFirst as jest.Mock).mockResolvedValue({ status: 'APPROVED' });
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                is_verified: true,
                profiles: { metadata: {} }
            });

            const res = await request(app).get('/verification/status');

            expect(res.status).toBe(200);
            expect(res.body.isVerified).toBe(true);
        });

        it('returns cleaned lastRejectionReason when last request was REJECTED', async () => {
            (prisma.verification_requests.findFirst as jest.Mock).mockResolvedValue({
                status: 'REJECTED',
                admin_notes: '[admin:12345678 • 2027-01-02T00:00:00.000Z] Selfie was too dark'
            });
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                is_verified: true,
                profiles: { metadata: {} }
            });

            const res = await request(app).get('/verification/status');

            expect(res.status).toBe(200);
            expect(res.body.isVerified).toBe(false);
            expect(res.body.lastRejectionReason).toBe('Selfie was too dark');
        });
    });

    describe('POST /verification/admin/:id/resolve', () => {
        it('should approve request, audit notes, and purge R2 selfie pointer', async () => {
            (prisma.verification_requests.findUnique as jest.Mock).mockResolvedValue({
                user_id: 'my-user-id',
                document_url: 'r2://verifications/my-user-id/doc_1.jpg'
            });
            (prisma.verification_requests.update as jest.Mock).mockResolvedValue({ user_id: 'my-user-id' });
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                avatar_url: 'https://cdn.example.org/p1.jpg',
                profiles: { photos: ['https://cdn.example.org/p1.jpg'], metadata: {} }
            });

            const res = await request(app).post('/verification/admin/v1/resolve').send({ status: 'APPROVED', notes: 'Ok' });

            expect(res.status).toBe(200);
            expect(prisma.verification_requests.update).toHaveBeenCalledWith(expect.objectContaining({
                data: expect.objectContaining({
                    status: 'APPROVED',
                    document_url: 'purged:approved',
                    admin_notes: expect.stringContaining('Ok')
                })
            }));
            expect(prisma.users.update).toHaveBeenCalled();
        });
    });
});

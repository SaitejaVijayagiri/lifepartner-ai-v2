import request from 'supertest';

const mockValidateProfilePhoto = jest.fn();
const mockUploadBase64ToR2 = jest.fn();

jest.mock('../src/prisma', () => ({
    prisma: {
        users: {
            findUnique: jest.fn(),
            findFirst: jest.fn(),
            update: jest.fn(),
        },
        profiles: {
            findUnique: jest.fn(),
            upsert: jest.fn(),
        },
        verification_requests: {
            findFirst: jest.fn().mockResolvedValue(null),
            findMany: jest.fn().mockResolvedValue([]),
        },
        $executeRaw: jest.fn().mockResolvedValue(1),
        $transaction: jest.fn((cb: any) => cb(require('../src/prisma').prisma)),
    }
}));

jest.mock('../src/middleware/auth', () => ({
    authenticateToken: (req: any, _res: any, next: any) => {
        req.user = { userId: 'upload-test-user' };
        next();
    },
    authenticateOptional: (req: any, _res: any, next: any) => {
        req.user = { userId: 'upload-test-user' };
        next();
    },
    requireAdmin: (_req: any, _res: any, next: any) => next(),
}));

jest.mock('../src/services/moderation', () => ({
    ModerationService: {
        validateProfilePhoto: (...args: any[]) => mockValidateProfilePhoto(...args),
    }
}));

jest.mock('../src/services/r2Storage', () => ({
    isR2Configured: () => true,
    uploadBase64ToR2: (...args: any[]) => mockUploadBase64ToR2(...args),
    uploadBufferToR2: jest.fn(),
    deleteFromR2: jest.fn(),
    getObjectFromR2: jest.fn(),
}));

jest.mock('../src/services/ai', () => ({
    AIService: jest.fn().mockImplementation(() => ({
        generateEmbedding: jest.fn().mockResolvedValue([]),
        parseUserPrompt: jest.fn().mockResolvedValue({ traits: {}, values: [] }),
    }))
}));

import { prisma } from '../src/prisma';
import { upload } from '../src/middleware/upload';

describe('Photo upload regression fixes', () => {
    let app: any;

    beforeAll(() => {
        app = require('../src/server').app;
    });

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.users.findUnique as jest.Mock).mockResolvedValue({
            id: 'upload-test-user',
            full_name: 'Test User',
            age: 26,
            gender: 'Male',
            avatar_url: 'https://pub-test.r2.dev/profiles/existing.jpg',
            is_premium: false,
            coins: 0,
            profiles: { metadata: { onboarding_completed: true }, raw_prompt: '', photos: ['https://pub-test.r2.dev/profiles/existing.jpg'] },
        });
        (prisma.users.update as jest.Mock).mockResolvedValue({ id: 'upload-test-user' });
        (prisma.profiles.upsert as jest.Mock).mockResolvedValue({ id: 'prof-1' });
        (prisma.profiles.findUnique as jest.Mock).mockResolvedValue({ metadata: { onboarding_completed: true } });
    });

    it('CORS preflight on POST /profile/stories allows Idempotency-Key header', async () => {
        const res = await request(app)
            .options('/profile/stories')
            .set('Origin', 'https://lifepartnerai.in')
            .set('Access-Control-Request-Method', 'POST')
            .set('Access-Control-Request-Headers', 'authorization,idempotency-key');

        expect(res.status).toBe(204);
        expect(res.headers['access-control-allow-origin']).toBe('https://lifepartnerai.in');
        expect(String(res.headers['access-control-allow-headers'] || '').toLowerCase()).toContain('idempotency-key');
    });

    it('upload middleware accepts mobile formats (.heic, .avif, .mov, extensionless blob) and rejects .svg', () => {
        const fileFilter = (upload as any).fileFilter as Function;
        const check = (originalname: string, mimetype: string) =>
            new Promise<{ ok: boolean; err?: string }>((resolve) => {
                fileFilter({}, { originalname, mimetype }, (err: any, ok: boolean) => {
                    resolve({ ok: Boolean(ok), err: err?.message });
                });
            });

        return Promise.all([
            check('IMG_1234.HEIC', 'image/heic'),
            check('photo.avif', 'image/avif'),
            check('clip.MOV', 'video/quicktime'),
            check('blob', 'image/jpeg'),
            check('evil.svg', 'image/svg+xml'),
            check('disguised.mp4', 'image/jpeg'),
        ]).then(([heic, avif, mov, blob, svg, mismatch]) => {
            expect(heic.ok).toBe(true);
            expect(avif.ok).toBe(true);
            expect(mov.ok).toBe(true);
            expect(blob.ok).toBe(true);
            expect(svg.ok).toBe(false);
            expect(mismatch.ok).toBe(false);
        });
    });

    it('PUT /profile/me reports rejectedPhotos when a photo is skipped in multi-photo upload', async () => {
        const badPhoto = 'data:image/jpeg;base64,' + 'A'.repeat(200);
        const goodPhoto = 'data:image/png;base64,' + 'B'.repeat(200);

        mockValidateProfilePhoto
            .mockResolvedValueOnce({ isValid: false, isProhibited: false, reason: 'Primary profile photo must show a clear human face.' })
            .mockResolvedValueOnce({ isValid: true, isProhibited: false });

        mockUploadBase64ToR2.mockResolvedValue('https://pub-test.r2.dev/profiles/upload-test-user/good.png');

        const res = await request(app)
            .put('/profile/me')
            .send({
                name: 'Test User',
                photos: [badPhoto, goodPhoto],
            });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.rejectedPhotos).toEqual([
            { index: 0, reason: 'Primary profile photo must show a clear human face.', isProhibited: false },
        ]);
        expect(res.body.message).toMatch(/1 photo was skipped/i);
        // Ensure PNG upload used .png key rather than hardcoded .jpg
        expect(mockUploadBase64ToR2).toHaveBeenCalledWith(
            goodPhoto,
            expect.stringMatching(/^profiles\/upload-test-user\/photo_.*\.png$/),
            true
        );
    });

    it('GET /photo/r2/verifications/* blocks private verification assets with 403', async () => {
        const res = await request(app).get('/photo/r2/verifications/user-1/selfie.jpg');
        expect(res.status).toBe(403);
    });

    it('PUT /profile/me returns 400 when all submitted photos are rejected', async () => {
        const bad1 = 'data:image/jpeg;base64,' + 'A'.repeat(200);
        const bad2 = 'data:image/jpeg;base64,' + 'B'.repeat(200);

        mockValidateProfilePhoto
            .mockResolvedValueOnce({ isValid: false, isProhibited: true, reason: 'Prohibited content detected.' })
            .mockResolvedValueOnce({ isValid: false, isProhibited: true, reason: 'Prohibited content detected.' });

        const res = await request(app)
            .put('/profile/me')
            .send({
                name: 'Test User',
                photos: [bad1, bad2],
            });

        expect(res.status).toBe(400);
        expect(res.body.error).toMatch(/prohibited content/i);
    });
});

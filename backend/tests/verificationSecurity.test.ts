import request from 'supertest';

const mockResolvePrivateR2Url = jest.fn(async (urlOrKey: string, ttl: number) => `https://signed.example.r2/${ttl}/${encodeURIComponent(urlOrKey)}`);
const mockUploadBase64ToR2PrivateKey = jest.fn(async (_b64: string, key: string) => `r2://${key}`);

jest.mock('../src/prisma', () => ({
    prisma: {
        verification_requests: {
            findFirst: jest.fn(),
            create: jest.fn(),
            findMany: jest.fn(),
            update: jest.fn(),
        },
        users: {
            findUnique: jest.fn(),
            update: jest.fn(),
        },
        profiles: {
            findUnique: jest.fn(),
            upsert: jest.fn(),
        },
        $transaction: jest.fn((cb: any) => cb(require('../src/prisma').prisma)),
    }
}));

jest.mock('../src/middleware/auth', () => ({
    authenticateToken: (req: any, _res: any, next: any) => {
        req.user = { userId: 'admin-1', id: 'admin-1' };
        next();
    },
    authenticateOptional: (req: any, _res: any, next: any) => {
        req.user = { userId: 'admin-1', id: 'admin-1' };
        next();
    },
    requireAdmin: (_req: any, _res: any, next: any) => next(),
}));

jest.mock('../src/middleware/adminAuth', () => ({
    adminAuth: (_req: any, _res: any, next: any) => next(),
}));

jest.mock('../src/services/r2Storage', () => {
    const actual = jest.requireActual('../src/services/r2Storage');
    return {
        ...actual,
        isR2Configured: () => true,
        resolvePrivateR2Url: (...args: any[]) => (mockResolvePrivateR2Url as any)(...args),
        uploadBase64ToR2PrivateKey: (...args: any[]) => (mockUploadBase64ToR2PrivateKey as any)(...args),
    };
});

import { prisma } from '../src/prisma';
import { extractR2PrivateKey, getPrivateBucketName } from '../src/services/r2Storage';

describe('Verification R2 Security', () => {
    let app: any;

    beforeAll(() => {
        app = require('../src/server').app;
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('extractR2PrivateKey handles valid private keys/URLs and rejects unsafe or public ones', () => {
        expect(extractR2PrivateKey('r2://verifications/u1/doc_1.jpg')).toBe('verifications/u1/doc_1.jpg');
        expect(extractR2PrivateKey('verifications/u1/doc_2.png')).toBe('verifications/u1/doc_2.png');
        expect(extractR2PrivateKey('https://pub-abc.r2.dev/verifications/u1/doc_3.jpg')).toBe('verifications/u1/doc_3.jpg');
        expect(extractR2PrivateKey('https://acct.r2.cloudflarestorage.com/mybucket/verifications/u1/doc_4.jpg?X-Amz-Expires=86400')).toBe('verifications/u1/doc_4.jpg');
        expect(extractR2PrivateKey('chat/u1/img.webp')).toBe('chat/u1/img.webp');

        // Reject unsafe traversal, public prefixes, and non-R2 URLs
        expect(extractR2PrivateKey('r2://verifications/../profiles/u1/a.jpg')).toBeNull();
        expect(extractR2PrivateKey('r2://profiles/u1/public.jpg')).toBeNull();
        expect(extractR2PrivateKey('https://pub-abc.r2.dev/profiles/u1/public.jpg')).toBeNull();
        expect(extractR2PrivateKey('data:image/jpeg;base64,abc')).toBeNull();
        expect(extractR2PrivateKey('https://evil.example.com/verifications/u1/doc.jpg')).toBeNull();
    });

    it('getPrivateBucketName prefers R2_PRIVATE_BUCKET_NAME and falls back to R2_BUCKET_NAME', () => {
        const prevPub = process.env.R2_BUCKET_NAME;
        const prevPriv = process.env.R2_PRIVATE_BUCKET_NAME;
        try {
            process.env.R2_BUCKET_NAME = 'lifepartner-media';
            delete process.env.R2_PRIVATE_BUCKET_NAME;
            expect(getPrivateBucketName()).toBe('lifepartner-media');

            process.env.R2_PRIVATE_BUCKET_NAME = 'lifepartner-private';
            expect(getPrivateBucketName()).toBe('lifepartner-private');
        } finally {
            if (prevPub === undefined) delete process.env.R2_BUCKET_NAME; else process.env.R2_BUCKET_NAME = prevPub;
            if (prevPriv === undefined) delete process.env.R2_PRIVATE_BUCKET_NAME; else process.env.R2_PRIVATE_BUCKET_NAME = prevPriv;
        }
    });

    it('GET /verification/admin/pending re-signs private URLs with 15-min TTL and disables caching', async () => {
        (prisma.verification_requests.findMany as jest.Mock).mockResolvedValue([
            {
                id: 'vr-1',
                user_id: 'u1',
                status: 'PENDING',
                document_url: 'r2://verifications/u1/doc_1.jpg',
                users: { full_name: 'Alice', email: 'alice@example.com', avatar_url: 'https://pub.r2.dev/profiles/u1/a.jpg' },
            },
        ]);

        const res = await request(app).get('/verification/admin/pending');

        expect(res.status).toBe(200);
        expect(res.headers['cache-control']).toBe('no-store, private');
        expect(res.headers['pragma']).toBe('no-cache');
        expect(mockResolvePrivateR2Url).toHaveBeenCalledWith('r2://verifications/u1/doc_1.jpg', 900);
        expect(res.body[0].document_url).toContain('https://signed.example.r2/900/');
    });
});

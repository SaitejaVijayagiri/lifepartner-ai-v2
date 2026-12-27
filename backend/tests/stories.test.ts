import request from 'supertest';

jest.mock('../src/prisma', () => ({
    prisma: {
        users: {
            findUnique: jest.fn(),
            findMany: jest.fn(),
            findFirst: jest.fn().mockResolvedValue(null),
            update: jest.fn(),
        },
        profiles: {
            findUnique: jest.fn(),
            upsert: jest.fn(),
            update: jest.fn(),
        },
        interactions: {
            count: jest.fn().mockResolvedValue(0),
            upsert: jest.fn(),
            findMany: jest.fn().mockResolvedValue([]),
            findFirst: jest.fn().mockResolvedValue(null),
            findUnique: jest.fn().mockResolvedValue(null),
        },
        notifications: {
            create: jest.fn().mockResolvedValue({ id: 'notif-1' }),
        },
        matches: {
            findMany: jest.fn().mockResolvedValue([]),
            findFirst: jest.fn().mockResolvedValue(null),
            findUnique: jest.fn().mockResolvedValue(null),
        },
        blocks: {
            findMany: jest.fn().mockResolvedValue([]),
            findFirst: jest.fn().mockResolvedValue(null),
        },
        verification_requests: {
            findFirst: jest.fn().mockResolvedValue(null),
            findMany: jest.fn().mockResolvedValue([]),
        },
    }
}));

jest.mock('../src/middleware/auth', () => ({
    authenticateToken: (req: any, _res: any, next: any) => {
        req.user = { userId: 'viewer-1' };
        next();
    },
    authenticateOptional: (req: any, _res: any, next: any) => {
        req.user = { userId: 'viewer-1' };
        next();
    },
    requireAdmin: (_req: any, _res: any, next: any) => next()
}));

jest.mock('../src/services/r2Storage', () => ({
    uploadBufferToR2: jest.fn(async (_buf: Buffer, key: string) => ({
        url: `https://r2.example.com/${key}`,
        key
    })),
    deleteFromR2: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../src/services/notification', () => ({
    NotificationService: {
        getInstance: () => ({
            sendToUser: jest.fn().mockResolvedValue(undefined),
        }),
        sendToUser: jest.fn().mockResolvedValue(undefined),
    }
}));

import { prisma } from '../src/prisma';
import { getIO } from '../src/socket';
import { uploadBufferToR2 } from '../src/services/r2Storage';
import { mergeStoriesHelper } from '../src/utils/story';

let app: any;

describe('Stories & Highlights Routes', () => {
    const TARGET_ID = '22222222-2222-4222-8222-222222222222';
    const nowIso = new Date().toISOString();
    const expiredIso = new Date(Date.now() - 48 * 3600 * 1000).toISOString();

    beforeAll(() => {
        app = require('../src/server').app;
    });

    beforeEach(() => {
        jest.clearAllMocks();
        (prisma.blocks.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.blocks.findMany as jest.Mock).mockResolvedValue([]);
        (prisma.interactions.findMany as jest.Mock).mockResolvedValue([]);
        (prisma.interactions.findUnique as jest.Mock).mockResolvedValue(null);
        (prisma.interactions.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.matches.findUnique as jest.Mock).mockResolvedValue(null);
    });

    it('GET /profile/stories/feed excludes muted users and connections-only stories for unconnected viewers', async () => {
        (prisma.users.findUnique as jest.Mock).mockResolvedValueOnce({
            id: 'viewer-1',
            gender: 'Male',
            profiles: { metadata: { muted_users: ['muted-user'] } }
        });

        (prisma.users.findMany as jest.Mock).mockResolvedValueOnce([
            {
                id: 'muted-user',
                full_name: 'Muted User',
                avatar_url: 'https://cdn.example.com/muted.jpg',
                profiles: {
                    metadata: {},
                    stories: [{ id: 's-muted', url: 'https://cdn.example.com/m.jpg', type: 'image', createdAt: nowIso }]
                }
            },
            {
                id: 'unconnected-close-only',
                full_name: 'Private User',
                avatar_url: 'https://cdn.example.com/p.jpg',
                profiles: {
                    metadata: {},
                    stories: [{ id: 's-conn', url: 'https://cdn.example.com/c.jpg', type: 'image', audience: 'connections', createdAt: nowIso }]
                }
            },
            {
                id: 'public-user',
                full_name: 'Asha Sharma',
                avatar_url: 'https://cdn.example.com/asha.jpg',
                profiles: {
                    metadata: {},
                    stories: [
                        { id: 's-pub', url: 'https://cdn.example.com/pub.jpg', type: 'image', audience: 'all', createdAt: nowIso },
                        { id: 's-secret', url: 'https://cdn.example.com/sec.jpg', type: 'image', audience: 'connections', createdAt: nowIso }
                    ]
                }
            }
        ]);

        const res = await request(app).get('/profile/stories/feed');
        expect(res.status).toBe(200);
        expect(res.body.feed).toHaveLength(1);
        expect(res.body.feed[0].id).toBe('public-user');
        expect(res.body.feed[0].stories.map((s: any) => s.id)).toEqual(['s-pub']);
    });

    it('GET /profile/:id hides connections-only stories from non-connected viewers and shows them to connections', async () => {
        const targetRecord = {
            id: TARGET_ID,
            full_name: 'Priya',
            gender: 'Female',
            avatar_url: 'https://cdn.example.com/priya.jpg',
            _count: { matches_matches_user_b_idTousers: 0 },
            profiles: {
                metadata: {},
                photos: ['https://cdn.example.com/priya.jpg'],
                stories: [
                    { id: 'pub-1', url: 'https://cdn.example.com/1.jpg', type: 'image', audience: 'all', createdAt: nowIso },
                    { id: 'conn-1', url: 'https://cdn.example.com/2.jpg', type: 'image', audience: 'connections', createdAt: nowIso }
                ]
            }
        };
        const viewerRecord = {
            id: 'viewer-1',
            full_name: 'Viewer',
            is_premium: false,
            profiles: { metadata: {} }
        };

        (prisma.users.findUnique as jest.Mock).mockImplementation(({ where }: any) => {
            if (where?.id === TARGET_ID) return Promise.resolve(targetRecord);
            if (where?.id === 'viewer-1') return Promise.resolve(viewerRecord);
            return Promise.resolve(null);
        });

        // Non-connected call
        const nonConnRes = await request(app).get(`/profile/${TARGET_ID}`);
        expect(nonConnRes.status).toBe(200);
        expect(nonConnRes.body.stories.map((s: any) => s.id)).toEqual(['pub-1']);

        // Connected call
        (prisma.interactions.findFirst as jest.Mock).mockResolvedValue({ status: 'ACCEPTED' });
        (prisma.interactions.findMany as jest.Mock).mockResolvedValue([
            { from_user_id: 'viewer-1', to_user_id: TARGET_ID, type: 'REQUEST', status: 'ACCEPTED' }
        ]);
        (prisma.interactions.findUnique as jest.Mock).mockResolvedValue({ status: 'ACCEPTED' });

        const connRes = await request(app).get(`/profile/${TARGET_ID}`);
        expect(connRes.status).toBe(200);
        expect(connRes.body.stories.map((s: any) => s.id)).toEqual(['pub-1', 'conn-1']);
    });

    it('GET /profile/stories/archive returns archived and expired stories for owner', async () => {
        (prisma.profiles.findUnique as jest.Mock).mockResolvedValueOnce({
            user_id: 'viewer-1',
            stories: [
                { id: 'old-expired', url: 'https://cdn.example.com/old.jpg', type: 'image', createdAt: expiredIso }
            ],
            metadata: {
                storyArchive: [
                    { id: 'arch-1', url: 'https://cdn.example.com/arch.jpg', type: 'image', createdAt: expiredIso }
                ]
            }
        });

        const res = await request(app).get('/profile/stories/archive');
        expect(res.status).toBe(200);
        expect(res.body.archive.map((s: any) => s.id)).toEqual(['arch-1', 'old-expired']);
    });

    it('POST /profile/stories/:targetUserId/:storyId/view tracks view without creating noisy notification rows', async () => {
        (prisma.users.findUnique as jest.Mock).mockImplementation(({ where }: any) => {
            if (where?.id === 'viewer-1') {
                return Promise.resolve({ id: 'viewer-1', full_name: 'Rahul', avatar_url: 'https://cdn.example.com/r.jpg', profiles: { metadata: {} } });
            }
            if (where?.id === TARGET_ID) {
                return Promise.resolve({
                    id: TARGET_ID,
                    is_banned: false,
                    is_deactivated: false,
                    profiles: {
                        user_id: TARGET_ID,
                        metadata: {},
                        stories: [{ id: 'story-9', url: 'https://cdn.example.com/9.jpg', type: 'image', createdAt: nowIso, views: [] }]
                    }
                });
            }
            return Promise.resolve(null);
        });
        (prisma.profiles.update as jest.Mock).mockResolvedValueOnce({});

        const res = await request(app).post(`/profile/stories/${TARGET_ID}/story-9/view`);
        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(prisma.profiles.update).toHaveBeenCalledTimes(1);
        expect(prisma.notifications.create).not.toHaveBeenCalled();
        expect(getIO().to).toHaveBeenCalledWith(TARGET_ID);
    });

    it('POST /profile/stories/:targetUserId/:storyId/sticker-response saves Q&A answer and slider vote', async () => {
        const storyObj: any = {
            id: 'story-q',
            url: 'https://cdn.example.com/q.jpg',
            type: 'image',
            createdAt: nowIso,
            stickerResponses: [
                { id: 'old-vote', stickerId: 'slider-1', stickerType: 'slider', userId: 'viewer-1', value: '50' }
            ]
        };

        (prisma.users.findUnique as jest.Mock).mockImplementation(({ where }: any) => {
            if (where?.id === 'viewer-1') {
                return Promise.resolve({ id: 'viewer-1', full_name: 'Rahul', avatar_url: 'https://cdn.example.com/r.jpg', profiles: { metadata: {} } });
            }
            if (where?.id === TARGET_ID) {
                return Promise.resolve({
                    id: TARGET_ID,
                    is_banned: false,
                    is_deactivated: false,
                    profiles: { user_id: TARGET_ID, metadata: {}, stories: [storyObj] }
                });
            }
            return Promise.resolve(null);
        });
        (prisma.profiles.update as jest.Mock).mockResolvedValueOnce({});

        const res = await request(app)
            .post(`/profile/stories/${TARGET_ID}/story-q/sticker-response`)
            .send({ stickerId: 'slider-1', stickerType: 'slider', value: '90' });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.response.value).toBe('90');
        expect(storyObj.stickerResponses).toHaveLength(1);
        expect(prisma.notifications.create).toHaveBeenCalledTimes(1);
    });

    it('POST /profile/stories/:storyId/highlight pins an archived story with a custom title', async () => {
        (prisma.profiles.findUnique as jest.Mock).mockResolvedValueOnce({
            user_id: 'viewer-1',
            stories: [],
            metadata: {
                storyArchive: [
                    { id: 'arch-pin', url: 'https://cdn.example.com/pin.jpg', type: 'image', createdAt: expiredIso }
                ]
            }
        });
        (prisma.profiles.update as jest.Mock).mockResolvedValueOnce({});

        const res = await request(app)
            .post('/profile/stories/arch-pin/highlight')
            .send({ title: 'Goa Trip' });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.isHighlight).toBe(true);
        expect(res.body.highlightTitle).toBe('Goa Trip');
        expect(prisma.profiles.update).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    stories: expect.arrayContaining([
                        expect.objectContaining({ id: 'arch-pin', isHighlight: true, highlightTitle: 'Goa Trip' })
                    ])
                })
            })
        );
    });

    it('mergeStoriesHelper deduplicates stories sharing the same publicId or url even with different ids', () => {
        const merged = mergeStoriesHelper(
            [{ id: 'new-id', publicId: 'stories/u/same.jpg', url: 'https://r2.example.com/stories/u/same.jpg', type: 'image', createdAt: nowIso }],
            [
                { id: 'old-id', publicId: 'stories/u/same.jpg', url: 'https://r2.example.com/stories/u/same.jpg', type: 'image', createdAt: nowIso },
                { id: 'other-id', url: 'https://r2.example.com/stories/u/unique.jpg', type: 'image', createdAt: nowIso },
                { id: 'dup-url-id', url: 'https://r2.example.com/stories/u/unique.jpg?v=2', type: 'image', createdAt: nowIso }
            ],
            false
        );

        expect(merged).toHaveLength(2);
        expect(merged.map((s: any) => s.id)).toEqual(expect.arrayContaining(['new-id', 'other-id']));
    });

    it('POST /profile/stories deduplicates retries by Idempotency-Key and identical content hash within 10m', async () => {
        let savedStories: any[] = [];
        let savedMeta: any = {};

        (prisma.users.findUnique as jest.Mock).mockImplementation(() => Promise.resolve({
            id: 'viewer-1',
            full_name: 'Viewer',
            avatar_url: 'https://cdn.example.com/v.jpg',
            profiles: { stories: savedStories, metadata: savedMeta }
        }));
        (prisma.profiles.upsert as jest.Mock).mockImplementation(({ update }: any) => {
            savedStories = update.stories;
            savedMeta = update.metadata;
            return Promise.resolve({ user_id: 'viewer-1', stories: savedStories, metadata: savedMeta });
        });

        const imgBuf = Buffer.from('fake-jpeg-story-bytes-123456');

        // 1. First upload succeeds and persists
        const first = await request(app)
            .post('/profile/stories')
            .set('Idempotency-Key', 'idem-key-1')
            .field('audience', 'all')
            .attach('media', imgBuf, { filename: 'moment.jpg', contentType: 'image/jpeg' });
        expect(first.status).toBe(200);
        expect(first.body.duplicate).toBe(false);
        expect(savedStories).toHaveLength(1);
        expect(uploadBufferToR2).toHaveBeenCalledTimes(1);

        // 2. Retry with same Idempotency-Key returns duplicate without uploading again
        const retryByKey = await request(app)
            .post('/profile/stories')
            .set('Idempotency-Key', 'idem-key-1')
            .field('audience', 'all')
            .attach('media', imgBuf, { filename: 'moment.jpg', contentType: 'image/jpeg' });
        expect(retryByKey.status).toBe(200);
        expect(retryByKey.body.duplicate).toBe(true);
        expect(retryByKey.body.story.id).toBe(first.body.story.id);
        expect(savedStories).toHaveLength(1);
        expect(uploadBufferToR2).toHaveBeenCalledTimes(1);

        // 3. Same image + same audience/overlays without Idempotency-Key returns duplicate
        const retryByHash = await request(app)
            .post('/profile/stories')
            .field('audience', 'all')
            .attach('media', imgBuf, { filename: 'moment.jpg', contentType: 'image/jpeg' });
        expect(retryByHash.status).toBe(200);
        expect(retryByHash.body.duplicate).toBe(true);
        expect(savedStories).toHaveLength(1);
        expect(uploadBufferToR2).toHaveBeenCalledTimes(1);

        // 4. Same image posted to a different audience is allowed
        const diffAudience = await request(app)
            .post('/profile/stories')
            .field('audience', 'connections')
            .attach('media', imgBuf, { filename: 'moment.jpg', contentType: 'image/jpeg' });
        expect(diffAudience.status).toBe(200);
        expect(diffAudience.body.duplicate).toBe(false);
        expect(savedStories).toHaveLength(2);
        expect(uploadBufferToR2).toHaveBeenCalledTimes(2);
    });

    it('POST /profile/stories serializes simultaneous double-POST requests per user', async () => {
        let savedStories: any[] = [];
        let savedMeta: any = {};

        (prisma.users.findUnique as jest.Mock).mockImplementation(() => Promise.resolve({
            id: 'viewer-1',
            full_name: 'Viewer',
            avatar_url: 'https://cdn.example.com/v.jpg',
            profiles: { stories: savedStories, metadata: savedMeta }
        }));
        (prisma.profiles.upsert as jest.Mock).mockImplementation(({ update }: any) => {
            savedStories = update.stories;
            savedMeta = update.metadata;
            return Promise.resolve({ user_id: 'viewer-1', stories: savedStories, metadata: savedMeta });
        });

        const imgBuf = Buffer.from('simultaneous-double-tap-bytes');

        const [r1, r2] = await Promise.all([
            request(app)
                .post('/profile/stories')
                .field('audience', 'all')
                .attach('media', imgBuf, { filename: 'double.jpg', contentType: 'image/jpeg' }),
            request(app)
                .post('/profile/stories')
                .field('audience', 'all')
                .attach('media', imgBuf, { filename: 'double.jpg', contentType: 'image/jpeg' }),
        ]);

        expect(r1.status).toBe(200);
        expect(r2.status).toBe(200);
        expect([r1.body.duplicate, r2.body.duplicate].sort()).toEqual([false, true]);
        expect(savedStories).toHaveLength(1);
        expect(uploadBufferToR2).toHaveBeenCalledTimes(1);
    });

    it('POST /profile/stories deduplicates slightly re-cropped reposts sharing the same sourceHash within 5m', async () => {
        let savedStories: any[] = [];
        let savedMeta: any = {};

        (prisma.users.findUnique as jest.Mock).mockImplementation(() => Promise.resolve({
            id: 'viewer-1',
            full_name: 'Viewer',
            avatar_url: 'https://cdn.example.com/v.jpg',
            profiles: { stories: savedStories, metadata: savedMeta }
        }));
        (prisma.profiles.upsert as jest.Mock).mockImplementation(({ update }: any) => {
            savedStories = update.stories;
            savedMeta = update.metadata;
            return Promise.resolve({ user_id: 'viewer-1', stories: savedStories, metadata: savedMeta });
        });

        const sharedSourceHash = 'a'.repeat(64);
        const cropA = Buffer.from('cropped-jpeg-variant-a');
        const cropB = Buffer.from('cropped-jpeg-variant-b');

        const first = await request(app)
            .post('/profile/stories')
            .field('audience', 'all')
            .field('sourceHash', sharedSourceHash)
            .attach('media', cropA, { filename: 'cropA.jpg', contentType: 'image/jpeg' });
        expect(first.status).toBe(200);
        expect(first.body.duplicate).toBe(false);
        expect(savedStories).toHaveLength(1);
        expect(uploadBufferToR2).toHaveBeenCalledTimes(1);

        const recropDup = await request(app)
            .post('/profile/stories')
            .field('audience', 'all')
            .field('sourceHash', sharedSourceHash)
            .attach('media', cropB, { filename: 'cropB.jpg', contentType: 'image/jpeg' });
        expect(recropDup.status).toBe(200);
        expect(recropDup.body.duplicate).toBe(true);
        expect(recropDup.body.story.id).toBe(first.body.story.id);
        expect(savedStories).toHaveLength(1);
        expect(uploadBufferToR2).toHaveBeenCalledTimes(1);
    });
});

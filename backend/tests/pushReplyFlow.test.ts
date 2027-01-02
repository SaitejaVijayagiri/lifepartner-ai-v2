import request from 'supertest';

const mockSendEachForMulticast = jest.fn();
const mockAdminSend = jest.fn();

jest.mock('firebase-admin', () => ({
    apps: ['mock-app'],
    initializeApp: jest.fn(),
    credential: { cert: jest.fn() },
    messaging: jest.fn(() => ({
        sendEachForMulticast: mockSendEachForMulticast,
        send: mockAdminSend,
    })),
}));

const mockWebPushSend = jest.fn().mockResolvedValue(0);
const mockWebPushReady = jest.fn().mockReturnValue(false);
jest.mock('../src/services/WebPushService', () => ({
    WebPushService: {
        getInstance: jest.fn(() => ({
            isReady: mockWebPushReady,
            sendToUser: mockWebPushSend,
        })),
    },
}));

const mockOneSignalSend = jest.fn().mockResolvedValue(true);
const mockOneSignalReady = jest.fn().mockReturnValue(true);
jest.mock('../src/services/OneSignalService', () => ({
    OneSignalService: {
        getInstance: jest.fn(() => ({
            isReady: mockOneSignalReady,
            sendToUser: mockOneSignalSend,
        })),
    },
}));

const mockIsUserActiveInChatAsync = jest.fn().mockResolvedValue(false);
jest.mock('../src/socket', () => {
    const mockEmit = jest.fn();
    const mockTo = jest.fn().mockReturnValue({ emit: mockEmit });
    const mockIO = {
        to: mockTo,
        emit: mockEmit,
        sockets: { adapter: { rooms: { get: jest.fn() } } },
    };
    return {
        initSocket: jest.fn().mockReturnValue(mockIO),
        getIO: jest.fn().mockReturnValue(mockIO),
        isUserOnline: jest.fn().mockReturnValue(false),
        isUserActiveInChatAsync: mockIsUserActiveInChatAsync,
        isUserActiveInChat: jest.fn().mockReturnValue(false),
    };
});

jest.mock('../src/prisma', () => ({
    prisma: {
        users: {
            findUnique: jest.fn(),
            findMany: jest.fn(),
            findFirst: jest.fn().mockResolvedValue(null),
            update: jest.fn(),
        },
        profiles: {
            findUnique: jest.fn().mockResolvedValue({ metadata: {} }),
        },
        device_tokens: {
            findMany: jest.fn().mockResolvedValue([]),
            deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        },
        interactions: {
            findFirst: jest.fn().mockResolvedValue(null),
            findMany: jest.fn().mockResolvedValue([]),
            findUnique: jest.fn().mockResolvedValue(null),
            count: jest.fn().mockResolvedValue(0),
            upsert: jest.fn().mockResolvedValue({ id: 'int-1' }),
            update: jest.fn().mockResolvedValue({ id: 'int-1' }),
        },
        notifications: {
            create: jest.fn().mockResolvedValue({ id: 'notif-1' }),
        },
        messages: {
            findMany: jest.fn().mockResolvedValue([]),
            findFirst: jest.fn().mockResolvedValue(null),
            findUnique: jest.fn().mockResolvedValue(null),
            create: jest.fn(),
        },
        blocks: {
            findFirst: jest.fn().mockResolvedValue(null),
        },
        matches: {
            findFirst: jest.fn().mockResolvedValue(null),
        },
        reports: {
            create: jest.fn().mockResolvedValue({ id: 'rep-1' }),
        },
    },
}));

jest.mock('../src/middleware/auth', () => ({
    authenticateToken: (req: any, _res: any, next: any) => {
        req.user = { userId: 'my-user-id', id: 'my-user-id' };
        next();
    },
    authenticateOptional: (req: any, _res: any, next: any) => {
        req.user = { userId: 'my-user-id', id: 'my-user-id' };
        next();
    },
    requireAdmin: (_req: any, _res: any, next: any) => next(),
}));

import { prisma } from '../src/prisma';
import { NotificationService } from '../src/services/notification';

let app: any;

describe('Push Notifications & Message Reply Flow', () => {
    beforeAll(() => {
        const mod = require('../src/server');
        app = mod.app;
    });

    beforeEach(() => {
        jest.clearAllMocks();
        mockSendEachForMulticast.mockResolvedValue({ successCount: 0, failureCount: 0, responses: [] });
        mockWebPushReady.mockReturnValue(false);
        mockWebPushSend.mockResolvedValue(0);
        mockOneSignalReady.mockReturnValue(true);
        mockOneSignalSend.mockResolvedValue(true);
        mockIsUserActiveInChatAsync.mockResolvedValue(false);
        (prisma.profiles.findUnique as jest.Mock).mockResolvedValue({ metadata: {} });
        (prisma.device_tokens.findMany as jest.Mock).mockResolvedValue([]);
        (prisma.device_tokens.deleteMany as jest.Mock).mockResolvedValue({ count: 0 });
        (prisma.blocks.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.interactions.findFirst as jest.Mock).mockResolvedValue(null);
        (prisma.notifications.create as jest.Mock).mockResolvedValue({ id: 'notif-1' });
    });

    describe('NotificationService FCM -> OneSignal fallback & Legacy Web FCM', () => {
        it('falls back to OneSignal when Android FCM fails for all tokens and cleans stale tokens', async () => {
            (prisma.device_tokens.findMany as jest.Mock).mockResolvedValue([
                { token: 'android-fcm-token-long-enough-12345', platform: 'android' },
                { token: 'onesignal-sub-id-123', platform: 'onesignal' },
            ]);
            mockSendEachForMulticast.mockResolvedValueOnce({
                successCount: 0,
                failureCount: 1,
                responses: [
                    {
                        success: false,
                        error: { code: 'messaging/registration-token-not-registered' },
                    },
                ],
            });

            await NotificationService.getInstance().sendToUser('recipient-1', 'Aarav', 'Hey there!', {
                type: 'message',
                senderId: 'sender-1',
                senderName: 'Aarav',
                messageId: 'msg-1',
            });

            expect(prisma.device_tokens.deleteMany).toHaveBeenCalledWith({
                where: { token: { in: ['android-fcm-token-long-enough-12345'] } },
            });
            expect(mockOneSignalSend).toHaveBeenCalledWith(
                'recipient-1',
                'Aarav',
                'Hey there!',
                expect.objectContaining({
                    senderId: 'sender-1',
                    connId: 'sender-1',
                    messageId: 'msg-1',
                })
            );
        });

        it('does not trigger OneSignal duplicate push when Android FCM succeeds', async () => {
            (prisma.device_tokens.findMany as jest.Mock).mockResolvedValue([
                { token: 'android-fcm-token-valid-123456', platform: 'android' },
                { token: 'onesignal-sub-id-123', platform: 'onesignal' },
            ]);
            mockSendEachForMulticast.mockResolvedValueOnce({
                successCount: 1,
                failureCount: 0,
                responses: [{ success: true }],
            });

            await NotificationService.getInstance().sendToUser('recipient-2', 'Meera', 'Hello!', {
                type: 'message',
                senderId: 'sender-2',
                messageId: 'msg-2',
            });

            expect(mockOneSignalSend).not.toHaveBeenCalled();
        });

        it('sends legacy web FCM tokens as data-only so firebase-messaging-sw renders custom actions', async () => {
            (prisma.device_tokens.findMany as jest.Mock).mockResolvedValue([
                { token: 'legacy-web-fcm-token-1234567890', platform: 'web' },
            ]);
            mockSendEachForMulticast.mockResolvedValueOnce({
                successCount: 1,
                failureCount: 0,
                responses: [{ success: true }],
            });

            await NotificationService.getInstance().sendToUser('recipient-3', 'Rohan', 'How are you?', {
                type: 'message',
                senderId: 'sender-3',
                senderName: 'Rohan',
                messageId: 'msg-3',
            });

            expect(mockSendEachForMulticast).toHaveBeenCalledTimes(1);
            const sentPayload = mockSendEachForMulticast.mock.calls[0][0];
            expect(sentPayload.notification).toBeUndefined();
            expect(sentPayload.data.type).toBe('message');
            expect(sentPayload.data.connId).toBe('sender-3');
            expect(JSON.parse(sentPayload.data.actions)).toEqual(
                expect.arrayContaining([
                    expect.objectContaining({ action: 'like_message' }),
                    expect.objectContaining({ action: 'reply_to_message' }),
                ])
            );
        });
    });

    describe('Direct Message (/interactions/direct) Push Metadata & Suppression', () => {
        it('sends complete WhatsApp push metadata (senderId, connId, messageId, senderPhoto) when recipient is not viewing chat', async () => {
            const sendSpy = jest.spyOn(NotificationService.getInstance(), 'sendToUser').mockResolvedValue(undefined as any);
            (prisma.users.findUnique as jest.Mock)
                .mockResolvedValueOnce({ id: 'target-user', is_banned: false, is_deactivated: false })
                .mockResolvedValueOnce({
                    full_name: 'Vikram Sharma',
                    is_premium: true,
                    free_direct_messages: 5,
                    avatar_url: 'https://cdn.example.com/vikram.jpg',
                    gender: 'Male',
                    profiles: { metadata: {} },
                });
            (prisma.interactions.findFirst as jest.Mock).mockResolvedValue({ status: 'connected' });
            (prisma.messages.create as jest.Mock).mockResolvedValue({
                id: 'dm-msg-99',
                sender_id: 'my-user-id',
                receiver_id: 'target-user',
                content: 'Hi! Loved your travel prompt',
                created_at: new Date(),
            });

            const res = await request(app).post('/interactions/direct').send({
                toUserId: 'target-user',
                text: 'Hi! Loved your travel prompt',
            });

            expect(res.status).toBe(200);
            expect(sendSpy).toHaveBeenCalledWith(
                'target-user',
                'New Direct Message! 💌',
                expect.stringContaining('Vikram Sharma'),
                expect.objectContaining({
                    type: 'chat',
                    senderId: 'my-user-id',
                    connId: 'my-user-id',
                    messageId: 'dm-msg-99',
                    senderName: 'Vikram',
                    senderPhoto: 'https://cdn.example.com/vikram.jpg',
                    url: expect.stringContaining('chatId=my-user-id'),
                })
            );
            sendSpy.mockRestore();
        });

        it('suppresses DM push notification when recipient is actively viewing the chat', async () => {
            const sendSpy = jest.spyOn(NotificationService.getInstance(), 'sendToUser').mockResolvedValue(undefined as any);
            mockIsUserActiveInChatAsync.mockResolvedValueOnce(true);
            (prisma.users.findUnique as jest.Mock)
                .mockResolvedValueOnce({ id: 'target-user', is_banned: false, is_deactivated: false })
                .mockResolvedValueOnce({
                    full_name: 'Vikram Sharma',
                    is_premium: true,
                    free_direct_messages: 5,
                    avatar_url: 'https://cdn.example.com/vikram.jpg',
                    gender: 'Male',
                    profiles: { metadata: {} },
                });
            (prisma.interactions.findFirst as jest.Mock).mockResolvedValue({ status: 'connected' });
            (prisma.messages.create as jest.Mock).mockResolvedValue({
                id: 'dm-msg-100',
                sender_id: 'my-user-id',
                receiver_id: 'target-user',
                content: 'Are you still there?',
                created_at: new Date(),
            });

            const res = await request(app).post('/interactions/direct').send({
                toUserId: 'target-user',
                text: 'Are you still there?',
            });

            expect(res.status).toBe(200);
            expect(sendSpy).not.toHaveBeenCalled();
            sendSpy.mockRestore();
        });
    });

    describe('Quote-Reply Preview in Chat /send and /history', () => {
        it('returns replyToPreview on POST /messages/:connectionId/send and ignores foreign quotes', async () => {
            (prisma.interactions.findFirst as jest.Mock).mockResolvedValue({
                id: 'conn-1',
                status: 'connected',
                from_user_id: 'my-user-id',
            });
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                is_premium: true,
                full_name: 'Me',
                avatar_url: null,
                profiles: { metadata: {} },
            });
            (prisma.messages.create as jest.Mock).mockResolvedValue({
                id: 'reply-msg-1',
                sender_id: 'my-user-id',
                receiver_id: 'partner-1',
                content: 'Totally agree!',
                created_at: new Date(),
                delivery_status: 'sent',
            });
            (prisma.messages.findUnique as jest.Mock).mockResolvedValueOnce({
                content: '[REPLY:root-0]Coffee tomorrow at 5?',
                sender_id: 'partner-1',
                receiver_id: 'my-user-id',
            });

            const res = await request(app)
                .post('/messages/partner-1/send')
                .send({ text: 'Totally agree!', replyToId: 'orig-msg-1' });

            expect(res.status).toBe(200);
            expect(res.body.message.replyToPreview).toEqual({
                id: 'orig-msg-1',
                text: 'Coffee tomorrow at 5?',
                senderId: 'partner-1',
            });

            // Foreign conversation message should not leak preview
            (prisma.messages.create as jest.Mock).mockResolvedValueOnce({
                id: 'reply-msg-2',
                sender_id: 'my-user-id',
                receiver_id: 'partner-1',
                content: 'Attempting leak',
                created_at: new Date(),
                delivery_status: 'sent',
            });
            (prisma.messages.findUnique as jest.Mock).mockResolvedValueOnce({
                content: 'Secret private message',
                sender_id: 'stranger-a',
                receiver_id: 'stranger-b',
            });

            const leakRes = await request(app)
                .post('/messages/partner-1/send')
                .send({ text: 'Attempting leak', replyToId: 'foreign-msg-99' });

            expect(leakRes.status).toBe(200);
            expect(leakRes.body.message.replyToPreview).toBeUndefined();
        });

        it('hydrates replyToPreview in GET /messages/:connectionId/history for quoted messages outside the 100-row slice', async () => {
            (prisma.messages.findMany as jest.Mock)
                .mockResolvedValueOnce([
                    {
                        id: 'recent-msg-1',
                        sender_id: 'my-user-id',
                        receiver_id: 'partner-1',
                        content: 'Still thinking about that photo',
                        created_at: new Date(),
                        delivery_status: 'read',
                        cleared_by: [],
                        reactions: {},
                        reply_to_id: 'old-msg-500',
                    },
                ])
                .mockResolvedValueOnce([
                    {
                        id: 'old-msg-500',
                        sender_id: 'partner-1',
                        content: '[DISAPPEARING]Sunset at Goa!',
                    },
                ]);

            const res = await request(app).get('/messages/partner-1/history');

            expect(res.status).toBe(200);
            expect(res.body).toHaveLength(1);
            expect(res.body[0].replyToPreview).toEqual({
                id: 'old-msg-500',
                text: 'Sunset at Goa!',
                senderId: 'partner-1',
            });
        });

        it('deduplicates retried inline replies sharing the same clientMessageId or Idempotency-Key header', async () => {
            (prisma.interactions.findFirst as jest.Mock).mockResolvedValue({
                id: 'conn-idem',
                status: 'connected',
                from_user_id: 'my-user-id',
            });
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({
                is_premium: true,
                full_name: 'Me',
                avatar_url: null,
                profiles: { metadata: {} },
            });
            (prisma.messages.create as jest.Mock).mockResolvedValue({
                id: 'idem-msg-1',
                sender_id: 'my-user-id',
                receiver_id: 'partner-idem',
                content: 'On my way!',
                created_at: new Date(),
                delivery_status: 'sent',
            });

            const key = 'android-reply-uuid-12345678';
            const first = await request(app)
                .post('/messages/partner-idem/send')
                .set('Idempotency-Key', key)
                .send({ text: 'On my way!', clientMessageId: key });

            const second = await request(app)
                .post('/messages/partner-idem/send')
                .send({ text: 'On my way!', clientMessageId: key });

            expect(first.status).toBe(200);
            expect(second.status).toBe(200);
            expect(second.body.deduplicated).toBe(true);
            expect(second.body.message.id).toBe('idem-msg-1');
            expect(prisma.messages.create).toHaveBeenCalledTimes(1);
        });
    });
});

const mockSetVapidDetails = jest.fn();
const mockSendNotification = jest.fn();

jest.mock('web-push', () => ({
    __esModule: true,
    default: {
        setVapidDetails: mockSetVapidDetails,
        sendNotification: mockSendNotification,
    },
}));

jest.mock('../src/prisma', () => ({
    prisma: {
        device_tokens: {
            findMany: jest.fn().mockResolvedValue([]),
            deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
        },
    },
}));

describe('WebPushService RFC 8030 expiration handling', () => {
    const sub = {
        endpoint: 'https://fcm.googleapis.com/fcm/send/example-endpoint',
        keys: { p256dh: 'test-p256dh-key-12345', auth: 'test-auth-key' },
    };

    beforeEach(() => {
        jest.clearAllMocks();
        process.env.VAPID_PUBLIC_KEY = 'pub-key';
        process.env.VAPID_PRIVATE_KEY = 'priv-key';
    });

    it.each([404, 410])('marks HTTP %i as expired so stale subscriptions are pruned', async (statusCode) => {
        const { WebPushService } = require('../src/services/WebPushService');
        mockSendNotification.mockRejectedValueOnce({ statusCode, body: '' });

        const res = await WebPushService.getInstance().sendToSubscription(sub, { title: 'Hi' });
        expect(res).toEqual({ success: false, expired: true });
    });

    it.each([401, 403])('does NOT mark transient HTTP %i as expired', async (statusCode) => {
        const { WebPushService } = require('../src/services/WebPushService');
        mockSendNotification.mockRejectedValueOnce({ statusCode, body: 'Unauthorized' });

        const res = await WebPushService.getInstance().sendToSubscription(sub, { title: 'Hi' });
        expect(res).toEqual({ success: false, expired: false });
    });
});

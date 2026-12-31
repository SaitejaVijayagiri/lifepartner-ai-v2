
import request from 'supertest';
import express from 'express';

// Mock Prisma
jest.mock('../src/prisma', () => ({
    prisma: {
        device_tokens: {
            create: jest.fn(),
            upsert: jest.fn(),
            findUnique: jest.fn(), // If needed
            findMany: jest.fn(), // For service
        },
        notifications: {
            findMany: jest.fn(),
            count: jest.fn(),
            update: jest.fn(),
            updateMany: jest.fn(),
        },
        users: {
            findUnique: jest.fn(),
        }
    }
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

// Mock NotificationService
jest.mock('../src/services/notification', () => {
    return {
        NotificationService: {
            getInstance: jest.fn().mockReturnValue({
                sendToUser: jest.fn().mockResolvedValue(true)
            })
        }
    };
});

jest.mock('../src/routes/verification', () => ({
    default: require('express').Router()
}));

import { prisma } from '../src/prisma';
// Dynamic app import
let app: any;

describe('Notification Routes', () => {
    beforeAll(() => {
        const mod = require('../src/server');
        app = mod.app;
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('POST /notifications/register', () => {
        it('should register token', async () => {
            (prisma.device_tokens.create as jest.Mock).mockResolvedValue({});

            const res = await request(app).post('/notifications/register').send({ token: 't1' });

            expect(res.status).toBe(200);
            expect(prisma.device_tokens.upsert).toHaveBeenCalled();
        });

        it('validates WebPush subscription structure without sending a silent ping', async () => {
            const badRes = await request(app).post('/notifications/register').send({
                subscription: { endpoint: 'http://insecure.example/push', keys: { p256dh: 'short', auth: 'x' } },
                platform: 'webpush'
            });
            expect(badRes.status).toBe(400);
            expect(prisma.device_tokens.upsert).not.toHaveBeenCalled();

            const goodRes = await request(app).post('/notifications/register').send({
                subscription: {
                    endpoint: 'https://fcm.googleapis.com/fcm/send/valid-endpoint-123',
                    keys: { p256dh: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U', auth: 'tBHItJI5svbpez7KI4CCXg' }
                },
                platform: 'webpush'
            });
            expect(goodRes.status).toBe(200);
            expect(goodRes.body.success).toBe(true);
            expect(prisma.device_tokens.upsert).toHaveBeenCalled();
        });
    });

    describe('GET /notifications/', () => {
        it('should return notifications', async () => {
            (prisma.notifications.findMany as jest.Mock).mockResolvedValue([
                { id: 'n1', is_read: false },
                { id: 'n2', is_read: false },
                { id: 'n3', is_read: false },
                { id: 'n4', is_read: false },
                { id: 'n5', is_read: false }
            ]);

            const res = await request(app).get('/notifications/');

            expect(res.status).toBe(200);
            expect(res.body.unreadCount).toBe(5);
        });
    });

    describe('Admin-only notification routes', () => {
        it('rejects non-admin users across all admin notification endpoints', async () => {
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({ is_admin: false });

            const endpoints = [
                request(app).get('/notifications/status'),
                request(app).post('/notifications/test').send({}),
                request(app).get('/notifications/curiosity-templates'),
                request(app).post('/notifications/broadcast').send({}),
                request(app).post('/notifications/trigger-weekly-curated-matches').send({}),
                request(app).get('/notifications/campaign-stats'),
            ];

            const responses = await Promise.all(endpoints);
            for (const res of responses) {
                expect(res.status).toBe(403);
            }
        });

        it('allows verified admin users to access admin notification templates', async () => {
            (prisma.users.findUnique as jest.Mock).mockResolvedValue({ is_admin: true });

            const res = await request(app).get('/notifications/curiosity-templates');

            expect(res.status).toBe(200);
            expect(res.body.success).toBe(true);
            expect(Array.isArray(res.body.femaleTemplates)).toBe(true);
        });
    });
});

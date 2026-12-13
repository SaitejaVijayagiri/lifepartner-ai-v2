import request from 'supertest';
import express from 'express';

jest.mock('../src/prisma', () => ({
    prisma: {
        users: {
            findUnique: jest.fn(),
            findFirst: jest.fn().mockResolvedValue(null),
        },
        interactions: {
            findUnique: jest.fn().mockResolvedValue(null),
            findFirst: jest.fn().mockResolvedValue(null),
        },
        matches: {
            findUnique: jest.fn().mockResolvedValue(null),
        },
        verification_requests: {
            findFirst: jest.fn().mockResolvedValue(null),
            findMany: jest.fn().mockResolvedValue([]),
        },
    },
}));

// Simulate an unauthenticated public visitor (no JWT token)
jest.mock('../src/middleware/auth', () => ({
    authenticateToken: (_req: any, res: any) => res.status(401).json({ error: 'Unauthorized' }),
    authenticateOptional: (_req: any, _res: any, next: any) => next(),
}));

import profileRouter from '../src/routes/profile';
import { prisma } from '../src/prisma';

const app = express();
app.use(express.json());
app.use('/profile', profileRouter);

describe('Public Profile Privacy Guards', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('redacts exact GPS coordinates and DOB from unauthenticated GET /profile/:id responses', async () => {
        (prisma.users.findUnique as jest.Mock).mockResolvedValue({
            id: '11111111-1111-4111-8111-111111111111',
            referral_code: 'PRIYA99',
            full_name: 'Priya Sharma',
            email: 'priya@example.com',
            phone: '+919999999999',
            age: 26,
            gender: 'Female',
            city: 'Hyderabad',
            district: 'Hyderabad',
            state: 'Telangana',
            location_name: 'Hyderabad, India',
            avatar_url: 'https://cdn.example.com/photo.jpg',
            is_premium: true,
            is_verified: true,
            is_banned: false,
            is_deactivated: false,
            deactivated_until: null,
            _count: { matches_matches_user_b_idTousers: 5 },
            profiles: {
                id: 'prof-1',
                photos: ['https://cdn.example.com/photo.jpg'],
                raw_prompt: 'Software Engineer in Hyderabad',
                metadata: {
                    dob: '1999-04-12',
                    photo_privacy: 'public',
                    location: {
                        city: 'Hyderabad',
                        state: 'Telangana',
                        country: 'India',
                        lat: 17.4401,
                        lng: 78.3489,
                        live_enabled: true,
                    },
                },
            },
        });

        const res = await request(app).get('/profile/11111111-1111-4111-8111-111111111111');

        expect(res.status).toBe(200);
        expect(res.body.location.city).toBe('Hyderabad');
        expect(res.body.location.lat).toBeNull();
        expect(res.body.location.lng).toBeNull();
        expect(res.body.dob).toBeNull();
        expect(res.body.email).toBeNull();
        expect(res.body.phone).toBeNull();
    });
});

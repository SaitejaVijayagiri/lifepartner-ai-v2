const { PrismaClient } = require('../src/generated/prisma/client');

jest.mock('../src/generated/prisma/client', () => {
    return {
        PrismaClient: jest.fn().mockImplementation(() => {
            return {
                $connect: jest.fn(),
            };
        }),
    };
});

// Mock Supabase
jest.mock('@supabase/supabase-js', () => ({
    createClient: jest.fn(() => ({
        storage: {
            from: jest.fn(() => ({
                upload: jest.fn().mockResolvedValue({ data: {}, error: null }),
                getPublicUrl: jest.fn().mockReturnValue({ data: { publicUrl: 'mock-url' } }),
                remove: jest.fn().mockResolvedValue({ data: {}, error: null })
            }))
        }
    }))
}));

jest.mock('../src/socket', () => {
    const mockEmit = jest.fn();
    const mockTo = jest.fn().mockReturnValue({ emit: mockEmit });
    const mockIO = {
        to: mockTo,
        emit: mockEmit,
        sockets: {
            adapter: {
                rooms: {
                    get: jest.fn()
                }
            }
        }
    };
    return {
        initSocket: jest.fn().mockReturnValue(mockIO),
        getIO: jest.fn().mockReturnValue(mockIO),
        isUserOnline: jest.fn().mockReturnValue(false),
    };
});

// Ensure JWT_SECRET exists and Resend never sends real emails in unit/integration test environments
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-jest';
process.env.RESEND_API_KEY = 're_test_mock';

// DB Mock Removed

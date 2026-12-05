import {
    parseValidTimestamp,
    resolveLatestActivityAt,
    isWithinHours,
    touchUserLastActive
} from '../src/utils/activity';

describe('Activity Timestamp Utilities', () => {
    it('parses valid Dates and ISO strings while rejecting invalid values', () => {
        expect(parseValidTimestamp('2026-12-04T10:00:00.000Z')?.toISOString()).toBe('2026-12-04T10:00:00.000Z');
        expect(parseValidTimestamp(new Date('2026-12-04T11:00:00.000Z'))?.toISOString()).toBe('2026-12-04T11:00:00.000Z');
        expect(parseValidTimestamp(Date.parse('2026-12-04T12:00:00.000Z'))?.toISOString()).toBe('2026-12-04T12:00:00.000Z');
        expect(parseValidTimestamp('not-a-date')).toBeNull();
        expect(parseValidTimestamp(null)).toBeNull();
        expect(parseValidTimestamp(undefined)).toBeNull();
    });

    it('resolves the latest valid ISO timestamp across multiple fields', () => {
        const older = '2026-12-01T10:00:00.000Z';
        const middle = new Date('2026-12-03T12:00:00.000Z');
        const newest = '2026-12-04T15:30:00.000Z';

        expect(resolveLatestActivityAt(older, 'bad-value', middle, newest, null)).toBe(newest);
        expect(resolveLatestActivityAt(null, undefined, 'invalid')).toBeNull();
    });

    it('checks 24-hour window accurately', () => {
        const nowMs = Date.parse('2026-12-04T16:00:00.000Z');
        expect(isWithinHours('2026-12-04T15:00:00.000Z', 24, nowMs)).toBe(true);
        expect(isWithinHours('2026-12-03T16:00:00.000Z', 24, nowMs)).toBe(true);
        expect(isWithinHours('2026-12-03T15:59:59.000Z', 24, nowMs)).toBe(false);
        expect(isWithinHours(null, 24, nowMs)).toBe(false);
    });

    it('persists throttled last_active_at and backfills missing last_seen_at', async () => {
        const update = jest.fn().mockResolvedValue({});
        const mockPrisma = { profiles: { update } };

        touchUserLastActive(mockPrisma, 'user-act-1', {
            existingProfile: { metadata: { gender: 'Female' } },
            ttlMs: 300_000,
            force: true
        });
        await new Promise(resolve => setTimeout(resolve, 10));

        expect(update).toHaveBeenCalledTimes(1);
        const callData = update.mock.calls[0][0].data;
        expect(callData.metadata.gender).toBe('Female');
        expect(typeof callData.metadata.last_active_at).toBe('string');
        expect(callData.metadata.last_seen_at).toBe(callData.metadata.last_active_at);

        // Second call inside TTL should be throttled when last_active_at exists
        touchUserLastActive(mockPrisma, 'user-act-1', {
            existingProfile: { metadata: { last_active_at: callData.metadata.last_active_at } },
            ttlMs: 300_000
        });
        expect(update).toHaveBeenCalledTimes(1);
    });

    it('safely no-ops when profiles model is unmocked', () => {
        expect(() => touchUserLastActive({}, 'user-act-2')).not.toThrow();
    });
});

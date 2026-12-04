import { parseValidTimestamp, resolveLatestActivityAt, isWithinHours } from '../src/utils/activity';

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
});

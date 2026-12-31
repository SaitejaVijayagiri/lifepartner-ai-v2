const mockSendToUser = jest.fn().mockResolvedValue(undefined);
const mockFindManyUsers = jest.fn();
const mockFindManyNotifs = jest.fn();
const mockCreateNotif = jest.fn();

jest.mock('../src/prisma', () => ({
    prisma: {
        users: {
            findMany: (...args: any[]) => mockFindManyUsers(...args),
        },
        notifications: {
            findMany: (...args: any[]) => mockFindManyNotifs(...args),
            create: (...args: any[]) => mockCreateNotif(...args),
        },
    },
}));

jest.mock('../src/services/notification', () => ({
    NotificationService: {
        getInstance: () => ({
            sendToUser: (...args: any[]) => mockSendToUser(...args),
        }),
    },
}));

jest.mock('../src/socket', () => ({
    getIO: () => ({
        to: () => ({ emit: jest.fn() }),
    }),
}));

import {
    isWithinNewYearCampaignWindow,
    isLocalNewYear2027,
    buildNewYearMessage,
    runNewYear2027WishCampaign,
    NEW_YEAR_CAMPAIGN_KEY,
} from '../src/services/newYearWish';

describe('New Year 2027 Timezone-Aware Wish Campaign', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('detects campaign active window and auto-stops after Jan 2, 2027 UTC', () => {
        expect(isWithinNewYearCampaignWindow(new Date('2026-12-30T23:59:59Z'))).toBe(false);
        expect(isWithinNewYearCampaignWindow(new Date('2026-12-31T15:40:00Z'))).toBe(true);
        expect(isWithinNewYearCampaignWindow(new Date('2027-01-01T18:30:00Z'))).toBe(true);
        expect(isWithinNewYearCampaignWindow(new Date('2027-01-02T14:01:00Z'))).toBe(false);
    });

    it('checks exact Jan 1, 2027 date in each user timezone', () => {
        // 2026-12-31T16:05Z =
        //   Sydney (UTC+11): 2027-01-01 03:05 -> TRUE
        //   Singapore (UTC+8): 2027-01-01 00:05 -> TRUE
        //   India (UTC+5:30): 2026-12-31 21:35 -> FALSE
        //   Los Angeles (UTC-8): 2026-12-31 08:05 -> FALSE
        const sgMidnight = new Date('2026-12-31T16:05:00Z');
        expect(isLocalNewYear2027('Australia/Sydney', sgMidnight)).toBe(true);
        expect(isLocalNewYear2027('Asia/Singapore', sgMidnight)).toBe(true);
        expect(isLocalNewYear2027('Asia/Kolkata', sgMidnight)).toBe(false);
        expect(isLocalNewYear2027('America/Los_Angeles', sgMidnight)).toBe(false);

        // 2026-12-31T18:31Z = India 2027-01-01 00:01 -> TRUE
        const istMidnight = new Date('2026-12-31T18:31:00Z');
        expect(isLocalNewYear2027('Asia/Kolkata', istMidnight)).toBe(true);
        expect(isLocalNewYear2027('Europe/Berlin', istMidnight)).toBe(false);
        expect(isLocalNewYear2027('America/Los_Angeles', istMidnight)).toBe(false);
    });

    it('formats clean personalized MNC-standard greetings', () => {
        expect(buildNewYearMessage('sAiTeJa kumar').title).toBe('Happy New Year 2027, Saiteja!');
        expect(buildNewYearMessage('').title).toBe('Happy New Year 2027!');
        expect(buildNewYearMessage('Priya').body).toMatch(/LifePartner AI community/i);
    });

    it('sends only to users whose local date is Jan 1, respects opt-outs, and prevents duplicates', async () => {
        const now = new Date('2026-12-31T16:05:00Z'); // SG & Sydney are Jan 1; India is Dec 31
        mockFindManyNotifs.mockResolvedValue([
            { user_id: 'u-already', data: { campaign: NEW_YEAR_CAMPAIGN_KEY } },
        ]);
        mockFindManyUsers.mockResolvedValue([
            { id: 'u-sg', full_name: 'Mei Lin', profiles: { metadata: { location: { country: 'Singapore' } } } },
            { id: 'u-syd-no-push', full_name: 'Liam', profiles: { metadata: { timezone: 'Australia/Sydney', push_notifications_enabled: false } } },
            { id: 'u-in', full_name: 'Aarav', profiles: { metadata: { timezone: 'Asia/Kolkata' } } },
            { id: 'u-optout', full_name: 'Sara', profiles: { metadata: { timezone: 'Asia/Singapore', marketing_opt_out: true } } },
            { id: 'u-already', full_name: 'Raj', profiles: { metadata: { timezone: 'Asia/Singapore' } } },
        ]);
        mockCreateNotif.mockImplementation(({ data }: any) => Promise.resolve({ id: `n-${data.user_id}` }));

        const stats = await runNewYear2027WishCampaign(now);

        expect(stats.sent).toBe(2);
        expect(stats.skippedAlreadySent).toBe(1);
        expect(stats.skippedOptOut).toBe(1);
        expect(stats.skippedNotYetMidnight).toBe(1);
        expect(stats.byTimezone).toEqual({ 'Asia/Singapore': 1, 'Australia/Sydney': 1 });

        // In-app notifications created for SG & Sydney users
        expect(mockCreateNotif).toHaveBeenCalledTimes(2);
        // Push sent ONLY to u-sg (u-syd-no-push opted out of push)
        expect(mockSendToUser).toHaveBeenCalledTimes(1);
        expect(mockSendToUser).toHaveBeenCalledWith(
            'u-sg',
            'Happy New Year 2027, Mei!',
            expect.stringContaining('2027'),
            expect.objectContaining({ campaign: NEW_YEAR_CAMPAIGN_KEY })
        );
    });
});

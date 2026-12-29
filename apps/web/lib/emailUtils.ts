const DOMAIN_TYPO_MAP: Record<string, string> = {
    'gmial.com': 'gmail.com',
    'gamil.com': 'gmail.com',
    'gmal.com': 'gmail.com',
    'gnail.com': 'gmail.com',
    'gmaill.com': 'gmail.com',
    'gmail.co': 'gmail.com',
    'gmail.con': 'gmail.com',
    'gmail.cm': 'gmail.com',
    'gmail.in': 'gmail.com',
    'gmai.com': 'gmail.com',
    'yaho.com': 'yahoo.com',
    'yahoo.con': 'yahoo.com',
    'yahoo.co': 'yahoo.com',
    'yahhoo.com': 'yahoo.com',
    'yhaoo.com': 'yahoo.com',
    'hotmal.com': 'hotmail.com',
    'hotnail.com': 'hotmail.com',
    'hotmail.con': 'hotmail.com',
    'outlok.com': 'outlook.com',
    'outllok.com': 'outlook.com',
    'outlook.con': 'outlook.com',
    'icloud.con': 'icloud.com',
    'rediffmal.com': 'rediffmail.com',
};

/**
 * Returns a suggested corrected email address for common domain typos.
 * Non-blocking helper — never rejects valid custom or regional domains.
 */
export function suggestEmailFix(rawEmail: string): string | null {
    const trimmed = (rawEmail || '').trim().toLowerCase();
    const atIdx = trimmed.indexOf('@');
    if (atIdx <= 0 || atIdx === trimmed.length - 1) return null;
    const local = trimmed.slice(0, atIdx);
    const domain = trimmed.slice(atIdx + 1);
    const correctedDomain = DOMAIN_TYPO_MAP[domain];
    if (!correctedDomain) return null;
    return `${local}@${correctedDomain}`;
}

/**
 * Returns a direct webmail shortcut for popular providers so users can open
 * their verification email in one tap (pre-filtered to LifePartner AI for Gmail).
 */
export function getInboxShortcut(rawEmail: string): { label: string; url: string } | null {
    const domain = (rawEmail || '').trim().toLowerCase().split('@')[1] || '';
    if (domain === 'gmail.com' || domain === 'googlemail.com') {
        return {
            label: 'Open Gmail',
            url: 'https://mail.google.com/mail/u/0/#search/from%3Alifepartnerai.in',
        };
    }
    if (domain === 'outlook.com' || domain === 'hotmail.com' || domain === 'live.com' || domain === 'msn.com') {
        return {
            label: 'Open Outlook',
            url: 'https://outlook.live.com/mail/',
        };
    }
    if (domain === 'yahoo.com' || domain === 'yahoo.in' || domain === 'ymail.com') {
        return {
            label: 'Open Yahoo Mail',
            url: 'https://mail.yahoo.com/',
        };
    }
    return null;
}

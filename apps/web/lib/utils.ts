import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs))
}

export const formatLocationString = (location: any) => {
    if (!location) return "Unknown City";
    
    let parts: string[] = [];

    if (typeof location === 'string') {
        // If it's a string, split it by commas
        parts = location.split(',').map(s => s.trim());
    } else {
        // If it's an object, gather all relevant fields
        const c = location.city;
        const d = location.district;
        const s = location.state;
        const ctr = location.country;
        
        parts = [
            c || d, // Prefer city. If city is missing, fallback to district.
            s,
            ctr
        ].filter(Boolean).flatMap(p => String(p).split(',').map(str => str.trim()));
    }
    
    const seen = new Set<string>();
    const unique: string[] = [];

    for (const p of parts) {
        if (!p) continue;
        const lower = p.toLowerCase();
        // Ignore "Unknown" markers
        if (lower === "unknown city" || lower === "unknown state" || lower === "unknown country") continue;
        
        if (!seen.has(lower)) {
            seen.add(lower);
            unique.push(p);
        }
    }
    
    return unique.join(', ') || "Unknown City";
};

export function getProfilePhotoUrl(userObj: any): string {
    if (!userObj) return '';

    const extractString = (val: any): string => {
        if (!val) return '';
        if (typeof val === 'string' && val.trim() && val !== '[object Object]') return val.trim();
        if (typeof val === 'object') {
            if (typeof val.url === 'string' && val.url.trim()) return val.url.trim();
            if (typeof val.photo_url === 'string' && val.photo_url.trim()) return val.photo_url.trim();
            if (typeof val.avatar_url === 'string' && val.avatar_url.trim()) return val.avatar_url.trim();
        }
        return '';
    };

    const directAvatar = extractString(userObj.avatar_url);
    if (directAvatar) return directAvatar;

    const directPhotoUrl = extractString(userObj.photoUrl);
    if (directPhotoUrl) return directPhotoUrl;

    const directPhoto_url = extractString(userObj.photo_url);
    if (directPhoto_url) return directPhoto_url;

    const photos = userObj.photos || userObj.photo_urls;
    if (Array.isArray(photos) && photos.length > 0) {
        for (const item of photos) {
            const extracted = extractString(item);
            if (extracted) return extracted;
        }
    }

    if (userObj.user) {
        return getProfilePhotoUrl(userObj.user);
    }

    return '';
}

/**
 * Strict 24-Hour Story Expiration Check (Instagram / MNC standard)
 * Stories expire strictly 24 hours after creation for the active feed/tray and avatar rings.
 * Highlighting does NOT keep a story in the 24h tray after 24 hours.
 */
export function isStory24hActive(s: any): boolean {
    if (!s) return false;
    const now = Date.now();
    const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

    // 1. Explicit expiresAt / expires_at timestamp
    const expStr = s.expiresAt || s.expires_at;
    if (expStr) {
        const expMs = new Date(expStr).getTime();
        if (!isNaN(expMs)) return expMs > now;
    }

    // 2. CreatedAt / created_at / timestamp check (strict 24h)
    const createdStr = s.createdAt || s.created_at || s.timestamp;
    if (createdStr) {
        const createdMs = new Date(createdStr).getTime();
        if (!isNaN(createdMs)) return (now - createdMs) < TWENTY_FOUR_HOURS_MS;
    }

    // 3. 13-digit Unix Millisecond timestamp ID (Date.now())
    if (s.id && typeof s.id === 'string' && /^\d{13}$/.test(s.id)) {
        const idMs = Number(s.id);
        if (!isNaN(idMs)) return (now - idMs) < TWENTY_FOUR_HOURS_MS;
    }

    // If no verifiable active timestamp within 24h, treat as expired
    return false;
}

/**
 * Checks if a story is saved as a permanent Profile Highlight.
 */
export function isStoryHighlight(s: any): boolean {
    if (!s) return false;
    return Boolean(s.isHighlight || s.is_highlight);
}

/**
 * Story is retained on profile if it is a permanent Highlight OR strictly within 24h active window.
 */
export function isStoryActive(s: any): boolean {
    if (!s) return false;
    if (isStoryHighlight(s)) return true;
    return isStory24hActive(s);
}

/**
 * Deduplicates stories by id, publicId, and query-stripped url while preserving order.
 */
function dedupeStories<T = any>(stories: T[]): T[] {
    if (!Array.isArray(stories)) return [];
    const seenIds = new Set<string>();
    const seenMedia = new Set<string>();
    const out: T[] = [];
    for (const s of stories as any[]) {
        if (!s) continue;
        const id = s.id ? String(s.id) : '';
        const pid = typeof s.publicId === 'string' && s.publicId.trim() ? `pid:${s.publicId.trim()}` : '';
        const url = typeof s.url === 'string' && s.url.trim() ? `url:${s.url.trim().split('?')[0]}` : '';
        const mediaKey = pid || url;
        if ((id && seenIds.has(id)) || (mediaKey && seenMedia.has(mediaKey))) continue;
        if (id) seenIds.add(id);
        if (mediaKey) seenMedia.add(mediaKey);
        out.push(s);
    }
    return out;
}

/**
 * Filters stories strictly for 24-hour feed trays, avatar rings, and real-time viewing.
 */
export function filterActive24hStories<T = any>(stories: T[]): T[] {
    return dedupeStories(stories).filter(isStory24hActive);
}

/**
 * Filters stories saved as permanent profile highlights.
 */
export function filterHighlights<T = any>(stories: T[]): T[] {
    return dedupeStories(stories).filter(isStoryHighlight);
}

/**
 * Filters stories retained for profile view (retains permanent highlights + active 24h stories).
 */
export function filterActiveStories<T = any>(stories: T[]): T[] {
    return dedupeStories(stories).filter(isStoryActive);
}

/**
 * Returns true when a profile's photos must remain blurred behind the Privacy Shield
 * (explicit isBlurred/blur flag OR photo_privacy === 'blurred_until_accept' for non-connected viewers).
 */
export function isProfilePhotoBlurred(
    profile: any,
    currentUser?: any,
    isConnectedOverride?: boolean
): boolean {
    if (!profile) return false;

    const targetId = profile.id || profile.userId || profile.user_id;
    const currentId = typeof currentUser === 'string'
        ? currentUser
        : (currentUser?.id || currentUser?.userId);
    if (targetId && currentId && String(targetId) === String(currentId)) {
        return false;
    }

    const matchStatus = profile.match_status || profile.matchStatus;
    const isConnected = typeof isConnectedOverride === 'boolean'
        ? isConnectedOverride
        : Boolean(
            profile.isConnected ||
            profile.is_connected ||
            matchStatus === 'accepted' ||
            matchStatus === 'connected'
        );

    if (isConnected && profile.name !== '???') {
        return false;
    }

    const privacySetting =
        profile.photo_privacy ||
        profile.photoPrivacy ||
        profile.metadata?.photo_privacy ||
        profile.metadata?.photoPrivacy;

    return Boolean(
        profile.isBlurred ||
        profile.blur ||
        privacySetting === 'blurred_until_accept'
    );
}

/**
 * Checks whether an image URL is an auto-generated placeholder (DiceBear, generic avatar fallback).
 */
export function isPlaceholderPhoto(url: any): boolean {
    if (!url || typeof url !== 'string') return true;
    const u = url.trim().toLowerCase();
    if (!u) return true;
    if (u.includes('dicebear.com')) return true;
    if (u.includes('ui-avatars.com')) return true;
    if (u.includes('avatar-fallback')) return true;
    if (u.includes('default-avatar')) return true;
    if (u.startsWith('data:image/svg')) return true;
    if (u === '/avatar-fallback.svg') return true;
    return false;
}

/**
 * Checks whether a user profile has at least one real, verified uploaded photo.
 */
export function hasUserUploadedPhoto(userObj: any): boolean {
    if (!userObj) return false;
    if (userObj.hasValidPhoto === true) return true;
    if (userObj.hasValidPhoto === false && (!userObj.photos || userObj.photos.length === 0)) return false;

    const rawList: any[] = [];
    if (Array.isArray(userObj.photos)) rawList.push(...userObj.photos);
    if (Array.isArray(userObj.photo_urls)) rawList.push(...userObj.photo_urls);
    if (Array.isArray(userObj.metadata?.photos)) rawList.push(...userObj.metadata.photos);
    if (userObj.photoUrl) rawList.push(userObj.photoUrl);
    if (userObj.avatar_url) rawList.push(userObj.avatar_url);

    for (const item of rawList) {
        const url = typeof item === 'string' ? item : (item?.url || item?.photo_url || item?.avatar_url);
        if (url && !isPlaceholderPhoto(url)) {
            return true;
        }
    }
    return false;
}

/**
 * Format raw internal message strings (e.g. [REPLY:id], [DISAPPEARING], [MUSIC_SHARE:...],
 * [STORY_REPLY:...], [IMAGE], [VIDEO], [AUDIO], [INSTANT:...]) into clean human-readable previews.
 */
export function formatChatMessagePreview(rawText: string | null | undefined, maxLength?: number): string {
    if (!rawText || typeof rawText !== 'string') return '';

    let display = rawText.trim();
    display = display.replace(/^\[REPLY:[^\]]+\]\s*/i, '').trim();

    let isDisappearing = false;
    if (display.startsWith('[INCOGNITO]')) {
        display = display.slice('[INCOGNITO]'.length).trim();
        isDisappearing = true;
    } else if (display.startsWith('[DISAPPEARING]')) {
        display = display.slice('[DISAPPEARING]'.length).trim();
        isDisappearing = true;
    }

    let formatted = display;
    if (!display && isDisappearing) {
        formatted = '⏳ Disappearing message';
    } else if (display.startsWith('[IMAGE]') || display.startsWith('data:image/') || display.match(/\.(jpeg|jpg|gif|png|webp)($|\?)/i)) {
        formatted = '📷 Photo';
    } else if (display.startsWith('[VIDEO]') || display.startsWith('data:video/') || display.match(/\.(mp4|webm|mov)($|\?)/i)) {
        formatted = '🎥 Video';
    } else if (display.startsWith('[AUDIO]') || display.startsWith('data:audio/') || display.match(/\.(mp3|wav|ogg|m4a)($|\?)/i)) {
        formatted = '🎤 Voice message';
    } else if (display.startsWith('[STICKER]')) {
        formatted = '🎭 Sticker';
    } else if (display.startsWith('[INSTANT:')) {
        formatted = '⚡ Instant Snap';
    } else if (display.startsWith('[WAVE]')) {
        formatted = '👋 Sent a wave';
    } else if (display.startsWith('[GIFT:')) {
        formatted = '🎁 Sent a gift';
    } else if (display.startsWith('[CALL:AUDIO]')) {
        formatted = '📞 Voice call';
    } else if (display.startsWith('[CALL:VIDEO]')) {
        formatted = '📹 Video call';
    } else if (display.startsWith('[MUSIC_SHARE:')) {
        const rawJson = display.slice('[MUSIC_SHARE:'.length, display.endsWith(']') ? -1 : undefined);
        let songTitle = '';
        try {
            const parsed = JSON.parse(rawJson);
            songTitle = parsed?.title || '';
        } catch {
            try {
                const decoded = JSON.parse(decodeURIComponent(rawJson));
                songTitle = decoded?.title || '';
            } catch {
                const titleMatch = rawJson.match(/"title"\s*:\s*"([^"]+)"/);
                songTitle = titleMatch ? titleMatch[1] : '';
            }
        }
        formatted = songTitle ? `🎵 ${songTitle}` : '🎵 Shared a song';
    } else if (display.startsWith('[STORY_REPLY:')) {
        const endIdx = display.indexOf(']');
        const reply = endIdx !== -1 ? display.substring(endIdx + 1).trim() : '';
        formatted = reply ? `📸 Story reply: "${reply}"` : '📸 Replied to story';
    } else if (isDisappearing) {
        formatted = `⏳ ${display}`;
    }

    if (maxLength && formatted.length > maxLength) {
        return `${formatted.slice(0, maxLength)}...`;
    }
    return formatted;
}

/**
 * Builds a clean WhatsApp share intent URL with a formatted matrimony/dating biodata summary.
 */
export function buildWhatsAppBiodataShareUrl({
    name,
    age,
    profession,
    education,
    location,
    religion,
    url
}: {
    name?: string;
    age?: string | number | null;
    profession?: string;
    education?: string;
    location?: string;
    religion?: string;
    url: string;
}): string {
    const chips = [
        age ? `${age} yrs` : '',
        profession || '',
        education || '',
        location || '',
        religion || ''
    ].filter(Boolean);
    const displayName = (name || 'this verified profile').trim();
    const text = `✨ Take a look at ${displayName}${chips.length > 0 ? ` (${chips.join(' • ')})` : ''} on LifePartner AI:\n${url}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * Canonical helper to determine whether a profile has passed Selfie / ID Verification
 * (blue tick badge). Deliberately ignores `is_verified`, which represents email/OTP activation.
 */
export function isProfileVerified(userObj: any): boolean {
    if (!userObj || typeof userObj !== 'object') return false;
    if (typeof userObj.isIdVerified === 'boolean') return userObj.isIdVerified;
    if (typeof userObj.isVerified === 'boolean') return userObj.isVerified;
    if (userObj.metadata?.id_verified === true) return true;
    return false;
}




/**
 * Story Utilities
 * Handles strict 24-hour story expiration vs permanent profile highlights (Instagram & MNC standard)
 * and merging of profile stories and metadata stories.
 */

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

/**
 * Checks if a story was created strictly within the last 24 hours.
 * Highlighting a story does NOT prolong its 24-hour active feed/tray lifespan.
 */
export function isStory24hActive(s: any, now: Date = new Date()): boolean {
    if (!s) return false;
    const nowMs = now.getTime();

    // 1. Explicit expiration date
    const expStr = s.expiresAt || s.expires_at;
    if (expStr) {
        const expMs = new Date(expStr).getTime();
        if (!isNaN(expMs)) return expMs > nowMs;
    }

    // 2. Created date (strict 24h window)
    const createdStr = s.createdAt || s.created_at || s.timestamp;
    if (createdStr) {
        const createdMs = new Date(createdStr).getTime();
        if (!isNaN(createdMs)) return (nowMs - createdMs) < TWENTY_FOUR_HOURS_MS;
    }

    // 3. Fallback: Unix timestamp in ms (id)
    if (s.id && typeof s.id === 'string' && /^\d{13}$/.test(s.id)) {
        const idMs = Number(s.id);
        if (!isNaN(idMs)) return (nowMs - idMs) < TWENTY_FOUR_HOURS_MS;
    }

    return false;
}

/**
 * Checks if a story is pinned as a permanent profile highlight.
 */
export function isStoryHighlight(s: any): boolean {
    if (!s) return false;
    return Boolean(s.isHighlight || s.is_highlight);
}

/**
 * Checks if a story should be retained on a user's profile.
 * Retained if it is a permanent highlight OR currently within 24h active window.
 */
export function isStoryActive(s: any, now: Date = new Date()): boolean {
    if (!s) return false;
    if (isStoryHighlight(s)) return true;
    return isStory24hActive(s, now);
}

/**
 * Filters stories for the active 24-hour feed tray or avatar rings.
 * Highlights older than 24 hours are NOT included here.
 */
export function filterActive24hStories(stories: any[], now: Date = new Date()): any[] {
    return (stories || []).filter(s => isStory24hActive(s, now));
}

/**
 * Filters stories pinned as permanent profile highlights.
 */
export function filterHighlights(stories: any[]): any[] {
    return (stories || []).filter(isStoryHighlight);
}

/**
 * Filters stories for profile display (retains permanent highlights + active 24h stories).
 */
export function filterActiveStories(stories: any[], now: Date = new Date()): any[] {
    return (stories || []).filter(s => isStoryActive(s, now));
}

export function mergeStoriesHelper(directStories: any[] = [], metaStories: any[] = [], onlyActive: boolean = true, now: Date = new Date()): any[] {
    const storyMap = new Map<string, any>();
    const mediaToId = new Map<string, string>();

    const getMediaKey = (s: any): string | null => {
        if (!s) return null;
        if (s.publicId && typeof s.publicId === 'string' && s.publicId.trim()) {
            return `pid:${s.publicId.trim()}`;
        }
        if (s.url && typeof s.url === 'string' && s.url.trim()) {
            return `url:${s.url.trim().split('?')[0]}`;
        }
        return null;
    };

    const upsertStory = (raw: any, preferNew: boolean) => {
        if (!raw || !raw.id) return;
        const sid = String(raw.id);
        const mediaKey = getMediaKey(raw);
        const existingId = storyMap.has(sid) ? sid : (mediaKey ? mediaToId.get(mediaKey) : undefined);

        if (existingId) {
            const existing = storyMap.get(existingId);
            const isH = Boolean(raw.isHighlight || raw.is_highlight || existing?.isHighlight);
            const merged = preferNew
                ? { ...existing, ...raw, isHighlight: isH }
                : { ...raw, ...existing, isHighlight: isH };
            if (preferNew && existingId !== sid) {
                storyMap.delete(existingId);
                storyMap.set(sid, merged);
                if (mediaKey) mediaToId.set(mediaKey, sid);
            } else {
                storyMap.set(existingId, merged);
                if (mediaKey) mediaToId.set(mediaKey, existingId);
            }
        } else {
            storyMap.set(sid, {
                ...raw,
                isHighlight: Boolean(raw.isHighlight || raw.is_highlight)
            });
            if (mediaKey) mediaToId.set(mediaKey, sid);
        }
    };

    for (const s of (metaStories || [])) {
        upsertStory(s, false);
    }

    for (const s of (directStories || [])) {
        upsertStory(s, true);
    }

    const all = Array.from(storyMap.values());
    return onlyActive ? filterActiveStories(all, now) : all;
}

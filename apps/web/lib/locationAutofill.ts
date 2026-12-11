export interface DetectedLocation {
    city: string;
    district: string;
    state: string;
    country: string;
    lat?: number;
    lng?: number;
    source: 'gps' | 'ip';
}

const COUNTRY_CODE_TO_LABEL: Record<string, string> = {
    IN: 'India',
    IND: 'India',
    US: 'United States',
    USA: 'United States',
    GB: 'United Kingdom',
    UK: 'United Kingdom',
    CA: 'Canada',
    AU: 'Australia',
    AE: 'United Arab Emirates',
    UAE: 'United Arab Emirates',
    SA: 'Saudi Arabia',
    SG: 'Singapore',
    MY: 'Malaysia',
    NZ: 'New Zealand',
    DE: 'Germany',
    FR: 'France',
    NL: 'Netherlands',
    IE: 'Ireland',
    ZA: 'South Africa',
    OM: 'Oman',
    QA: 'Qatar',
    KW: 'Kuwait',
    BH: 'Bahrain',
    NP: 'Nepal',
    LK: 'Sri Lanka',
    BD: 'Bangladesh',
    PK: 'Pakistan',
    CN: 'China',
    JP: 'Japan',
    KR: 'South Korea',
    ID: 'Indonesia',
    PH: 'Philippines',
    VN: 'Vietnam',
    TH: 'Thailand',
    EG: 'Egypt',
    NG: 'Nigeria',
    KE: 'Kenya',
    BR: 'Brazil',
    MX: 'Mexico',
};

const COUNTRY_NAME_ALIASES: Array<[RegExp, string]> = [
    [/united states/i, 'United States'],
    [/united kingdom|great britain/i, 'United Kingdom'],
    [/united arab emirates/i, 'United Arab Emirates'],
    [/saudi arabia/i, 'Saudi Arabia'],
    [/republic of korea|south korea/i, 'South Korea'],
    [/viet\s*nam/i, 'Vietnam'],
    [/russian federation/i, 'Other'],
    [/netherlands/i, 'Netherlands'],
    [/philippines/i, 'Philippines'],
];

/**
 * Normalizes reverse-geocoded country names (e.g. "United States of America (the)")
 * into the canonical country dropdown labels used in onboarding and profile editing.
 */
export function normalizeCountryName(rawName?: string, countryCode?: string, fallback = 'India'): string {
    const code = String(countryCode || '').trim().toUpperCase();
    if (code && COUNTRY_CODE_TO_LABEL[code]) {
        return COUNTRY_CODE_TO_LABEL[code];
    }

    const cleaned = String(rawName || '').replace(/\s*\(the\)\s*/gi, '').trim();
    if (!cleaned) return fallback;

    const cleanedUpper = cleaned.toUpperCase().replace(/\./g, '');
    if (COUNTRY_CODE_TO_LABEL[cleanedUpper]) {
        return COUNTRY_CODE_TO_LABEL[cleanedUpper];
    }

    for (const [pattern, label] of COUNTRY_NAME_ALIASES) {
        if (pattern.test(cleaned)) return label;
    }
    return cleaned;
}

/**
 * Extracts city, district, state, country, and coordinates from a BigDataCloud
 * reverse-geocode payload without duplicating the state name into district.
 */
export function parseBigDataCloudLocation(
    apiData: any,
    source: 'gps' | 'ip',
    coords?: { lat: number; lng: number }
): DetectedLocation {
    const state = String(apiData?.principalSubdivision || '').trim();
    const rawCity = String(apiData?.city || apiData?.locality || '').trim();
    const adminList = Array.isArray(apiData?.localityInfo?.administrative)
        ? apiData.localityInfo.administrative
        : [];

    const districtEntry = adminList.find((x: any) =>
        x?.adminLevel === 5 ||
        x?.adminLevel === 6 ||
        (typeof x?.description === 'string' && x.description.toLowerCase().includes('district')) ||
        (typeof x?.name === 'string' && x.name.toLowerCase().includes('district'))
    );
    let district = String(districtEntry?.name || '').trim();
    if (district && state && district.toLowerCase() === state.toLowerCase()) {
        district = '';
    }

    const country = normalizeCountryName(apiData?.countryName, apiData?.countryCode, 'India');
    const apiLat = typeof apiData?.latitude === 'number' && Number.isFinite(apiData.latitude) ? apiData.latitude : undefined;
    const apiLng = typeof apiData?.longitude === 'number' && Number.isFinite(apiData.longitude) ? apiData.longitude : undefined;

    return {
        city: rawCity || district || '',
        district,
        state,
        country,
        lat: coords?.lat ?? apiLat,
        lng: coords?.lng ?? apiLng,
        source,
    };
}

/**
 * Silently resolves approximate city/state/country from the visitor IP without
 * triggering a browser/OS location permission prompt.
 */
export async function fetchIpAutoLocation(timeoutMs = 4500): Promise<DetectedLocation | null> {
    if (typeof window === 'undefined') return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch('https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=en', {
            signal: controller.signal,
        });
        if (!res.ok) return null;
        const apiData = await res.json();
        const parsed = parseBigDataCloudLocation(apiData, 'ip');
        return (parsed.city || parsed.state || parsed.country) ? parsed : null;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Requests high-accuracy device GPS with a bounded timeout, falling back to
 * IP reverse-geocoding when GPS fails, times out, or permission is denied.
 */
export async function detectGpsOrIpLocation(): Promise<{
    location: DetectedLocation | null;
    permissionDenied: boolean;
}> {
    if (typeof window === 'undefined' || !navigator.geolocation) {
        const ipLoc = await fetchIpAutoLocation();
        return { location: ipLoc, permissionDenied: false };
    }

    return new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const { latitude, longitude } = position.coords;
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 5000);
                try {
                    const res = await fetch(
                        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`,
                        { signal: controller.signal }
                    );
                    if (res.ok) {
                        const apiData = await res.json();
                        resolve({
                            location: parseBigDataCloudLocation(apiData, 'gps', { lat: latitude, lng: longitude }),
                            permissionDenied: false,
                        });
                        return;
                    }
                } catch {
                    // Fall through to coordinates-only/IP fallback
                } finally {
                    clearTimeout(timer);
                }

                const ipLoc = await fetchIpAutoLocation();
                resolve({
                    location: ipLoc
                        ? { ...ipLoc, lat: latitude, lng: longitude, source: 'gps' }
                        : { city: '', district: '', state: '', country: 'India', lat: latitude, lng: longitude, source: 'gps' },
                    permissionDenied: false,
                });
            },
            async (err) => {
                const denied = err?.code === 1;
                const ipLoc = await fetchIpAutoLocation();
                resolve({ location: ipLoc, permissionDenied: denied });
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
        );
    });
}

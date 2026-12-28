import { detectGpsOrIpLocation, normalizeCountryName, parseBigDataCloudLocation } from '../../apps/web/lib/locationAutofill';
import {
    mergeIpAutoLocation,
    buildSerializableOnboardingDraft,
    isProfileOnboardingComplete,
    resolveAuthenticatedRedirectPath
} from '../../apps/web/lib/onboardingUtils';
import { isPhotoRequiredError, notifyIfPhotoRequired } from '../../apps/web/lib/photoRequirement';

describe('User Onboarding, Country Sync & Photo Gate Regressions', () => {
    describe('Country normalization & IP location alignment', () => {
        it('normalizes legacy landing short codes to canonical dropdown country names', () => {
            expect(normalizeCountryName('UAE')).toBe('United Arab Emirates');
            expect(normalizeCountryName('USA')).toBe('United States');
            expect(normalizeCountryName('UK')).toBe('United Kingdom');
            expect(normalizeCountryName('India')).toBe('India');
        });

        it('prevents stale pendingUserCountry (e.g. UAE) from mixing with Indian IP city/coordinates', () => {
            const prev = {
                name: 'RIDHVIK',
                city: '',
                district: '',
                state: '',
                country: 'United Arab Emirates',
                lat: '',
                lng: ''
            };
            const ipLoc = {
                city: 'Delhi',
                district: 'East Delhi',
                state: 'Delhi',
                country: 'India',
                lat: 28.65,
                lng: 77.31
            };

            const merged = mergeIpAutoLocation(prev, ipLoc, '');
            expect(merged.city).toBe('Delhi');
            expect(merged.district).toBe('East Delhi');
            expect(merged.country).toBe('India');
            expect(merged.lat).toBe('28.65');
            expect(merged.lng).toBe('77.31');
        });

        it('keeps an explicit user-entered city untouched during silent IP autofill', () => {
            const prev = {
                city: 'Mumbai',
                district: 'Mumbai',
                state: 'Maharashtra',
                country: 'India'
            };
            const ipLoc = {
                city: 'Delhi',
                state: 'Delhi',
                country: 'India',
                lat: 28.65,
                lng: 77.31
            };

            const merged = mergeIpAutoLocation(prev, ipLoc, '');
            expect(merged.city).toBe('Mumbai');
            expect(merged.state).toBe('Maharashtra');
        });

        it('parses BigDataCloud location accurately and normalizes country names', () => {
            const parsed = parseBigDataCloudLocation({
                city: 'Dubai',
                principalSubdivision: 'Dubai',
                countryName: 'United Arab Emirates (the)',
                latitude: 25.2,
                longitude: 55.27
            }, 'ip');
            expect(parsed).toMatchObject({
                city: 'Dubai',
                state: 'Dubai',
                country: 'United Arab Emirates'
            });
        });
    });

    describe('Onboarding draft safety & redirect logic', () => {
        it('strips base64 data URIs while preserving uploaded HTTPS photo URLs in drafts', () => {
            const draft = buildSerializableOnboardingDraft({
                name: 'Abhishek Rana',
                photos: [
                    'https://pub-example.r2.dev/profiles/abc/photo_0.jpg',
                    'data:image/jpeg;base64,' + 'A'.repeat(2000)
                ],
                selfieUrl: 'data:image/jpeg;base64,/9j/4AAQ'
            });

            expect(draft.photos).toEqual(['https://pub-example.r2.dev/profiles/abc/photo_0.jpg']);
            expect(draft.selfieUrl).toBe('');
            expect(draft.name).toBe('Abhishek Rana');
        });

        it('blocks dashboard entry when server marks onboarding_completed=false even if fallback avatar exists', () => {
            expect(isProfileOnboardingComplete({
                onboarding_completed: false,
                gender: 'Male',
                age: 24,
                city: 'Delhi',
                photoUrl: 'https://api.dicebear.com/7.x/initials/svg?seed=Test'
            }, false)).toBe(false);
        });

        it('allows legacy onboarded users without uploaded photos when onboarding_completed=true', () => {
            expect(isProfileOnboardingComplete({
                onboarding_completed: true,
                gender: 'Male',
                age: 32,
                city: 'Bangalore'
            }, false)).toBe(true);
        });

        it('routes un-onboarded authenticated users on /login back to /onboarding instead of /dashboard', () => {
            expect(resolveAuthenticatedRedirectPath(null, JSON.stringify({ id: 'u1', onboarding_completed: false }))).toBe('/onboarding');
            expect(resolveAuthenticatedRedirectPath('true', JSON.stringify({ id: 'u1', onboarding_completed: false }))).toBe('/dashboard');
            expect(resolveAuthenticatedRedirectPath(null, JSON.stringify({ id: 'u1', onboarding_completed: true }))).toBe('/dashboard');
        });
    });

    describe('Photo-required 403 action prompt helper', () => {
        it('detects structured requiresPhoto errors and fallback photo-gate messages', () => {
            expect(isPhotoRequiredError({ data: { requiresPhoto: true }, message: 'Blocked' })).toBe(true);
            expect(isPhotoRequiredError({ message: 'Please upload at least one real profile photo before sending connection requests.' })).toBe(true);
            expect(isPhotoRequiredError({ message: 'Network timeout' })).toBe(false);
        });

        it('triggers error toast with Upload Photo action and navigates smoothly', () => {
            const toastCalls: Array<{ msg: string; action?: { label: string; onClick: () => void } }> = [];
            let navigated = false;

            const handled = notifyIfPhotoRequired(
                { data: { requiresPhoto: true }, message: 'Please upload at least one real profile photo before waving.' },
                { error: (msg, action) => toastCalls.push({ msg, action }) },
                () => { navigated = true; }
            );

            expect(handled).toBe(true);
            expect(toastCalls).toHaveLength(1);
            expect(toastCalls[0].action?.label).toBe('Upload Photo');
            toastCalls[0].action?.onClick();
            expect(navigated).toBe(true);
        });
    });

    describe('GPS detection & reverse-geocode fallback', () => {
        const origWindow = (global as any).window;
        const origNavigator = (global as any).navigator;
        const origFetch = global.fetch;

        afterEach(() => {
            (global as any).window = origWindow;
            (global as any).navigator = origNavigator;
            global.fetch = origFetch;
        });

        it('uses direct api-bdc.io endpoint and retries low-accuracy GPS on timeout', async () => {
            const getCurrentPosition = jest.fn()
                .mockImplementationOnce((_ok: any, err: any) => err({ code: 3 }))
                .mockImplementationOnce((ok: any) => ok({ coords: { latitude: 17.385, longitude: 78.4867 } }));

            (global as any).window = {};
            (global as any).navigator = { geolocation: { getCurrentPosition } };
            global.fetch = jest.fn().mockResolvedValue({
                ok: true,
                json: async () => ({
                    city: 'Hyderabad',
                    principalSubdivision: 'Telangana',
                    countryName: 'India',
                    countryCode: 'IN',
                    localityInfo: { administrative: [{ name: 'Hyderabad district', adminLevel: 5 }] }
                })
            }) as any;

            const result = await detectGpsOrIpLocation();
            expect(getCurrentPosition).toHaveBeenCalledTimes(2);
            expect(getCurrentPosition.mock.calls[0][2].enableHighAccuracy).toBe(true);
            expect(getCurrentPosition.mock.calls[1][2].enableHighAccuracy).toBe(false);
            expect((global.fetch as jest.Mock).mock.calls[0][0]).toContain('https://api-bdc.io/data/reverse-geocode-client');
            expect(result.permissionDenied).toBe(false);
            expect(result.location).toMatchObject({
                city: 'Hyderabad',
                state: 'Telangana',
                country: 'India',
                source: 'gps',
                lat: 17.385,
                lng: 78.4867
            });
        });

        it('does not hardcode India when GPS returns coordinates but reverse-geocoding fails', async () => {
            const getCurrentPosition = jest.fn()
                .mockImplementationOnce((ok: any) => ok({ coords: { latitude: 51.5072, longitude: -0.1276 } }));

            (global as any).window = {};
            (global as any).navigator = { geolocation: { getCurrentPosition } };
            global.fetch = jest.fn().mockRejectedValue(new Error('network error')) as any;

            const result = await detectGpsOrIpLocation();
            expect(result.permissionDenied).toBe(false);
            expect(result.location).toMatchObject({
                city: '',
                state: '',
                country: '',
                source: 'gps',
                lat: 51.5072,
                lng: -0.1276
            });
        });
    });
});

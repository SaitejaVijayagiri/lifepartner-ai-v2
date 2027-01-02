'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Sparkles, Eye, Lock, Heart, Search, X, SlidersHorizontal, MapPin, Globe, Navigation, Compass, ShieldCheck, Wand2, Loader2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { api } from '@/lib/api';
import { useToast } from '@/components/ui/Toast';
import { filterActiveStories, filterActive24hStories, isProfilePhotoBlurred, isProfileVerified } from '@/lib/utils';
import VerificationBadge from '@/components/VerificationBadge';
import { FilterState, DEFAULT_FILTERS, GLOBAL_COUNTRIES, hasCustomFilterState, countActiveFilters } from '@/components/FilterModal';
import { useSocket } from '@/context/SocketContext';
import { detectVisitorGeo } from '@/lib/geoDetect';

const EDUCATION_CLIENT_SYNONYMS: Record<string, string[]> = {
    'high school': ['high school', '12th', 'secondary', 'diploma'],
    "bachelor's": ['bachelor', 'bachelors', "bachelor's", 'b.tech', 'btech', 'b.e', 'b.sc', 'bsc', 'b.com', 'bcom', 'bba', 'bca', 'graduate', 'undergraduate'],
    "master's": ['master', 'masters', "master's", 'm.tech', 'mtech', 'mba', 'm.s', 'm.sc', 'msc', 'm.com', 'mca', 'postgraduate', 'post graduate'],
    'phd': ['phd', 'ph.d', 'doctorate', 'doctoral'],
    'professional degree': ['mbbs', 'md', 'ms', 'llb', 'llm', 'chartered accountant', 'cpa', 'cfa', 'bds', 'mds']
};

function formatLocationString(loc: any): string {
    if (!loc) return '';
    if (typeof loc === 'string') return loc;
    if (typeof loc === 'object') {
        const parts = [loc.city, loc.district, loc.state].filter(Boolean);
        if (parts.length > 0) return parts.join(', ');
        if (loc.country) return loc.country;
    }
    return '';
}

import MatchCard from '@/components/MatchCard';
// Dynamically import heavy modals only when requested
const StoryModal = dynamic(() => import('@/components/StoryModal'));
const StoryCreator = dynamic(() => import('@/components/StoryCreator'), { ssr: false });
const HostSpeedDateModal = dynamic(() => import('@/components/HostSpeedDateModal'), { ssr: false });

interface MatchesTabProps {
    currentUser: any;
    setCurrentUser: React.Dispatch<React.SetStateAction<any>>;
    matches: any[];
    setMatches: React.Dispatch<React.SetStateAction<any[]>>;
    fetchMatches: (
        pageNum?: number,
        opts?: { scope?: 'all' | 'nearby' | 'country' | 'international'; country?: string; lat?: number; lng?: number }
    ) => Promise<void>;
    hasMore: boolean;
    loadingMore: boolean;
    page: number;
    activeFilters: FilterState | null;
    setActiveFilters: React.Dispatch<React.SetStateAction<FilterState | null>>;
    setSelectedProfile: (profile: any) => void;
    setSelectedKundli: (kundli: any) => void;
    setGiftData: (gift: any) => void;
    connections: any[];
    openChat: (conn: any) => void;
    setActiveTab: (tab: string) => void;
    setShowCoinStore: (show: boolean) => void;
    setShowSpeedDatingLobby: (show: boolean) => void;
    onOpenFilters?: () => void;
}

export default function MatchesTab({
    currentUser,
    setCurrentUser,
    matches,
    setMatches,
    fetchMatches,
    hasMore,
    loadingMore,
    page,
    activeFilters,
    setActiveFilters,
    setSelectedProfile,
    setSelectedKundli,
    setGiftData,
    connections,
    openChat,
    setActiveTab,
    setShowCoinStore,
    setShowSpeedDatingLobby,
    onOpenFilters
}: MatchesTabProps) {
    const toast = useToast();
    const [loading, setLoading] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearching, setIsSearching] = useState(false);
    const [aiFilters, setAiFilters] = useState<any>(null);
    const [searchMeta, setSearchMeta] = useState<{ strictCount?: number; isBroadFallback?: boolean }>({});
    const [showHostModal, setShowHostModal] = useState(false);
    const [showHighlightsOnly, setShowHighlightsOnly] = useState(false);
    const [discoveryScope, setDiscoveryScope] = useState<'all' | 'nearby' | 'country' | 'international'>('all');
    const [selectedCountry, setSelectedCountry] = useState<string>('');
    const [locatingNearby, setLocatingNearby] = useState(false);

    const homeCountry = useMemo(() => {
        const saved = currentUser?.location?.country;
        if (saved && typeof saved === 'string' && saved.trim() && saved !== 'Unknown') {
            return saved.trim();
        }
        try {
            const detected = detectVisitorGeo();
            if (detected.country && detected.country !== 'Worldwide') return detected.country;
        } catch (_) {}
        return 'India';
    }, [currentUser?.location?.country]);

    const viewerHasCoords = Boolean(
        currentUser?.location?.lat &&
        currentUser?.location?.lng &&
        !(Number(currentUser.location.lat) === 0 && Number(currentUser.location.lng) === 0)
    );

    const handleScopeSelect = async (
        nextScope: 'all' | 'nearby' | 'country' | 'international',
        countryOverride?: string
    ) => {
        const targetCountry = countryOverride !== undefined
            ? countryOverride
            : (nextScope === 'country' ? homeCountry : '');

        setDiscoveryScope(nextScope);
        setSelectedCountry(targetCountry);
        setShowWorldwideOnly(nextScope === 'international');
        setLoading(true);
        try {
            await fetchMatches(1, {
                scope: nextScope,
                ...(targetCountry ? { country: targetCountry } : {})
            });
        } finally {
            setLoading(false);
        }
    };

    const handleEnableNearbyGps = () => {
        if (typeof window === 'undefined' || !navigator.geolocation) {
            toast.error('Geolocation is not supported on this device.');
            return;
        }
        setLocatingNearby(true);
        navigator.geolocation.getCurrentPosition(
            async (pos) => {
                try {
                    const { latitude, longitude } = pos.coords;
                    await api.profile.toggleLiveLocation(true, { lat: latitude, lng: longitude });
                    setCurrentUser((prev: any) => prev ? ({
                        ...prev,
                        location: {
                            ...(prev.location || {}),
                            lat: latitude,
                            lng: longitude,
                            live_enabled: true
                        }
                    }) : prev);
                    setDiscoveryScope('nearby');
                    setSelectedCountry('');
                    await fetchMatches(1, { scope: 'nearby', lat: latitude, lng: longitude });
                    toast.success('GPS updated! Showing closest verified matches first.');
                } catch (err: any) {
                    toast.error(err?.message || 'Could not update GPS coordinates');
                } finally {
                    setLocatingNearby(false);
                }
            },
            () => {
                setLocatingNearby(false);
                toast.error('Location permission denied. Please enable location in browser/device settings.');
            },
            { timeout: 10000, maximumAge: 60000 }
        );
    };

    /* Story State */
    const [activeStorySet, setActiveStorySet] = useState<{
        user: any;
        stories: any[];
        initialIndex?: number;
        userQueue?: any[];
        initialQueueIndex?: number;
    } | null>(null);
    const [storyFiles, setStoryFiles] = useState<File[] | null>(null);
    const [storyPreviewUrls, setStoryPreviewUrls] = useState<string[] | null>(null);

    /* Visitors & Likes State */
    const { socket, onlineUsers = [] } = useSocket() as any;
    const [visitorsData, setVisitorsData] = useState<any>(null);
    const [whoLikedMe, setWhoLikedMe] = useState<any>(null);
    const [activeInsightModal, setActiveInsightModal] = useState<'visitors' | 'likes' | null>(null);

    const fetchVisitorsAndLikes = useCallback(() => {
        api.interactions.whoLikedMe().then(setWhoLikedMe).catch(() => {});
        api.interactions.getVisitors().then(setVisitorsData).catch(() => {});
    }, []);

    // Fetch visitors and likes on mount
    useEffect(() => {
        fetchVisitorsAndLikes();
    }, [fetchVisitorsAndLikes]);

    // Live Socket Updates for new Visitors & Likes (scoped strictly to prevent re-render flicker on chat events)
    useEffect(() => {
        if (!socket) return;

        const handleVisitorUpdate = () => {
            api.interactions.getVisitors().then(setVisitorsData).catch(() => {});
        };

        const handleLikeUpdate = () => {
            api.interactions.whoLikedMe().then(setWhoLikedMe).catch(() => {});
        };

        socket.on('visitor:new', handleVisitorUpdate);
        socket.on('like:new', handleLikeUpdate);

        return () => {
            socket.off('visitor:new', handleVisitorUpdate);
            socket.off('like:new', handleLikeUpdate);
        };
    }, [socket]);

    // Pre-fetch on scroll: triggers fetchMatches cleanly once per page before reaching bottom
    const sentinelRef = useRef<HTMLDivElement | null>(null);
    const lastTriggeredScrollRef = useRef<{ page: number; ts: number }>({ page: 0, ts: 0 });

    useEffect(() => {
        lastTriggeredScrollRef.current = { page: 0, ts: 0 };
    }, [discoveryScope, selectedCountry]);

    useEffect(() => {
        if (!hasMore || loadingMore || isSearching || Boolean(searchQuery.trim()) || Boolean(aiFilters) || hasCustomFilterState(activeFilters)) return;
        const el = sentinelRef.current;
        if (!el) return;

        const nextPage = page + 1;
        let triggered = false;

        const observer = new IntersectionObserver(
            ([entry]) => {
                if (triggered || !entry.isIntersecting || !hasMore || loadingMore) return;
                const last = lastTriggeredScrollRef.current;
                if (last.page === nextPage && Date.now() - last.ts < 3000) return;

                triggered = true;
                lastTriggeredScrollRef.current = { page: nextPage, ts: Date.now() };
                fetchMatches(nextPage);
            },
            { rootMargin: '500px' }
        );

        observer.observe(el);
        return () => observer.disconnect();
    }, [hasMore, loadingMore, page, fetchMatches, isSearching, searchQuery, aiFilters]);

    const handleStoryFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        if (files.length === 0) return;

        const hasVideo = files.some(f => f.type.startsWith('video'));
        if (hasVideo && files.length > 1) {
            toast.error("Please select only 1 video or multiple images.");
            return;
        }

        if (files.length > 10) {
            toast.error("You can select up to 10 images maximum.");
            return;
        }

        const validFiles: File[] = [];
        const previewUrls: string[] = [];
        
        for (const file of files) {
            if (file.size > 50 * 1024 * 1024) {
                toast.error(`File ${file.name} is too large (Max 50MB)`);
                continue;
            }
            validFiles.push(file);
            previewUrls.push(URL.createObjectURL(file));
        }

        if (validFiles.length > 0) {
            setStoryFiles(validFiles);
            setStoryPreviewUrls(previewUrls);
        }
    };

    const handleViewStory = (user: any) => {
        if (!user.stories || user.stories.length === 0) return;
        const validStories = filterActive24hStories(user.stories);
        if (validStories.length === 0) {
            toast.info("This story has expired.");
            return;
        }
        setActiveStorySet({
            stories: validStories,
            user: user
        });
    };

    const handleSearch = async (overrideQuery?: string) => {
        const query = (overrideQuery !== undefined ? overrideQuery : searchQuery).trim();
        const hasFilters = hasCustomFilterState(activeFilters);
        if (!query && !hasFilters) return;
        if (overrideQuery !== undefined) {
            setSearchQuery(overrideQuery);
        }
        setLoading(true);
        setIsSearching(true);
        setAiFilters(null);
        setSearchMeta({});
        try {
            const results = await api.matches.search(query, hasFilters ? activeFilters : undefined);
            setMatches(results.matches || []);
            setAiFilters(results.filters || null);
            setSearchMeta({
                strictCount: typeof results?.strict_count === 'number' ? results.strict_count : undefined,
                isBroadFallback: Boolean(results?.is_broad_fallback)
            });
            if ((results.matches || []).length === 0) {
                toast.info("No matches found for this query. Try broadening your criteria!");
            }
        } catch (error) {
            console.error(error);
            toast.error("Failed to search. Please try again.");
        } finally {
            setLoading(false);
            setIsSearching(false);
        }
    };

    const handleClearSearch = async () => {
        setSearchQuery('');
        setAiFilters(null);
        setSearchMeta({});
        setActiveFilters(null);
        setShowVerifiedOnly(false);
        setShowOnlineOnly(false);
        setShowHighlightsOnly(false);
        setShowMultiPhotoOnly(false);
        setDiscoveryScope('all');
        setSelectedCountry('');
        setShowWorldwideOnly(false);
        setLoading(true);
        try {
            await fetchMatches(1, { scope: 'all' });
            toast.success("Showing all compatible matches");
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    const handleClearSmartFiltersOnly = async () => {
        setActiveFilters(null);
        setShowVerifiedOnly(false);
        if (searchQuery.trim()) {
            setLoading(true);
            try {
                const results = await api.matches.search(searchQuery.trim());
                setMatches(results.matches || []);
                setAiFilters(results.filters || null);
                setSearchMeta({
                    strictCount: typeof results?.strict_count === 'number' ? results.strict_count : undefined,
                    isBroadFallback: Boolean(results?.is_broad_fallback)
                });
            } catch (_) {} finally {
                setLoading(false);
            }
        } else {
            setLoading(true);
            try {
                await fetchMatches(1, { scope: discoveryScope, ...(selectedCountry ? { country: selectedCountry } : {}) });
            } catch (_) {} finally {
                setLoading(false);
            }
        }
    };

    const handlePatchSmartFilter = async (patch: Partial<FilterState>) => {
        if (!activeFilters) return;
        const next: FilterState = { ...DEFAULT_FILTERS, ...activeFilters, ...patch };
        if (patch.verifiedOnly === false) setShowVerifiedOnly(false);
        if (!hasCustomFilterState(next)) {
            await handleClearSmartFiltersOnly();
            return;
        }
        setActiveFilters(next);
        setLoading(true);
        try {
            const results = await api.matches.search(searchQuery.trim(), next);
            if (Array.isArray(results?.matches)) {
                setMatches(results.matches);
                setAiFilters(results.filters || null);
                setSearchMeta({
                    strictCount: typeof results?.strict_count === 'number' ? results.strict_count : undefined,
                    isBroadFallback: Boolean(results?.is_broad_fallback)
                });
            }
        } catch (_) {} finally {
            setLoading(false);
        }
    };

    // Client-side filter function (instant feedback on loaded cards, aligned with backend rules)
    const filterMatches = (matchList: any[]) => {
        if (!hasCustomFilterState(activeFilters) || !Array.isArray(matchList)) return matchList || [];
        const af = activeFilters!;

        const safeStr = (val: any): string => {
            if (typeof val === 'string') return val;
            if (val && typeof val === 'object') return typeof val.name === 'string' ? val.name : (typeof val.value === 'string' ? val.value : '');
            return '';
        };

        return matchList.filter((match) => {
            if (!match) return false;
            const meta = match.metadata || {};

            // 0. Selfie-Verified Profiles Only
            if (af.verifiedOnly && !match.isVerified) return false;

            const age = match.age ?? meta.basics?.age ?? meta.age ?? 0;
            const heightStr = safeStr(match.height || meta.basics?.height || meta.height);
            const religionStr = (safeStr(match.religion?.religion) || safeStr(meta.religion?.religion) || safeStr(meta.background?.religion) || safeStr(match.religion)).toLowerCase();
            const casteStr = (safeStr(match.religion?.caste) || safeStr(meta.religion?.caste)).toLowerCase();
            const dietStr = (safeStr(match.lifestyle?.diet) || safeStr(meta.lifestyle?.diet) || safeStr(match.diet)).toLowerCase();
            const maritalStr = (safeStr(match.maritalStatus) || safeStr(meta.maritalStatus) || 'single').toLowerCase();
            const incomeStr = String(match.career?.income || meta.career?.income || '').toLowerCase();
            const educationStr = [match.education, match.career?.education, match.career?.educationLevel, meta.career?.educationLevel, meta.career?.education].filter(Boolean).join(' ').toLowerCase();

            const countryStr = [match.country, match.location_data?.country, meta.location?.country].filter(Boolean).join(' ').toLowerCase();
            const locStr = [
                typeof match.location === 'string' ? match.location : '',
                match.city,
                match.state,
                match.location_name,
                meta.location?.city,
                meta.location?.state,
                countryStr
            ].filter(Boolean).join(' ').toLowerCase();

            // 1. Age Filter
            if (af.ageRange && Array.isArray(af.ageRange) && af.ageRange.length >= 2) {
                if (age > 0 && (age < af.ageRange[0] || age > af.ageRange[1])) return false;
            }

            // 2. Height Filter (only when user changed from default range)
            const hasCustomHeight = Array.isArray(af.heightRange) && (af.heightRange[0] > DEFAULT_FILTERS.heightRange[0] || af.heightRange[1] < DEFAULT_FILTERS.heightRange[1]);
            if (hasCustomHeight && heightStr) {
                const parseHeight = (h: string): number => {
                    const clean = h.replace(/[^0-9.]/g, ' ').trim().split(/\s+/).map(Number);
                    if (h.includes("'") || clean.length >= 2) return (clean[0] * 12) + (clean[1] || 0);
                    if (clean[0] > 8 && clean[0] < 250) return Math.round(clean[0] / 2.54);
                    if (clean[0] < 8) return clean[0] * 12;
                    return 0;
                };
                const inches = parseHeight(heightStr);
                if (inches > 0 && (inches < af.heightRange[0] || inches > af.heightRange[1])) return false;
            }

            // 3. Marital Status
            if (af.maritalStatus && Array.isArray(af.maritalStatus) && af.maritalStatus.length > 0) {
                const normalizedFilters = af.maritalStatus.map(s => {
                    const lower = s.toLowerCase();
                    if (lower.includes('never married') || lower.includes('single')) return 'single';
                    return lower;
                });
                const normalizedStatus = maritalStr === 'never married' ? 'single' : maritalStr;
                const isMatch = normalizedFilters.some(f =>
                    normalizedStatus.includes(f) || (f === 'single' && normalizedStatus === 'single')
                );
                if (!isMatch) return false;
            }

            // 4. Education
            if (af.education && Array.isArray(af.education) && af.education.length > 0) {
                if (!educationStr) return false;
                const matchesEdu = af.education.some(req => {
                    const key = req.toLowerCase();
                    if (educationStr.includes(key)) return true;
                    const syns = EDUCATION_CLIENT_SYNONYMS[key] || [];
                    return syns.some(s => educationStr.includes(s));
                });
                if (!matchesEdu) return false;
            }

            // 5. Religion & Caste
            if (af.religions && Array.isArray(af.religions) && af.religions.length > 0) {
                if (!af.religions.some(r => religionStr.includes(r.toLowerCase()))) return false;
            }
            if (af.caste && typeof af.caste === 'string' && af.caste.trim() && !casteStr.includes(af.caste.trim().toLowerCase())) return false;

            // 6. Diet & Lifestyle
            if (af.diet && typeof af.diet === 'string') {
                const normDiet = (val: string) => {
                    const s = val.trim().toLowerCase().replace(/[\s_]+/g, '-');
                    if (s === 'veg' || s === 'vegetarian') return 'vegetarian';
                    if (s === 'non-veg' || s === 'non-vegetarian') return 'non-vegetarian';
                    return s;
                };
                const targetDiet = normDiet(af.diet);
                const actualDiet = normDiet(dietStr);
                if (!actualDiet) return false;
                if (targetDiet === 'vegetarian' && actualDiet.includes('non')) return false;
                if (actualDiet !== targetDiet && !actualDiet.includes(targetDiet)) return false;
            }
            if (af.smoking && typeof af.smoking === 'string') {
                const smoking = String(match.lifestyle?.smoking || meta.lifestyle?.smoking || 'No').trim().toLowerCase();
                if (smoking !== af.smoking.trim().toLowerCase()) return false;
            }
            if (af.drinking && typeof af.drinking === 'string') {
                const drinking = String(match.lifestyle?.drinking || meta.lifestyle?.drinking || 'No').trim().toLowerCase();
                if (drinking !== af.drinking.trim().toLowerCase()) return false;
            }

            // 7. Income
            if (af.minIncome) {
                let val = 0;
                if (incomeStr.includes('lpa') || incomeStr.includes('lakh')) {
                    const m = incomeStr.match(/([\d.]+)/);
                    val = m ? parseFloat(m[1]) : 0;
                } else {
                    const nums = incomeStr.replace(/,/g, '').match(/([\d.]+)/);
                    val = nums ? parseFloat(nums[1]) : 0;
                    if (!incomeStr.includes('k') && val > 500) val = val / 100000;
                }
                if (val < af.minIncome) return false;
            }

            // 8. Country & Location
            if (af.country && typeof af.country === 'string' && af.country.trim()) {
                const fc = af.country.trim().toLowerCase();
                const aliases = fc === 'united states' ? ['united states', 'usa']
                    : fc === 'united kingdom' ? ['united kingdom', 'uk', 'england', 'scotland']
                    : fc === 'united arab emirates' ? ['united arab emirates', 'uae', 'dubai']
                    : [fc];
                if (!aliases.some(a => countryStr.includes(a) || locStr.includes(a))) return false;
            }
            if (af.location && typeof af.location === 'string' && af.location.trim() && !locStr.includes(af.location.trim().toLowerCase())) return false;

            // 9. Mother Tongue
            if (af.motherTongue && Array.isArray(af.motherTongue) && af.motherTongue.length > 0) {
                const mt = (meta.motherTongue || match.motherTongue || '').toLowerCase();
                if (!af.motherTongue.some(lang => mt.includes(lang.toLowerCase()))) return false;
            }

            return true;
        });
    };

    const [showOnlineOnly, setShowOnlineOnly] = useState(false);
    const [showVerifiedOnly, setShowVerifiedOnly] = useState(false);
    const [showWorldwideOnly, setShowWorldwideOnly] = useState(false);
    const [showMultiPhotoOnly, setShowMultiPhotoOnly] = useState(false);

    const activeSmartFilterCount = useMemo(() => countActiveFilters(activeFilters), [activeFilters]);

    const onlineSet = useMemo(() => new Set(Array.isArray(onlineUsers) ? onlineUsers : []), [onlineUsers]);

    const connectedPartnerIds = useMemo(() => {
        return new Set(
            (Array.isArray(connections) ? connections : [])
                .filter(c => c?.matchStatus !== 'direct_pending')
                .map(c => c?.partner?.id || c?.id)
                .filter(Boolean)
        );
    }, [connections]);

    const connectionsMap = useMemo(() => {
        const map = new Map<string, any>();
        (Array.isArray(connections) ? connections : []).forEach(c => {
            const pId = c?.partner?.id || c?.id;
            if (pId) map.set(pId, c);
        });
        return map;
    }, [connections]);

    const displayMatches = useMemo(() => {
        const baseMatches = activeFilters ? filterMatches(matches) : (Array.isArray(matches) ? matches : []);
        const seenIds = new Set<string>();
        let filtered = baseMatches.filter(m => {
            if (!m) return false;
            if (m.id) {
                if (seenIds.has(m.id)) return false;
                seenIds.add(m.id);
            }
            if (showHighlightsOnly && !(m.stories || []).some((s: any) => s.isHighlight)) {
                return false;
            }
            return true;
        });

        // Strict Client-Side Gender Safety Guard: Never leak same-gender profiles into the feed
        const userGender = String(currentUser?.gender || currentUser?.metadata?.gender || '').trim().toLowerCase();
        const expectedOppositeGender = (userGender === 'female' || userGender === 'woman' || userGender === 'women' || userGender === 'f') ? 'male' : 'female';
        if (userGender) {
            filtered = filtered.filter(m => {
                const mGender = String(m.gender || m.metadata?.gender || '').trim().toLowerCase();
                if (expectedOppositeGender === 'female') {
                    if (mGender === 'male' || mGender === 'man' || mGender === 'men' || mGender === 'm') return false;
                } else if (expectedOppositeGender === 'male') {
                    if (mGender === 'female' || mGender === 'woman' || mGender === 'women' || mGender === 'f') return false;
                }
                return true;
            });
        }

        if (showOnlineOnly) {
            filtered = filtered.filter(m => Boolean((m?.id && onlineSet.has(m.id)) || m?.isOnline));
        }

        if (showVerifiedOnly) {
            filtered = filtered.filter(m => Boolean(m?.isVerified));
        }

        if (showWorldwideOnly) {
            const homeLower = homeCountry.toLowerCase();
            filtered = filtered.filter(m => Boolean(
                m.isWorldwide ||
                (m.location_data?.country && typeof m.location_data.country === 'string' && !m.location_data.country.toLowerCase().includes(homeLower)) ||
                (m.location && typeof m.location === 'string' && !m.location.toLowerCase().includes(homeLower) && m.location.includes(','))
            ));
        }

        if (showMultiPhotoOnly) {
            filtered = filtered.filter(m => {
                const photosList = Array.isArray(m?.photos) ? m.photos : [];
                const validCount = photosList.filter((p: any) =>
                    typeof p === 'string' &&
                    p.trim() &&
                    !p.includes('dicebear') &&
                    !p.includes('avatar-fallback')
                ).length;
                const hasSingle = Boolean(
                    m?.hasValidPhoto ?? (
                        (m?.photoUrl && !m.photoUrl.includes('dicebear') && !m.photoUrl.includes('avatar-fallback')) ||
                        (m?.avatar_url && !m.avatar_url.includes('dicebear') && !m.avatar_url.includes('avatar-fallback'))
                    )
                );
                return Math.max(m?.photoCount || 0, validCount, hasSingle ? 1 : 0) >= 2;
            });
        }

        // Preserve backend rank order so appended pages never shuffle or duplicate already-scrolled cards
        if (discoveryScope === 'nearby') {
            return filtered.slice().sort((a, b) => {
                const distA = typeof a?.distanceKm === 'number' ? a.distanceKm : Number.POSITIVE_INFINITY;
                const distB = typeof b?.distanceKm === 'number' ? b.distanceKm : Number.POSITIVE_INFINITY;
                return distA - distB;
            });
        }

        return filtered;
    }, [matches, activeFilters, showHighlightsOnly, showOnlineOnly, showVerifiedOnly, showWorldwideOnly, showMultiPhotoOnly, showOnlineOnly ? onlineSet : null, homeCountry, discoveryScope, currentUser?.gender, currentUser?.metadata?.gender]);

    if (loading && matches.length === 0) {
        return (
            <div className="w-full space-y-8 pb-32">
                <div className="bg-white/90 dark:bg-gray-900/90 backdrop-blur-xl p-8 rounded-3xl shadow-2xl border border-indigo-100/50 dark:border-indigo-900/50 space-y-6 text-center relative overflow-hidden">
                    <div className="absolute inset-0 bg-gradient-to-r from-indigo-500/5 via-purple-500/5 to-pink-500/5 animate-pulse"></div>
                    <div className="relative z-10 flex flex-col items-center gap-4">
                        <div className="w-16 h-16 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-2xl flex items-center justify-center shadow-lg shadow-indigo-500/30 animate-bounce">
                            <Sparkles className="text-white animate-spin-slow" size={32} />
                        </div>
                        <div>
                            <h3 className="text-xl font-bold bg-gradient-to-r from-indigo-600 to-purple-600 bg-clip-text text-transparent animate-pulse">
                                Analyzing your preferences...
                            </h3>
                            <p className="text-sm text-gray-500 mt-2">Connecting dots between query, personality, and database...</p>
                        </div>
                        <div className="flex gap-2 mt-2">
                            <span className="w-2 h-2 rounded-full bg-indigo-500 animate-[bounce_1s_infinite_0ms]"></span>
                            <span className="w-2 h-2 rounded-full bg-indigo-500 animate-[bounce_1s_infinite_200ms]"></span>
                            <span className="w-2 h-2 rounded-full bg-indigo-500 animate-[bounce_1s_infinite_400ms]"></span>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="w-full space-y-6">
            {/* AI Matchmaker Search & Filters Bar */}
            <div className="relative bg-white/90 dark:bg-gray-900/90 backdrop-blur-xl p-4 sm:p-6 rounded-3xl shadow-xl border border-white/50 dark:border-gray-800/50 space-y-3.5 overflow-hidden">
                <div className="absolute -top-10 -right-10 w-40 h-40 bg-gradient-to-br from-indigo-400/30 to-purple-500/30 rounded-full blur-3xl"></div>
                <div className="absolute -bottom-8 -left-8 w-32 h-32 bg-gradient-to-br from-pink-400/20 to-rose-500/20 rounded-full blur-2xl"></div>

                <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                        <div className="flex items-center gap-2.5">
                            <div className="p-2 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl shadow-lg shadow-indigo-500/30">
                                <Sparkles className="text-white" size={16} />
                            </div>
                            <h2 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
                                <span className="text-gradient">AI Matchmaker & Smart Filters</span>
                            </h2>
                        </div>
                        <p className="text-xs text-gray-500 ml-9 mt-0.5">Search by Name, Profile ID (e.g. LP-8291A), or describe your ideal partner</p>
                    </div>

                    {/* Integrated Visitors & Likes Insights Pills */}
                    <div className="flex flex-wrap items-center gap-2 ml-9 sm:ml-0">
                        {visitorsData && visitorsData.visitors?.length > 0 && (
                            <button
                                onClick={() => setActiveInsightModal('visitors')}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/40 dark:to-indigo-950/40 border border-blue-200/60 dark:border-blue-800/40 text-blue-700 dark:text-blue-300 hover:scale-105 transition-all text-[11px] font-extrabold shadow-sm group"
                            >
                                <Eye size={13} className="text-blue-500 group-hover:animate-pulse" />
                                <span>Visitors ({visitorsData.visitors.length})</span>
                            </button>
                        )}

                        {whoLikedMe && whoLikedMe.totalLikes > 0 && (
                            <button
                                onClick={() => setActiveInsightModal('likes')}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gradient-to-r from-pink-50 to-rose-50 dark:from-pink-950/40 dark:to-rose-950/40 border border-pink-200/60 dark:border-pink-800/40 text-pink-700 dark:text-pink-300 hover:scale-105 transition-all text-[11px] font-extrabold shadow-sm group"
                            >
                                <Heart size={13} className="text-pink-500 fill-pink-500 group-hover:animate-bounce" />
                                <span>Liked You ({whoLikedMe.totalLikes})</span>
                            </button>
                        )}

                        {(searchQuery || aiFilters) && (
                            <button
                                onClick={handleClearSearch}
                                className="text-xs font-semibold text-gray-500 hover:text-red-500 dark:text-gray-400 dark:hover:text-red-400 flex items-center gap-1 transition-colors px-2 py-1"
                            >
                                <X size={13} />
                                <span>Reset</span>
                            </button>
                        )}
                    </div>
                </div>

                <div className="space-y-3 relative z-10">
                    <div className="flex gap-2 relative">
                        <div className="relative flex-1">
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                                placeholder="Search by Name, Profile ID (LP-8291A), Country, or AI ('Doctor in London')..."
                                className="w-full bg-gray-50/80 dark:bg-gray-800/80 border border-gray-200/50 dark:border-gray-700/50 rounded-2xl pl-4 pr-10 py-3 text-xs md:text-sm focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-300 dark:focus:border-indigo-500 text-gray-900 dark:text-gray-100 transition-all placeholder:text-gray-400 dark:placeholder-gray-500"
                            />
                            {searchQuery && (
                                <button
                                    onClick={handleClearSearch}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1 rounded-full transition-colors"
                                    title="Clear search"
                                >
                                    <X size={14} />
                                </button>
                            )}
                        </div>
                        <button
                            onClick={() => handleSearch()}
                            disabled={loading}
                            className="bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 text-white px-4 sm:px-5 py-3 rounded-2xl font-bold text-xs md:text-sm hover:shadow-lg hover:shadow-indigo-500/40 hover:scale-[1.02] transition-all flex items-center gap-1.5 shrink-0 disabled:opacity-70 cursor-pointer"
                        >
                            <Search size={16} />
                            <span className="hidden sm:inline">{loading ? 'Searching...' : 'Search'}</span>
                        </button>
                        {onOpenFilters && (
                            <button
                                onClick={onOpenFilters}
                                className={`px-3.5 sm:px-4 py-3 rounded-2xl font-bold text-xs md:text-sm transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer relative ${
                                    activeFilters
                                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-300 dark:border-indigo-700 shadow-sm'
                                        : 'bg-gray-50 hover:bg-gray-100 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 border-gray-200/80 dark:border-gray-700'
                                }`}
                                title="Open Advanced Partner Filters"
                            >
                                <SlidersHorizontal size={16} className={activeFilters ? 'text-indigo-600 dark:text-indigo-400' : ''} />
                                <span className="hidden sm:inline">Filters</span>
                                {activeFilters && (
                                    <span className="w-2 h-2 rounded-full bg-indigo-600 dark:bg-indigo-400 animate-pulse" />
                                )}
                            </button>
                        )}
                    </div>

                    {/* Active Filters Summary Bar */}
                    {activeFilters && (
                        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 px-3.5 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/60 dark:border-indigo-800/50 text-xs">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-bold text-indigo-800 dark:text-indigo-300 mr-1">Active Filters:</span>
                                {Array.isArray(activeFilters.ageRange) && activeFilters.ageRange.length >= 2 && (
                                    <span className="px-2 py-0.5 rounded-full bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 font-semibold border border-indigo-100 dark:border-indigo-800">
                                        Age {activeFilters.ageRange[0]}–{activeFilters.ageRange[1]}
                                    </span>
                                )}
                                {activeFilters.country && (
                                    <span className="px-2 py-0.5 rounded-full bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 font-semibold border border-indigo-100 dark:border-indigo-800">
                                        🌍 {activeFilters.country}
                                    </span>
                                )}
                                {activeFilters.location && (
                                    <span className="px-2 py-0.5 rounded-full bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 font-semibold border border-indigo-100 dark:border-indigo-800">
                                        📍 {activeFilters.location}
                                    </span>
                                )}
                                {Array.isArray(activeFilters.religions) && activeFilters.religions.length > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 font-semibold border border-indigo-100 dark:border-indigo-800">
                                        🕉️ {activeFilters.religions.join(', ')}
                                    </span>
                                )}
                                {Array.isArray(activeFilters.maritalStatus) && activeFilters.maritalStatus.length > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 font-semibold border border-indigo-100 dark:border-indigo-800">
                                        💍 {activeFilters.maritalStatus.join(', ')}
                                    </span>
                                )}
                                {activeFilters.diet && (
                                    <span className="px-2 py-0.5 rounded-full bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 font-semibold border border-indigo-100 dark:border-indigo-800">
                                        🥗 {activeFilters.diet}
                                    </span>
                                )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                {onOpenFilters && (
                                    <button
                                        onClick={onOpenFilters}
                                        className="font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                                    >
                                        Edit
                                    </button>
                                )}
                                <button
                                    onClick={handleClearSmartFiltersOnly}
                                    className="font-bold text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-0.5"
                                >
                                    <X size={12} /> Clear All
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Global & Local Discovery Scope Bar (All / Nearby / My Country / International / Country Picker) */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                            onClick={() => handleScopeSelect('all')}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
                                discoveryScope === 'all' && !selectedCountry
                                    ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-500/25'
                                    : 'bg-gray-50 dark:bg-gray-800/90 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700'
                            }`}
                        >
                            <Globe size={13} />
                            <span>All Users</span>
                        </button>

                        <button
                            onClick={() => handleScopeSelect('nearby')}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
                                discoveryScope === 'nearby'
                                    ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-500/25'
                                    : 'bg-gray-50 dark:bg-gray-800/90 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700'
                            }`}
                        >
                            <MapPin size={13} />
                            <span>Nearby Me</span>
                        </button>

                        <button
                            onClick={() => handleScopeSelect('country', homeCountry)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
                                discoveryScope === 'country' && selectedCountry === homeCountry
                                    ? 'bg-violet-600 text-white border-violet-500 shadow-md shadow-violet-500/25'
                                    : 'bg-gray-50 dark:bg-gray-800/90 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700'
                            }`}
                        >
                            <Compass size={13} />
                            <span>My Country ({homeCountry})</span>
                        </button>

                        <button
                            onClick={() => handleScopeSelect('international')}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer ${
                                discoveryScope === 'international'
                                    ? 'bg-blue-600 text-white border-blue-500 shadow-md shadow-blue-500/25'
                                    : 'bg-gray-50 dark:bg-gray-800/90 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700'
                            }`}
                        >
                            <span>✈️</span>
                            <span>International</span>
                        </button>

                        <select
                            aria-label="Browse by Country"
                            value={selectedCountry}
                            onChange={(e) => {
                                const val = e.target.value;
                                if (!val) {
                                    handleScopeSelect('all', '');
                                } else {
                                    handleScopeSelect('country', val);
                                }
                            }}
                            className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-gray-50 dark:bg-gray-800/90 text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700 focus:ring-2 focus:ring-indigo-500/30 outline-none cursor-pointer"
                        >
                            <option value="">🌐 Browse Any Country</option>
                            <option value="India">🇮🇳 India (Verified Brides & Singles)</option>
                            {GLOBAL_COUNTRIES.filter(c => c !== 'India').map((c) => (
                                <option key={c} value={c}>{c}</option>
                            ))}
                        </select>

                        <button
                            onClick={() => setActiveTab('map')}
                            className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-all flex items-center gap-1 cursor-pointer ml-auto"
                        >
                            <Navigation size={12} />
                            <span>Live Map</span>
                        </button>
                    </div>

                    {/* Nearby GPS Helper Banner (when Nearby selected without GPS coords yet) */}
                    {discoveryScope === 'nearby' && !viewerHasCoords && (
                        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 px-3.5 rounded-2xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs">
                            <span className="text-emerald-800 dark:text-emerald-200 font-semibold flex items-center gap-1.5">
                                <MapPin size={14} className="text-emerald-600 shrink-0" />
                                Enable GPS for exact km distance sorting near you (currently sorted by your city/region).
                            </span>
                            <button
                                onClick={handleEnableNearbyGps}
                                disabled={locatingNearby}
                                className="px-3 py-1 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition-all cursor-pointer disabled:opacity-60 shrink-0"
                            >
                                {locatingNearby ? 'Locating...' : '📍 Use My Live GPS'}
                            </button>
                        </div>
                    )}

                    {/* Quick Prompts & Gender Chips & Online Filter */}
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <button
                            onClick={() => setShowOnlineOnly(!showOnlineOnly)}
                            className={`px-3 py-1 rounded-full transition-all font-bold flex items-center gap-1 border ${
                                showOnlineOnly
                                    ? 'bg-emerald-500 text-white border-emerald-400 shadow-md shadow-emerald-500/20 scale-105'
                                    : 'bg-emerald-50/80 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/50 hover:bg-emerald-100'
                            }`}
                        >
                            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                            <span>{showOnlineOnly ? 'Showing 🟢 Online Only' : '🟢 Online Members'}</span>
                        </button>

                        <button
                            onClick={() => setShowHighlightsOnly(!showHighlightsOnly)}
                            className={`px-3 py-1 rounded-full transition-all font-bold flex items-center gap-1 border cursor-pointer ${
                                showHighlightsOnly
                                    ? 'bg-amber-500 text-white border-amber-400 shadow-md shadow-amber-500/20 scale-105'
                                    : 'bg-amber-50/80 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/50 hover:bg-amber-100'
                            }`}
                        >
                            <span>⭐</span>
                            <span>{showHighlightsOnly ? 'Showing ⭐ Highlights' : '⭐ Story Highlights'}</span>
                        </button>

                        <button
                            onClick={() => {
                                const next = !showWorldwideOnly;
                                setShowWorldwideOnly(next);
                                handleScopeSelect(next ? 'international' : 'all');
                            }}
                            className={`px-3 py-1 rounded-full transition-all font-bold flex items-center gap-1 border cursor-pointer ${
                                showWorldwideOnly
                                    ? 'bg-blue-600 text-white border-blue-400 shadow-md shadow-blue-500/20 scale-105'
                                    : 'bg-blue-50/80 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800/50 hover:bg-blue-100'
                            }`}
                        >
                            <span>🌍</span>
                            <span>{showWorldwideOnly ? 'Showing Outside My Country' : `🌍 Outside ${homeCountry}`}</span>
                        </button>

                        <button
                            onClick={() => setShowMultiPhotoOnly(!showMultiPhotoOnly)}
                            className={`px-3 py-1 rounded-full transition-all font-bold flex items-center gap-1 border cursor-pointer ${
                                showMultiPhotoOnly
                                    ? 'bg-gradient-to-r from-pink-500 to-rose-500 text-white border-pink-400 shadow-md shadow-pink-500/20 scale-105'
                                    : 'bg-pink-50/80 dark:bg-pink-950/40 text-pink-700 dark:text-pink-300 border-pink-200 dark:border-pink-800/50 hover:bg-pink-100'
                            }`}
                        >
                            <span>📸</span>
                            <span>{showMultiPhotoOnly ? 'Showing 📸 Multi-Photo Only' : '📸 Multi-Photo Profiles'}</span>
                        </button>

                        {/* Quick Action Chips */}
                        <button
                            onClick={() => setSearchQuery("LP-")}
                            className="bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/40 dark:hover:bg-purple-900/50 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 px-2.5 py-1 rounded-full transition-all font-semibold active:scale-95"
                        >
                            🆔 Search by ID
                        </button>

                        {['Doctor / Healthcare', 'Software Engineer', 'Loves Travel', 'Fitness & Yoga'].map(prompt => (
                            <button
                                key={prompt}
                                onClick={() => handleSearch(prompt)}
                                className="bg-indigo-50/70 hover:bg-indigo-100/80 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 px-2.5 py-1 rounded-full transition-colors font-medium active:scale-95"
                            >
                                + {prompt}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* Full View Modal for Visitors / Likes */}
            {activeInsightModal && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-md z-[3000] flex items-center justify-center p-4 animate-in fade-in duration-200">
                    <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl p-5 sm:p-6 w-full max-w-lg shadow-2xl relative space-y-4 max-h-[85vh] flex flex-col">
                        <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 pb-3">
                            <h3 className="text-lg font-black text-gray-900 dark:text-white flex items-center gap-2">
                                {activeInsightModal === 'visitors' ? (
                                    <>
                                        <Eye className="text-blue-500" size={20} />
                                        <span>Recent Profile Visitors ({visitorsData?.visitors?.length || 0})</span>
                                    </>
                                ) : (
                                    <>
                                        <Heart className="text-pink-500 fill-pink-500" size={20} />
                                        <span>Who Liked You ({whoLikedMe?.totalLikes || 0})</span>
                                    </>
                                )}
                            </h3>
                            <button
                                onClick={() => setActiveInsightModal(null)}
                                className="p-2 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                            >
                                ✕
                            </button>
                        </div>

                        <div className="overflow-y-auto no-scrollbar space-y-3 flex-1 pr-1">
                            {activeInsightModal === 'visitors' && (
                                visitorsData?.visitors?.map((visitor: any, idx: number) => {
                                    const isVBlurred = isProfilePhotoBlurred(visitor, currentUser?.id || currentUser?.userId);
                                    return (
                                    <div
                                        key={visitor.id || idx}
                                        onClick={() => {
                                            setActiveInsightModal(null);
                                            const photos = isVBlurred
                                                ? []
                                                : (Array.isArray(visitor.photos) && visitor.photos.length > 0
                                                    ? visitor.photos
                                                    : (visitor.photoUrl ? [visitor.photoUrl] : []));
                                            setSelectedProfile({
                                                ...visitor,
                                                photos,
                                                isVerified: Boolean(visitor.isVerified)
                                            });
                                            if (visitor.id) {
                                                api.profile.getById(visitor.id, isVBlurred).then((full: any) => {
                                                    if (full) {
                                                        setSelectedProfile((prev: any) => ({
                                                            ...prev,
                                                            ...full,
                                                            photos: Array.isArray(full.photos) && full.photos.length > 0 ? full.photos : (full.isBlurred ? [] : photos)
                                                        }));
                                                    }
                                                }).catch(() => {});
                                            }
                                        }}
                                        className="flex items-center justify-between p-3 rounded-2xl border transition-all bg-white dark:bg-gray-800 border-gray-100 dark:border-gray-700 hover:border-indigo-400 cursor-pointer shadow-sm"
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="relative w-12 h-12 rounded-full overflow-hidden shrink-0">
                                                <img
                                                    src={isVBlurred ? '/avatar-fallback.svg' : (visitor.photoUrl || '/avatar-fallback.svg')}
                                                    className={`w-full h-full object-cover ${isVBlurred ? 'blur-lg scale-110' : ''}`}
                                                    alt={visitor.name || ''}
                                                    onError={(e) => { (e.target as any).src = '/avatar-fallback.svg'; }}
                                                />
                                                {isVBlurred && (
                                                    <div className="absolute inset-0 bg-slate-950/50 flex items-center justify-center">
                                                        <Lock size={14} className="text-white" />
                                                    </div>
                                                )}
                                            </div>
                                            <div>
                                                <h4 className="font-bold text-sm text-gray-900 dark:text-white flex items-center gap-1">
                                                    <span className="truncate">{visitor.name}</span>
                                                    {isProfileVerified(visitor) && <VerificationBadge size={13} interactive={false} />}
                                                </h4>
                                                <p className="text-xs text-gray-500">{formatLocationString(visitor.location) || 'Member'}</p>
                                            </div>
                                        </div>
                                        <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">View Profile →</span>
                                    </div>
                                    );
                                })
                            )}

                            {activeInsightModal === 'likes' && (
                                whoLikedMe?.likes?.map((like: any, idx: number) => {
                                    const isLBlurred = isProfilePhotoBlurred(like, currentUser?.id || currentUser?.userId);
                                    return (
                                    <div
                                        key={like.id || idx}
                                        onClick={() => {
                                            setActiveInsightModal(null);
                                            const photos = isLBlurred
                                                ? []
                                                : (Array.isArray(like.photos) && like.photos.length > 0
                                                    ? like.photos
                                                    : (like.photoUrl ? [like.photoUrl] : []));
                                            setSelectedProfile({
                                                ...like,
                                                photos,
                                                isVerified: Boolean(like.isVerified)
                                            });
                                            if (like.id) {
                                                api.profile.getById(like.id, isLBlurred).then((full: any) => {
                                                    if (full) {
                                                        setSelectedProfile((prev: any) => ({
                                                            ...prev,
                                                            ...full,
                                                            photos: Array.isArray(full.photos) && full.photos.length > 0 ? full.photos : (full.isBlurred ? [] : photos)
                                                        }));
                                                    }
                                                }).catch(() => {});
                                            }
                                        }}
                                        className="flex items-center justify-between p-3 rounded-2xl border transition-all bg-white dark:bg-gray-800 border-gray-100 dark:border-gray-700 hover:border-rose-400 cursor-pointer shadow-sm"
                                    >
                                        <div className="flex items-center gap-3">
                                            <div className="relative w-12 h-12 rounded-full overflow-hidden shrink-0">
                                                <img
                                                    src={isLBlurred ? '/avatar-fallback.svg' : (like.photoUrl || '/avatar-fallback.svg')}
                                                    className={`w-full h-full object-cover ${isLBlurred ? 'blur-lg scale-110' : ''}`}
                                                    alt={like.name || ''}
                                                    onError={(e) => { (e.target as any).src = '/avatar-fallback.svg'; }}
                                                />
                                                {isLBlurred && (
                                                    <div className="absolute inset-0 bg-slate-950/50 flex items-center justify-center">
                                                        <Lock size={14} className="text-white" />
                                                    </div>
                                                )}
                                            </div>
                                            <div>
                                                <h4 className="font-bold text-sm text-gray-900 dark:text-white flex items-center gap-1">
                                                    <span className="truncate">{like.name}</span>
                                                    {isProfileVerified(like) && <VerificationBadge size={13} interactive={false} />}
                                                </h4>
                                                <p className="text-xs text-gray-500">Liked your profile</p>
                                            </div>
                                        </div>
                                        <span className="text-xs font-bold text-rose-600 dark:text-rose-400">View Profile →</span>
                                    </div>
                                    );
                                })
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* AI Feedback */}
            {aiFilters && (
                <div className="bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-indigo-950/50 dark:to-purple-950/40 border border-indigo-200/70 dark:border-indigo-800/60 rounded-2xl p-3.5 sm:p-4 animate-in fade-in slide-in-from-top-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="flex items-start gap-2.5">
                            <div className="p-2 bg-white dark:bg-slate-800 rounded-xl shadow-xs text-indigo-600 dark:text-indigo-400 shrink-0">
                                <Sparkles size={16} />
                            </div>
                            <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                    <h3 className="text-xs sm:text-sm font-black text-indigo-950 dark:text-indigo-100">
                                        {searchQuery ? 'AI Search Understood:' : 'Smart Filter Search:'}
                                    </h3>
                                    {searchMeta.isBroadFallback && (
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                            {(searchMeta.strictCount || 0) > 0
                                                ? `${searchMeta.strictCount} exact first + close suggestions`
                                                : 'Showing closest AI suggestions'}
                                        </span>
                                    )}
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[11px] text-indigo-700 dark:text-indigo-300">
                                    {(aiFilters.targetGender || aiFilters.target_gender) && (
                                        <span className="font-bold bg-white dark:bg-slate-800 px-2 py-0.5 rounded-full shadow-xs border border-indigo-100 dark:border-indigo-800">
                                            {(aiFilters.targetGender || aiFilters.target_gender) === 'Female' ? '👰 Women' : '🤵 Men'}
                                        </span>
                                    )}
                                    {(aiFilters.exactProfileId || aiFilters.exact_profile_id) && (
                                        <span className="font-bold bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300 px-2 py-0.5 rounded-full border border-purple-200 dark:border-purple-700">
                                            🆔 {aiFilters.exactProfileId || aiFilters.exact_profile_id}
                                        </span>
                                    )}
                                    {(aiFilters.exactName || aiFilters.candidate_name) && (
                                        <span className="font-bold bg-white dark:bg-slate-800 px-2 py-0.5 rounded-full border border-indigo-100 dark:border-indigo-800">
                                            👤 {aiFilters.exactName || aiFilters.candidate_name}
                                        </span>
                                    )}
                                    {aiFilters.profession && (
                                        <span className="font-bold bg-white dark:bg-slate-800 px-2 py-0.5 rounded-full border border-indigo-100 dark:border-indigo-800">
                                            💼 {String(aiFilters.profession)}
                                        </span>
                                    )}
                                    {aiFilters.location && (
                                        <span className="font-bold bg-white dark:bg-slate-800 px-2 py-0.5 rounded-full border border-indigo-100 dark:border-indigo-800">
                                            📍 {formatLocationString(aiFilters.location)}
                                        </span>
                                    )}
                                    {(aiFilters.minAge || aiFilters.maxAge) && (
                                        <span className="font-bold bg-white dark:bg-slate-800 px-2 py-0.5 rounded-full border border-indigo-100 dark:border-indigo-800">
                                            🎂 {aiFilters.minAge || 18}–{aiFilters.maxAge || 55} yrs
                                        </span>
                                    )}
                                    {aiFilters.diet && (
                                        <span className="font-bold bg-white dark:bg-slate-800 px-2 py-0.5 rounded-full border border-indigo-100 dark:border-indigo-800">
                                            🥗 {aiFilters.diet}
                                        </span>
                                    )}
                                    {aiFilters.education && (
                                        <span className="font-bold bg-white dark:bg-slate-800 px-2 py-0.5 rounded-full border border-indigo-100 dark:border-indigo-800">
                                            🎓 {Array.isArray(aiFilters.educationList) ? aiFilters.educationList.join(', ') : aiFilters.education}
                                        </span>
                                    )}
                                    {aiFilters.religion && (
                                        <span className="font-bold bg-white dark:bg-slate-800 px-2 py-0.5 rounded-full border border-indigo-100 dark:border-indigo-800">
                                            🕉️ {Array.isArray(aiFilters.religions) ? aiFilters.religions.join(', ') : aiFilters.religion}
                                        </span>
                                    )}
                                    {aiFilters.maritalStatus && (
                                        <span className="font-bold bg-white dark:bg-slate-800 px-2 py-0.5 rounded-full border border-indigo-100 dark:border-indigo-800">
                                            💍 {Array.isArray(aiFilters.maritalStatuses) ? aiFilters.maritalStatuses.join(', ') : aiFilters.maritalStatus}
                                        </span>
                                    )}
                                    {aiFilters.verifiedOnly && (
                                        <span className="font-bold bg-white dark:bg-slate-800 px-2 py-0.5 rounded-full border border-indigo-100 dark:border-indigo-800">
                                            🛡️ Selfie Verified
                                        </span>
                                    )}
                                    {Array.isArray(aiFilters.keywords) && aiFilters.keywords.length > 0 && aiFilters.keywords.map((kw: string) => (
                                        <span key={kw} className="font-bold bg-white dark:bg-slate-800 px-2 py-0.5 rounded-full border border-indigo-100 dark:border-indigo-800">
                                            ✨ {kw}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={handleClearSearch}
                            className="self-start sm:self-center shrink-0 text-xs font-bold text-gray-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 bg-white dark:bg-slate-800 hover:bg-red-50 dark:hover:bg-red-950/40 px-3 py-1.5 rounded-full border border-gray-200 dark:border-slate-700 shadow-xs transition-all flex items-center gap-1 cursor-pointer"
                        >
                            <X size={13} />
                            <span>Reset</span>
                        </button>
                    </div>
                </div>
            )}


            {/* Feed Header */}
            <div className="flex items-center justify-between px-2">
                <div>
                    <h2 className="text-xl sm:text-2xl font-heading font-bold text-foreground">
                        {searchQuery
                            ? (aiFilters ? 'AI Recommended Matches' : 'Search Results')
                            : activeSmartFilterCount > 0
                                ? 'Filtered Matches'
                                : discoveryScope === 'nearby'
                                    ? 'Nearby Singles 📍'
                                    : discoveryScope === 'country' && selectedCountry
                                        ? `Singles in ${selectedCountry}`
                                        : discoveryScope === 'international'
                                            ? 'International Matches ✈️'
                                            : 'Daily Recommendations'}
                    </h2>
                    <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                        {searchQuery
                            ? `Showing matches for "${searchQuery}"`
                            : activeSmartFilterCount > 0
                                ? `Showing profiles matching your ${activeSmartFilterCount} selected criteria`
                                : discoveryScope === 'nearby'
                                    ? 'Sorted closest to your location first'
                                    : discoveryScope === 'country' && selectedCountry
                                        ? `Verified profiles located in ${selectedCountry}`
                                        : discoveryScope === 'international'
                                            ? `Verified global members outside ${homeCountry}`
                                            : 'Handpicked global & local matches just for you ✨'}
                    </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    {(searchQuery || aiFilters || activeSmartFilterCount > 0 || discoveryScope !== 'all' || selectedCountry) && (
                        <button
                            type="button"
                            onClick={handleClearSearch}
                            className="text-xs font-bold text-gray-600 dark:text-gray-300 hover:text-red-600 dark:hover:text-red-400 bg-gray-100 hover:bg-red-50 dark:bg-gray-800 dark:hover:bg-red-950/40 px-3 py-1 rounded-full border border-gray-200 dark:border-gray-700 transition-all flex items-center gap-1 cursor-pointer"
                        >
                            <X size={12} />
                            <span>Reset</span>
                        </button>
                    )}
                    <span className="bg-indigo-50 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400 text-xs font-bold px-3 py-1 rounded-full border border-indigo-100 dark:border-indigo-800">
                        {displayMatches.length} matches
                    </span>
                </div>
            </div>

            {/* Matches Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pb-24">
                {displayMatches.map((match, idx) => {
                    if (!match) return null;
                    return (
                        <div
                            key={match.id || `match-${idx}`}
                            id={match.id ? `match-card-${match.id}` : `match-card-${idx}`}
                            data-match-id={match.id}
                            className="h-full card-premium virtualized-card"
                        >
                            <MatchCard
                                match={match}
                                priority={idx < 3}
                                onConnect={(result) => {
                                    const didConnect = Boolean(result?.connected || connectedPartnerIds.has(match.id) || match.match_status === 'received_pending');
                                    setMatches(prev => (Array.isArray(prev) ? prev.map(m =>
                                        m.id === match.id
                                            ? {
                                                ...m,
                                                match_status: didConnect
                                                    ? 'connected'
                                                    : ((m.match_status === 'connected' || m.match_status === 'accepted') ? m.match_status : 'pending'),
                                                ...(didConnect ? { isBlurred: false, incoming_interaction_id: null } : {})
                                            }
                                            : m
                                    ) : []));
                                    try { localStorage.removeItem('matches_cache_v2'); } catch (e) {}
                                }}
                                onViewProfile={() => setSelectedProfile(match)}
                                onShowKundli={(data: any) => setSelectedKundli({
                                    data,
                                    names: { me: "You", partner: match.name || "Partner" }
                                })}
                                onGift={() => setGiftData({ userId: match.id, userName: match.name || "Member" })}
                                isConnectedProp={connectedPartnerIds.has(match.id)}
                                onChat={() => {
                                    const conn = connectionsMap.get(match.id);
                                    if (openChat) {
                                        openChat(conn || {
                                            interactionId: match.interactionId || match.id,
                                            partner: {
                                                id: match.id,
                                                name: match.name || 'Match',
                                                photoUrl: match.photoUrl || (Array.isArray(match.photos) ? match.photos[0] : ''),
                                                location: typeof match.location === 'string' ? match.location : (match.location?.city || '')
                                            }
                                        });
                                    } else {
                                        setActiveTab('connections');
                                    }
                                }}
                            />
                        </div>
                    );
                })}
            </div>

            {/* Load Balancing & Infinite Stream Sentinel */}
            {hasMore && !searchQuery.trim() && !aiFilters && activeSmartFilterCount === 0 && displayMatches.length > 0 && (
                <div ref={sentinelRef} className="flex flex-col items-center justify-center mt-8 pb-20">
                    {loadingMore ? (
                        <div className="flex items-center gap-2.5 px-6 py-3 rounded-full bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 shadow-md animate-in fade-in">
                            <div className="animate-spin h-4 w-4 border-2 border-indigo-600 border-t-transparent rounded-full" />
                            <span className="text-xs font-bold text-gray-600 dark:text-gray-300">Discovering more matches...</span>
                        </div>
                    ) : (
                        <button
                            onClick={() => fetchMatches(page + 1)}
                            className="bg-white dark:bg-gray-800 border border-indigo-100 dark:border-indigo-900/60 text-indigo-600 dark:text-indigo-400 px-6 py-2.5 rounded-full text-xs font-bold shadow-sm hover:shadow-md hover:bg-indigo-50 dark:hover:bg-gray-700 transition-all flex items-center gap-2 cursor-pointer"
                        >
                            <span>Load More Matches</span>
                        </button>
                    )}
                </div>
            )}

            {/* Enhanced Empty State & Smart Fallbacks */}
            {displayMatches.length === 0 && (
                <div className="text-center py-16 px-4 bg-white/70 dark:bg-gray-800/70 backdrop-blur-md rounded-3xl border border-gray-100 dark:border-gray-700 shadow-sm space-y-4">
                    <div className="w-20 h-20 bg-gradient-to-br from-indigo-50 to-purple-50 dark:from-indigo-950/40 dark:to-purple-950/40 rounded-full flex items-center justify-center mx-auto shadow-inner border border-indigo-100/50">
                        <Search className="text-indigo-500" size={36} />
                    </div>
                    <div className="space-y-1">
                        <h3 className="text-lg font-extrabold text-gray-900 dark:text-white">
                            {activeSmartFilterCount > 0 ? 'No matches match all your active filters' : 'No Recommendations Found'}
                        </h3>
                        <p className="text-xs text-gray-500 dark:text-gray-400 max-w-sm mx-auto leading-relaxed">
                            {activeSmartFilterCount > 0
                                ? 'Your criteria might be slightly too strict. Try expanding your age, education, diet, or location preferences.'
                                : 'Try broadening your preferences or check back soon for new profiles!'}
                        </p>
                    </div>

                    {(activeSmartFilterCount > 0 || Boolean(searchQuery.trim()) || discoveryScope !== 'all' || selectedCountry) && (
                        <div className="pt-2 flex flex-wrap items-center justify-center gap-2 max-w-md mx-auto">
                            <button
                                type="button"
                                onClick={handleClearSearch}
                                className="px-5 py-2.5 rounded-full bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-black text-xs shadow-md transition-all active:scale-95 cursor-pointer"
                            >
                                🌍 View All Global Users
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* Story Viewer and Creator Modal Integration */}
            {activeStorySet && (
                <StoryModal
                    initialIndex={activeStorySet.initialIndex || 0}
                    stories={activeStorySet.stories}
                    userQueue={activeStorySet.userQueue}
                    initialQueueIndex={activeStorySet.initialQueueIndex}
                    onQueueUserChange={(nextIdx: number) => {
                        setActiveStorySet((prev) => {
                            if (!prev) return prev;
                            const nextItem = prev.userQueue?.[nextIdx];
                            return nextItem ? {
                                ...prev,
                                user: nextItem.user,
                                stories: nextItem.stories,
                                initialIndex: nextItem.initialIndex || 0,
                                initialQueueIndex: nextIdx
                            } : { ...prev, initialQueueIndex: nextIdx };
                        });
                    }}
                    user={{
                        id: activeStorySet.user?.id || activeStorySet.user?.userId || 'me',
                        name: activeStorySet.user?.name || activeStorySet.user?.full_name || 'User',
                        photoUrl: activeStorySet.user?.photoUrl || activeStorySet.user?.avatar_url || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(activeStorySet.user?.name || 'User')}`,
                        isBlurred: activeStorySet.user?.isBlurred,
                        photo_privacy: activeStorySet.user?.photo_privacy
                    }}
                    currentUser={currentUser}
                    onClose={() => {
                        setActiveStorySet(null);
                        api.profile.getMe().then(setCurrentUser).catch(() => {});
                    }}
                    onHighlightToggle={(storyId, isHighlight, highlightTitle) => {
                        setCurrentUser((prev: any) => {
                            if (!prev) return prev;
                            const updated = (prev.stories || []).map((s: any) => 
                                String(s.id) === String(storyId)
                                    ? { ...s, isHighlight, is_highlight: isHighlight, ...(highlightTitle !== undefined ? { highlightTitle } : {}) }
                                    : s
                            );
                            return { ...prev, stories: updated };
                        });
                        setActiveStorySet((prev) => {
                            if (!prev || !Array.isArray(prev.stories)) return prev;
                            const updated = prev.stories.map((s: any) => 
                                String(s.id) === String(storyId)
                                    ? { ...s, isHighlight, is_highlight: isHighlight, ...(highlightTitle !== undefined ? { highlightTitle } : {}) }
                                    : s
                            );
                            return { ...prev, stories: updated };
                        });
                        api.profile.getMe().then(setCurrentUser).catch(() => {});
                        fetchMatches(page).catch(() => {});
                    }}
                    onDelete={async (deletedId) => {
                        try {
                            await api.profile.deleteStory(deletedId);
                            if (currentUser && currentUser.stories) {
                                const remainingStories = currentUser.stories.filter((s: any) => String(s.id) !== String(deletedId));
                                setCurrentUser({ ...currentUser, stories: remainingStories });
                            }
                            setActiveStorySet((prev) => {
                                if (!prev) return null;
                                const remaining = prev.stories.filter((s: any) => String(s.id) !== String(deletedId));
                                if (remaining.length === 0) return null;
                                return { ...prev, stories: remaining };
                            });
                            api.profile.getMe().then(setCurrentUser);
                        } catch (e: any) {
                            console.error('Delete Story Error:', e);
                        }
                    }}
                    onStoryViewed={(storyId) => {
                        if (typeof window !== 'undefined' && storyId) {
                            window.dispatchEvent(new CustomEvent('story:viewed:local', { detail: { storyId } }));
                        }
                        setActiveStorySet((prev) => {
                            if (!prev || !Array.isArray(prev.stories)) return null;
                            const uid = currentUser?.id || currentUser?.userId;
                            const updatedStories = prev.stories.map((s: any) => {
                                if (s.id === storyId) {
                                    const views = s.views || [];
                                    if (uid && !views.some((v: any) => (v.userId || v.user_id) === uid)) {
                                        return { ...s, views: [...views, { userId: uid, name: currentUser?.full_name || currentUser?.name || 'You', photoUrl: currentUser?.photoUrl || '', viewedAt: new Date().toISOString() }] };
                                    }
                                }
                                return s;
                            });
                            return { ...prev, stories: updatedStories };
                        });
                    }}
                    onViewProfile={async (userId: string, userName?: string, userPhotoUrl?: string) => {
                        setActiveStorySet(null);
                        const existingMatch = matches.find((m: any) => m.id === userId);
                        if (existingMatch) {
                            setSelectedProfile(existingMatch);
                        } else {
                            setSelectedProfile({
                                id: userId,
                                name: userName || 'User',
                                photoUrl: userPhotoUrl || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(userName || 'User')}`,
                                bio: 'Loading full details...'
                            });
                            try {
                                const data = await api.profile.getById(userId);
                                if (data) setSelectedProfile(data);
                            } catch (e) {
                                console.error('Failed to load viewer profile', e);
                            }
                        }
                    }}
                />
            )}

            {storyPreviewUrls && storyFiles && (
                <StoryCreator 
                    storyFiles={storyFiles}
                    storyPreviewUrls={storyPreviewUrls}
                    onClose={() => {
                        storyPreviewUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch {} });
                        setStoryPreviewUrls(null);
                        setStoryFiles(null);
                    }}
                    onSuccess={async () => {
                        storyPreviewUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch {} });
                        setStoryFiles(null);
                        setStoryPreviewUrls(null);
                        const me = await api.profile.getMe();
                        setCurrentUser(me);
                    }}
                />
            )}
            {showHostModal && (
                <HostSpeedDateModal
                    onClose={() => setShowHostModal(false)}
                    onEventCreated={(evt) => {
                        if (evt?.status === 'upcoming' || evt?.scheduled_at) {
                            toast.success('📅 Live Speed Dating event scheduled successfully!');
                        } else {
                            toast.success('🎉 Your Live Speed Dating event is now LIVE!');
                        }
                    }}
                />
            )}
        </div>
    );
}

'use client';

import { useEffect, useState, useRef, Suspense, useMemo, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { getBackendApiUrl } from '@/lib/config';
import { api, restorePersistentAuthSession, clearPersistentAuthStorage, hasExplicitLogoutFlag } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import VideoCallModal from '@/components/VideoCallModal';
import CallHistoryModal from '@/components/CallHistoryModal';
import { useSocket } from '@/context/SocketContext';
import { useCall } from '@/context/CallContext';
import { useTheme } from 'next-themes';
import { Bell, BellOff, Search, Sparkles, Filter, Briefcase, MapPin, Ruler, Heart, Video, Users, MessageCircle, User, Check, X, Coins, LogOut, Clock, Zap, Rocket, Crown, Lock, Eye, Trash2, Coffee, Moon, Sun, Calendar, ShieldAlert, Home, Radio, Ban } from 'lucide-react';

import { Notifications, isNativePlatform } from '@/lib/notifications';
import { filterActive24hStories, hasUserUploadedPhoto } from '@/lib/utils';
import { isProfileOnboardingComplete } from '@/lib/onboardingUtils';
import dynamic from 'next/dynamic';
import { NotificationBell } from '@/components/NotificationBell';
import ProfileView from '@/components/ProfileView';
import { useToast } from '@/components/ui/Toast';
import { confirmAction, promptAction } from '@/components/ui/ConfirmDialog';
import { FilterState, hasCustomFilterState, countActiveFilters } from '@/components/FilterModal';
import { BottomNav } from '@/components/BottomNav';
import InteractiveMap from '@/components/InteractiveMap';
import SpeedDatingLobby from '@/components/SpeedDatingLobby';
import SpeedDateFeedbackModal from '@/components/SpeedDateFeedbackModal';
import AppExperienceFeedback from '@/components/AppExperienceFeedback';
import { fetchAPI } from '@/lib/api';
import { growthTracker } from '@/lib/growthTracker';
import { useVisualViewport } from '@/lib/useVisualViewport';

// Direct imports for primary dashboard tabs for 0ms instantaneous tab switching
import HomeTab from '@/components/dashboard/HomeTab';
import MatchesTab from '@/components/dashboard/MatchesTab';
import ConnectionsTab from '@/components/dashboard/ConnectionsTab';
import RequestsTab from '@/components/dashboard/RequestsTab';
import NewYear2027Banner from '@/components/dashboard/NewYear2027Banner';

// Dynamic imports for secondary features & modals loaded on demand
const LiveVideoEventsHub = dynamic(() => import('@/components/LiveVideoEventsHub'), { ssr: false });
const StoryModal = dynamic(() => import('@/components/StoryModal'), { ssr: false });
const KundliModal = dynamic(() => import('@/components/KundliModal'));
const ProfileEditor = dynamic(() => import('@/components/ProfileEditor'), { ssr: false });
const ProfileModal = dynamic(() => import('@/components/ProfileModal'));
const ChatWindow = dynamic(() => import('@/components/ChatWindow'), { ssr: false });
const CoinStoreModal = dynamic(() => import('@/components/CoinStoreModal'));
const FilterModal = dynamic(() => import('@/components/FilterModal'), { ssr: false });
const GiftModal = dynamic(() => import('@/components/GiftModal'));
const GameModal = dynamic(() => import('@/components/GameModal'));
const CommunityChat = dynamic(() => import('@/components/CommunityChat'), { ssr: false });
const MeetSpots = dynamic(() => import('@/components/MeetSpots'));
const FloatingLoveGuru = dynamic(() => import('@/components/FloatingLoveGuru'), { ssr: false });
const BlockedUsersModal = dynamic(() => import('@/components/BlockedUsersModal'), { ssr: false });
import { Capacitor } from '@capacitor/core';

// Duplicate InteractiveMap removed


/* Mock Data for Events */


export default function Dashboard() {
    return (
        <Suspense fallback={
            <div className="min-h-screen bg-slate-50 dark:bg-gray-950 p-4 sm:p-8 max-w-7xl mx-auto space-y-6 animate-pulse">
                <div className="h-16 bg-white dark:bg-gray-900 rounded-2xl border border-gray-100 dark:border-gray-800 flex items-center justify-between px-6 shadow-sm">
                    <div className="w-36 h-8 bg-gray-200 dark:bg-gray-800 rounded-xl" />
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-gray-200 dark:bg-gray-800 rounded-full" />
                        <div className="w-10 h-10 bg-gray-200 dark:bg-gray-800 rounded-full" />
                    </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="h-96 bg-white dark:bg-gray-900 rounded-3xl border border-gray-100 dark:border-gray-800 p-6 space-y-4">
                        <div className="w-full h-48 bg-gray-200 dark:bg-gray-800 rounded-2xl" />
                        <div className="w-3/4 h-6 bg-gray-200 dark:bg-gray-800 rounded-lg" />
                        <div className="w-1/2 h-4 bg-gray-200 dark:bg-gray-800 rounded-lg" />
                    </div>
                    <div className="h-96 bg-white dark:bg-gray-900 rounded-3xl border border-gray-100 dark:border-gray-800 p-6 space-y-4">
                        <div className="w-full h-48 bg-gray-200 dark:bg-gray-800 rounded-2xl" />
                        <div className="w-3/4 h-6 bg-gray-200 dark:bg-gray-800 rounded-lg" />
                        <div className="w-1/2 h-4 bg-gray-200 dark:bg-gray-800 rounded-lg" />
                    </div>
                    <div className="h-96 bg-white dark:bg-gray-900 rounded-3xl border border-gray-100 dark:border-gray-800 p-6 space-y-4">
                        <div className="w-full h-48 bg-gray-200 dark:bg-gray-800 rounded-2xl" />
                        <div className="w-3/4 h-6 bg-gray-200 dark:bg-gray-800 rounded-lg" />
                        <div className="w-1/2 h-4 bg-gray-200 dark:bg-gray-800 rounded-lg" />
                    </div>
                </div>
            </div>
        }>
            <DashboardContent />
        </Suspense>
    );
}

function DashboardContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const toast = useToast();
    const { socket, onlineUsers } = useSocket() as any;
    const { logout: authLogout } = useAuth();
    const isLoggingOutRef = useRef(false);
    const { theme, resolvedTheme, setTheme } = useTheme();
    const [mounted, setMounted] = useState(false);
    const isDarkMode = mounted && (resolvedTheme === 'dark' || theme === 'dark');
    const [matches, setMatches] = useState<any[]>([]);
    const [page, setPage] = useState(1);
    const [hasMore, setHasMore] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const isFetchingMatchesMoreRef = useRef(false);
    const matchesFetchSeqRef = useRef(0);
    const verifiedOrdersRef = useRef<Set<string>>(new Set());

    const dedupeMatchesById = (items: any[]) => {
        if (!Array.isArray(items)) return [];
        const seen = new Set<string>();
        return items.filter((item) => {
            const id = item?.id;
            if (!id || seen.has(id)) return false;
            seen.add(id);
            return true;
        });
    };
    const [mapProfiles, setMapProfiles] = useState<any[]>([]);
    const [mapLoading, setMapLoading] = useState(false);
    const [requests, setRequests] = useState<any[]>([]);
    const [connections, setConnections] = useState<any[]>([]);
    const [currentUser, setCurrentUser] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('home');
    // Lazy-mount secondary tabs on first visit to avoid rendering/polling 5 hidden heavy tabs at startup
    const [visitedTabs, setVisitedTabs] = useState<Set<string>>(
        () => new Set(['home'])
    );

    useEffect(() => {
        setVisitedTabs(prev => {
            if (prev.has(activeTab)) return prev;
            const next = new Set(prev);
            next.add(activeTab);
            return next;
        });
    }, [activeTab]);
    const [requestsCount, setRequestsCount] = useState(0);
    const [isEditingProfile, setIsEditingProfile] = useState(false);
    const [showCoinStore, setShowCoinStore] = useState(false);
    const [initialStoreTab, setInitialStoreTab] = useState<'coins' | 'premium'>('coins');
    const [showCallHistory, setShowCallHistory] = useState(false);
    const [showFilterModal, setShowFilterModal] = useState(false);
    const [activeFilters, setActiveFilters] = useState<FilterState | null>(null);

    const [selectedProfile, setSelectedProfile] = useState<any>(null);
    const [selectedKundli, setSelectedKundli] = useState<{ data: any, names: { me: string, partner: string } } | null>(null);

    /* Gift State */
    const [giftData, setGiftData] = useState<{ userId: string, userName: string } | null>(null);

    /* Speed Dating State */
    const [showSpeedDatingLobby, setShowSpeedDatingLobby] = useState(false);

    const [pushEnabled, setPushEnabled] = useState<boolean>(true);
    const [hidePreview, setHidePreview] = useState<boolean>(false);
    const { isMobile: isViewportMobile, isKeyboardOpen: isViewportKeyboardOpen } = useVisualViewport();
    const [activeStorySet, setActiveStorySet] = useState<{
        user: any;
        stories: any[];
        initialIndex?: number;
        userQueue?: any[];
        initialQueueIndex?: number;
    } | null>(null);

    useEffect(() => {
        if (typeof window !== 'undefined') {
            const localPref = localStorage.getItem('push_notifications_enabled');
            if (localPref !== null) {
                setPushEnabled(localPref !== 'false');
            } else if (currentUser?.metadata?.push_notifications_enabled !== undefined) {
                setPushEnabled(currentUser.metadata.push_notifications_enabled !== false);
            }
            setHidePreview(Notifications.getHideMessagePreview());
        }
    }, [currentUser?.metadata?.push_notifications_enabled]);

    /* Game State & Consent Modal State */
    const [gameTarget, setGameTarget] = useState<{ id: string; name: string } | null>(null);
    const [pendingGameInvite, setPendingGameInvite] = useState<{ from: string; senderName: string } | null>(null);

    /* Explicit Game Invitation Consent & Socket Listeners */
    useEffect(() => {
        if (!socket) return;

        const handleGlobalGameInvite = (data: { from: string; senderName: string }) => {
            // Ignore own invitations or if user is already in a game with this partner
            if (currentUser?.id && data.from === currentUser.id) return;
            if (gameTarget && gameTarget.id === data.from) return;

            setPendingGameInvite({ from: data.from, senderName: data.senderName });
        };

        const handleGameDecline = (data: { from: string }) => {
            toast.error("Your match declined the game invitation.");
        };

        const handleVerificationUpdated = (data: { status?: string; isVerified?: boolean; isIdVerified?: boolean; reason?: string | null }) => {
            const verified = Boolean(data?.isIdVerified ?? data?.isVerified);
            setCurrentUser((prev: any) => prev ? {
                ...prev,
                isVerified: verified,
                isIdVerified: verified,
                ...(verified ? { is_verified: true } : {})
            } : prev);
            if (verified) {
                toast.success('Your blue Selfie Verified badge is now live everywhere! 🛡️');
            } else if (data?.status === 'REJECTED') {
                toast.error(`Selfie verification needs a retry${data.reason ? `: ${data.reason}` : '.'}`);
            }
            api.profile.invalidate();
            api.profile.getMe().then(setCurrentUser).catch(() => {});
        };

        const handleLocalVerificationEvent = (evt: Event) => {
            const detail = (evt as CustomEvent)?.detail;
            if (!detail) return;
            const verified = Boolean(detail.isIdVerified ?? detail.isVerified);
            if (verified) {
                setCurrentUser((prev: any) => prev ? {
                    ...prev,
                    isVerified: true,
                    isIdVerified: true,
                    is_verified: true
                } : prev);
            }
        };

        socket.on("game_invite", handleGlobalGameInvite);
        socket.on("game_decline", handleGameDecline);
        socket.on("verification:updated", handleVerificationUpdated);
        if (typeof window !== 'undefined') {
            window.addEventListener('verification:updated', handleLocalVerificationEvent);
        }

        return () => {
            socket.off("game_invite", handleGlobalGameInvite);
            socket.off("game_decline", handleGameDecline);
            socket.off("verification:updated", handleVerificationUpdated);
            if (typeof window !== 'undefined') {
                window.removeEventListener('verification:updated', handleLocalVerificationEvent);
            }
        };
    }, [socket, toast]);

    const handleAcceptInvite = () => {
        if (!pendingGameInvite) return;
        setGameTarget({ id: pendingGameInvite.from, name: pendingGameInvite.senderName });
        if (socket) {
            socket.emit("game_accept", { to: pendingGameInvite.from });
        }
        setPendingGameInvite(null);
    };

    const handleDeclineInvite = () => {
        if (!pendingGameInvite) return;
        if (socket) {
            socket.emit("game_decline", { to: pendingGameInvite.from });
        }
        toast.info("Game invitation declined.");
        setPendingGameInvite(null);
    };

    const togglePushNotifications = async () => {
        const newState = !pushEnabled;
        setPushEnabled(newState);
        localStorage.setItem('push_notifications_enabled', String(newState));
        if (newState) {
            // Re-enable: re-initialize and register push notifications
            try {
                await Notifications.init();
                await Notifications.setupListeners();
                toast.success('Push notifications enabled!');
            } catch (e) {
                toast.error('Could not enable notifications.');
                setPushEnabled(false);
                localStorage.setItem('push_notifications_enabled', 'false');
            }
        } else {
            // Disable: remove (clear) the device token from the backend
            try {
                await Notifications.unregister();
                toast.success('Push notifications disabled.');
            } catch (e) {
                console.error('Failed to unregister token', e);
            }
        }
    };

    const toggleHideMessagePreview = async () => {
        const next = !hidePreview;
        setHidePreview(next);
        await Notifications.setHideMessagePreview(next);
        toast.success(next ? 'Message previews hidden on lock screen.' : 'Message previews visible in notifications.');
    };

    /* Chat State */
    const [selectedConnection, setSelectedConnection] = useState<any>(null);
    const { startCall } = useCall();
    const savedScrollRef = useRef<number>(0);

    // Save scroll before opening chat, restore after closing
    const openChat = (conn: any) => {
        savedScrollRef.current = window.scrollY;
        setSelectedConnection(conn);
    };

    /* Blocked Users Management */
    const [blockedUsers, setBlockedUsers] = useState<any[]>([]);
    const [showBlockedModal, setShowBlockedModal] = useState(false);
    const [loadingBlocked, setLoadingBlocked] = useState(false);
    const [unblockingId, setUnblockingId] = useState<string | null>(null);

    const fetchBlockedUsers = async () => {
        setLoadingBlocked(true);
        try {
            const data = await api.interactions.getBlockedUsers();
            setBlockedUsers(Array.isArray(data) ? data : []);
            setShowBlockedModal(true);
        } catch (e: any) {
            console.error("Error fetching blocked users:", e);
            toast.error(e?.message || "Failed to load blocked users");
        } finally {
            setLoadingBlocked(false);
        }
    };

    const handleUnblockUser = async (blockedId: string, name: string) => {
        setUnblockingId(blockedId);
        try {
            await api.interactions.unblockUser(blockedId);
            toast.success(`Unblocked ${name || 'user'}.`);
            setBlockedUsers(prev => prev.filter(u => u.blocked_id !== blockedId));
            fetchConnections();
            try { fetchMatches(1); } catch (_) {}
        } catch (e: any) {
            console.error("Error unblocking user:", e);
            toast.error(e?.message || "Failed to unblock user");
        } finally {
            setUnblockingId(null);
        }
    };

    // Profile Viewport & Scroll Retention Refs
    const savedProfileScrollRef = useRef<number>(0);
    const lastOpenedMatchIdRef = useRef<string | null>(null);
    const profileSourceTabRef = useRef<string>('matches');

    // Smoothly restore viewport and highlight the clicked match card
    const restoreMatchScroll = useCallback((targetId?: string | null, targetScrollY?: number) => {
        if (typeof window === 'undefined') return;

        const id = targetId || lastOpenedMatchIdRef.current;
        const fallbackY = targetScrollY ?? savedProfileScrollRef.current;

        const performScroll = () => {
            let scrolled = false;
            if (id) {
                const cardEl = document.getElementById(`match-card-${id}`);
                if (cardEl) {
                    cardEl.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
                    cardEl.classList.add('ring-2', 'ring-rose-500/80', 'transition-all', 'duration-500');
                    setTimeout(() => {
                        cardEl.classList.remove('ring-2', 'ring-rose-500/80');
                    }, 1800);
                    scrolled = true;
                }
            }
            if (!scrolled && typeof fallbackY === 'number' && fallbackY >= 0) {
                window.scrollTo({ top: fallbackY, behavior: 'instant' });
                scrolled = true;
            }
            return scrolled;
        };

        // Attempt immediately and across subsequent frames/delays to handle modal unmount & DOM layout
        performScroll();
        requestAnimationFrame(() => {
            performScroll();
        });
        setTimeout(() => {
            performScroll();
        }, 40);
        setTimeout(() => {
            performScroll();
        }, 120);
        setTimeout(() => {
            performScroll();
        }, 250);
    }, []);

    const handleOpenProfile = useCallback((profile: any) => {
        if (!profile) return;
        savedProfileScrollRef.current = window.scrollY || document.documentElement.scrollTop || 0;
        lastOpenedMatchIdRef.current = profile.id || profile.userId || null;
        profileSourceTabRef.current = activeTab;

        setSelectedProfile(profile);
    }, [activeTab]);

    const handleCloseProfile = useCallback((fromPopState = false) => {
        const targetId = lastOpenedMatchIdRef.current || selectedProfile?.id || selectedProfile?.userId;
        const targetScroll = savedProfileScrollRef.current;

        setSelectedProfile(null);

        // Keep user on the source tab where they opened the profile from
        if (profileSourceTabRef.current && activeTab !== profileSourceTabRef.current) {
            setActiveTab(profileSourceTabRef.current);
        }

        restoreMatchScroll(targetId, targetScroll);

        if (!fromPopState && typeof window !== 'undefined' && currentUser && !currentUser.is_premium && (currentUser.gender || '').toLowerCase() !== 'female') {
            try {
                const bridge = (window as any).AndroidBridge || (window as any).androidBridge;
                bridge?.showInterstitialAd?.();
            } catch (_) {}
        }
    }, [selectedProfile, activeTab, restoreMatchScroll, currentUser?.is_premium, currentUser?.gender]);

    // Open Profile / Match Card Helper
    const handleOpenProfileById = async (profileId: string, fallbackData?: any) => {
        if (!profileId) return;
        savedProfileScrollRef.current = window.scrollY || document.documentElement.scrollTop || 0;
        lastOpenedMatchIdRef.current = profileId;
        profileSourceTabRef.current = activeTab;
        setActiveTab('matches');

        // 1. Instant optimistic match card display (0ms)
        const existingMatch = matches.find((m: any) => m.id === profileId);
        if (existingMatch) {
            setSelectedProfile(existingMatch);
        } else if (fallbackData) {
            const fbName = fallbackData.name || fallbackData.profileName || 'Member';
            const fbPhoto = fallbackData.photoUrl || fallbackData.profilePhoto || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(fbName)}`;
            setSelectedProfile({
                id: profileId,
                userId: profileId,
                name: fbName,
                photoUrl: fbPhoto,
                photos: fallbackData.photos && fallbackData.photos.length > 0 ? fallbackData.photos : [fbPhoto],
                location: fallbackData.location || 'Member',
                profession: fallbackData.profession || '',
                age: fallbackData.age || '',
                isVerified: Boolean(fallbackData.isVerified)
            });
        }

        // 2. Fetch complete profile data for full bio, astrology, family & lifestyle details
        try {
            const fullProfile = await api.profile.getById(profileId);
            if (fullProfile) {
                setSelectedProfile((prev: any) => ({
                    ...prev,
                    ...fullProfile,
                    photos: Array.isArray(fullProfile.photos) && fullProfile.photos.length > 0
                        ? fullProfile.photos
                        : (fullProfile.photoUrl ? [fullProfile.photoUrl] : (prev?.photos || []))
                }));
            }
        } catch (e) {
            console.warn("Could not fetch full profile for", profileId, e);
        }
    };

    // Global listener for toast and notification clicks
    useEffect(() => {
        const handleOpenChatEvent = (e: any) => {
            if (e.detail && e.detail.partnerId) {
                const pId = e.detail.partnerId;
                let pName = e.detail.partnerName || '';
                let pPhoto = e.detail.partnerPhoto || '';

                if (!pName || !pPhoto || pPhoto.includes('dicebear')) {
                    const found = (Array.isArray(connections) ? connections : []).find((c: any) => 
                        c?.partner?.id === pId || c?.partner?.userId === pId || c?.interactionId === pId
                    );
                    if (found?.partner) {
                        if (!pName) pName = found.partner.name || found.partner.full_name || '';
                        if (!pPhoto || pPhoto.includes('dicebear')) pPhoto = found.partner.photoUrl || found.partner.avatar_url || '';
                    }
                }

                openChat({
                    interactionId: pId,
                    ...(e.detail.initialMessage ? { initialMessage: e.detail.initialMessage } : {}),
                    partner: {
                        id: pId,
                        name: pName,
                        photoUrl: pPhoto,
                        role: 'Online'
                    }
                });
            }
        };
        const handleChangeTabEvent = (e: any) => {
            if (e.detail && e.detail.tab) {
                if (e.detail.tab === 'jukebox') {
                    window.dispatchEvent(new CustomEvent('open-jukebox'));
                    return;
                }
                setActiveTab(e.detail.tab);
            }
        };
        const handleOpenProfileEvent = (e: any) => {
            const profileId = e.detail?.profileId || e.detail?.id;
            if (profileId) {
                handleOpenProfileById(profileId, e.detail);
            } else if (e.detail?.profile) {
                handleOpenProfile(e.detail.profile);
            }
        };

        const handleOpenStoryEvent = async (e: any) => {
            const targetUserId = e.detail?.userId || e.detail?.fromUserId;
            const targetStoryId = e.detail?.storyId;
            const ownStory = Boolean(e.detail?.ownStory);

            try {
                let targetUser: any = null;
                if (ownStory || (currentUser?.id && String(targetUserId) === String(currentUser.id))) {
                    targetUser = currentUser;
                    if (!targetUser?.stories?.length) {
                        targetUser = await api.profile.getMe().catch(() => currentUser);
                    }
                } else if (targetUserId) {
                    const matchHit = matches.find((m: any) => String(m.id) === String(targetUserId));
                    const connHit = connections.find((c: any) => String(c.partner?.id) === String(targetUserId))?.partner;
                    targetUser = (matchHit?.stories?.length ? matchHit : null)
                        || (connHit?.stories?.length ? connHit : null)
                        || await api.profile.getById(targetUserId).catch(() => null);
                }

                if (targetUser) {
                    const storiesList = filterActive24hStories(targetUser.stories || []);
                    if (storiesList.length > 0) {
                        const foundIdx = targetStoryId
                            ? storiesList.findIndex((s: any) => String(s.id) === String(targetStoryId))
                            : 0;
                        setActiveStorySet({
                            user: targetUser,
                            stories: storiesList,
                            initialIndex: foundIdx >= 0 ? foundIdx : 0
                        });
                        return;
                    }
                }
            } catch (err) {
                console.error('openStory failed:', err);
            }
            setActiveTab('home');
        };

        window.addEventListener('openChat', handleOpenChatEvent);
        window.addEventListener('changeTab', handleChangeTabEvent);
        window.addEventListener('openProfile', handleOpenProfileEvent);
        window.addEventListener('openStory', handleOpenStoryEvent);

        return () => {
            window.removeEventListener('openChat', handleOpenChatEvent);
            window.removeEventListener('changeTab', handleChangeTabEvent);
            window.removeEventListener('openProfile', handleOpenProfileEvent);
            window.removeEventListener('openStory', handleOpenStoryEvent);
        };
    }, [matches, connections, currentUser]);
    const closeChat = () => {
        setSelectedConnection(null);
        // Restore scroll on next frame after DOM updates layout
        setTimeout(() => {
            window.scrollTo({ top: savedScrollRef.current, behavior: 'instant' });
        }, 50);
    };

    // Keep refs in sync for popstate back button handler
    const dashboardStateRefs = useRef({
        selectedConnection,
        selectedProfile,
        activeStorySet,
        showCoinStore,
        showFilterModal,
        showCallHistory,
        isEditingProfile,
        selectedKundli,
        giftData,
        showSpeedDatingLobby,
        gameTarget,
        pendingGameInvite,
        activeTab,
    });

    dashboardStateRefs.current = {
        selectedConnection,
        selectedProfile,
        activeStorySet,
        showCoinStore,
        showFilterModal,
        showCallHistory,
        isEditingProfile,
        selectedKundli,
        giftData,
        showSpeedDatingLobby,
        gameTarget,
        pendingGameInvite,
        activeTab,
    };

    const lastBackPressTimeRef = useRef<number>(0);

    // Handle browser/device back button: keep user fixed in dashboard instead of falling back to landing page
    useEffect(() => {
        if (typeof window === 'undefined') return;

        // Disable automatic browser scroll restoration so popstate navigation never resets window scroll to 0
        if ('scrollRestoration' in window.history) {
            window.history.scrollRestoration = 'manual';
        }

        // Push an initial history entry so browser back button triggers popstate inside dashboard
        window.history.pushState({ inDashboard: true }, '', window.location.href);

        const handlePopState = () => {
            const current = dashboardStateRefs.current;

            // 1. Close active chat window if open
            if (current.selectedConnection) {
                closeChat();
                window.history.pushState({ inDashboard: true }, '', window.location.href);
                return;
            }

            // 2. Close profile modal if open and restore viewport to the clicked match card
            if (current.selectedProfile) {
                handleCloseProfile(true);
                window.history.pushState({ inDashboard: true }, '', window.location.href);
                return;
            }

            // 3. Close active stories if open
            if (current.activeStorySet) {
                setActiveStorySet(null);
                window.history.pushState({ inDashboard: true }, '', window.location.href);
                return;
            }

            // 4. Close any open overlays/modals
            if (
                current.showCoinStore ||
                current.showFilterModal ||
                current.showCallHistory ||
                current.isEditingProfile ||
                current.selectedKundli ||
                current.giftData ||
                current.showSpeedDatingLobby ||
                current.gameTarget ||
                current.pendingGameInvite
            ) {
                setShowCoinStore(false);
                setShowFilterModal(false);
                setShowCallHistory(false);
                setIsEditingProfile(false);
                setSelectedKundli(null);
                setGiftData(null);
                setShowSpeedDatingLobby(false);
                setGameTarget(null);
                setPendingGameInvite(null);
                window.history.pushState({ inDashboard: true }, '', window.location.href);
                return;
            }

            // 5. If on another tab, return to home tab
            if (current.activeTab !== 'home') {
                setActiveTab('home');
                window.history.pushState({ inDashboard: true }, '', window.location.href);
                return;
            }

            // 6. Already at home tab with no modals open:
            // "Press back again to exit" mobile/PWA friendly behavior
            const now = Date.now();
            if (now - lastBackPressTimeRef.current < 2000) {
                // User pressed back twice within 2 seconds: allow exit/back navigation
                return;
            } else {
                lastBackPressTimeRef.current = now;
                toast.info("Press back again to exit");
                window.history.pushState({ inDashboard: true }, '', window.location.href);
            }
        };

        window.addEventListener('popstate', handlePopState);
        return () => {
            window.removeEventListener('popstate', handlePopState);
        };
    }, []);

    // Sync active chat partner to window global and Android bridge so notifications are suppressed
    useEffect(() => {
        if (typeof window !== 'undefined') {
            // Handle both nested { partner: { id } } and flat { id } connection structures
            const partnerId = selectedConnection?.partner?.id || selectedConnection?.id || null;
            (window as any).__activeChatPartnerId = partnerId;

            const bridge = (window as any).AndroidBridge || (window as any).androidBridge;
            if (bridge && typeof bridge.setActiveChat === 'function') {
                bridge.setActiveChat(partnerId);
            }
        }
        return () => {
            if (typeof window !== 'undefined') {
                (window as any).__activeChatPartnerId = null;
                const bridge = (window as any).AndroidBridge || (window as any).androidBridge;
                if (bridge && typeof bridge.setActiveChat === 'function') {
                    bridge.setActiveChat(null);
                }
            }
        };
    }, [selectedConnection]);

    useEffect(() => {
        setMounted(true);

        const handleOpenStore = () => {
            setInitialStoreTab('coins');
            setShowCoinStore(true);
        };
        const handleOpenPremiumStore = () => {
            setInitialStoreTab('premium');
            setShowCoinStore(true);
        };
        window.addEventListener('open_coin_store', handleOpenStore);
        window.addEventListener('open_premium_store', handleOpenPremiumStore);
        return () => {
            window.removeEventListener('open_coin_store', handleOpenStore);
            window.removeEventListener('open_premium_store', handleOpenPremiumStore);
        };
    }, []);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const bridge = (window as any).AndroidBridge || (window as any).androidBridge;
        if (!bridge || typeof bridge.setBannerAdVisible !== 'function') return;
        if (!currentUser) return;
        const isVip = Boolean(currentUser?.is_premium) || (currentUser?.gender || '').toLowerCase() === 'female';
        bridge.setBannerAdVisible(!isVip);
        return () => {
            try {
                bridge.setBannerAdVisible(false);
            } catch (_) {}
        };
    }, [currentUser?.id, currentUser?.is_premium, currentUser?.gender]);

    useEffect(() => {
        if (!searchParams) return;
        const notificationId = searchParams.get('notificationId');
        const action = searchParams.get('action') || 'notification_body';
        if (notificationId) {
            const API_BASE_URL = getBackendApiUrl();
            fetch(`${API_BASE_URL}/notifications/${encodeURIComponent(notificationId)}/click`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action })
            }).catch(err => console.error('[Telemetry] Click tracking failed:', err));
        }
    }, [searchParams]);

    useEffect(() => {
        const checkAuth = async () => {
            if (isLoggingOutRef.current || hasExplicitLogoutFlag()) {
                router.replace('/login?logged_out=1');
                return;
            }
            let userId = localStorage.getItem('userId');
            let token = localStorage.getItem('token');
            if (!userId || !token || token === 'null') {
                const restored = await restorePersistentAuthSession();
                if (isLoggingOutRef.current || hasExplicitLogoutFlag()) {
                    router.replace('/login?logged_out=1');
                    return;
                }
                userId = restored?.userId || localStorage.getItem('userId');
                token = restored?.token || localStorage.getItem('token');
            }
            if (!userId && (!token || token === 'null')) {
                router.replace('/login');
                return;
            }

            // PERF: Instant paint from localStorage multi-cache before network waterfall
            try {
                const cachedMatchesStr = localStorage.getItem('matches_cache_v2');
                if (cachedMatchesStr) {
                    const { data, hasMore: cachedHasMore, ts } = JSON.parse(cachedMatchesStr);
                    // 2 minute TTL for client cache, then fallback to loading state
                    if (Date.now() - ts < 120000 && Array.isArray(data) && data.length > 0) {
                        setMatches(dedupeMatchesById(data));
                        setPage(1);
                        if (typeof cachedHasMore === 'boolean') {
                            setHasMore(cachedHasMore);
                        }
                    }
                }
            } catch (e) {
                // Ignore parse errors
            }

            try {
                const cachedConnsStr = localStorage.getItem('connections_cache_v2') || localStorage.getItem('connections_cache_v1');
                if (cachedConnsStr) {
                    const { data } = JSON.parse(cachedConnsStr);
                    if (Array.isArray(data) && data.length > 0) {
                        setConnections(data);
                        const totalUnread = data.reduce((acc: number, curr: any) => acc + (curr.unreadCount || 0), 0);
                        setUnreadMessageCount(totalUnread);
                    }
                }
            } catch (e) {}

            try {
                const cachedReqsStr = localStorage.getItem('requests_cache_v1');
                if (cachedReqsStr) {
                    const { data } = JSON.parse(cachedReqsStr);
                    if (Array.isArray(data) && data.length > 0) {
                        setRequests(data);
                        setRequestsCount(data.length);
                    }
                }
            } catch (e) {}

            // PERF: Fire profile check + matches + counts + connections + requests all in parallel
            hasFetchedConnections.current = true;
            try {
                const [profileResult, matchesResult, countsResult, connsResult, reqsResult] = await Promise.allSettled([
                    api.profile.getMe(),
                    api.matches.getAll(1, 24),
                    api.interactions.getCounts(),
                    api.interactions.getConnections(),
                    api.interactions.getRequests()
                ]);

                // Handle profile
                if (isLoggingOutRef.current || hasExplicitLogoutFlag()) {
                    router.replace('/login?logged_out=1');
                    return;
                }
                if (profileResult.status === 'rejected') {
                    const err = profileResult.reason;
                    const msg = (err?.message || '').toLowerCase();
                    if (msg.includes('401') || msg.includes('session expired') || msg.includes('unauthorized') || msg.includes('banned')) {
                        await clearPersistentAuthStorage();
                        router.replace('/login?logged_out=1');
                        return;
                    }
                    // For network errors, cold starts, transient 404/5xx, or timeouts:
                    // NEVER log the user out or redirect to /onboarding! Fall back gracefully to cached profile data.
                    console.warn("Profile fetch failed on dashboard, checking local cache:", err);
                    const storedUser = localStorage.getItem('user');
                    if (storedUser) {
                        try {
                            const parsed = JSON.parse(storedUser);
                            setCurrentUser(parsed);
                        } catch (_) {}
                        setLoading(false);
                    } else if (userId || localStorage.getItem('token')) {
                        setLoading(false);
                    } else {
                        router.push('/login');
                    }
                    return;
                }

                const profile = profileResult.value;
                if (isLoggingOutRef.current || hasExplicitLogoutFlag()) {
                    router.replace('/login?logged_out=1');
                    return;
                }
                const isCompleted = isProfileOnboardingComplete(profile, hasUserUploadedPhoto(profile));
                if (!isCompleted) {
                    try { localStorage.removeItem('onboarding_completed'); } catch (_) {}
                    router.push('/onboarding');
                    return;
                }
                try {
                    localStorage.setItem('onboarding_completed', 'true');
                } catch (_) {}
                setCurrentUser(profile);

                // Auto-sync accurate device IANA timezone to user profile for perfectly timed push notifications
                try {
                    const clientTz = Intl?.DateTimeFormat ? Intl.DateTimeFormat().resolvedOptions().timeZone : null;
                    const savedTz = profile?.metadata?.timezone || profile?.timezone;
                    if (clientTz && clientTz !== savedTz) {
                        api.profile.updateProfile({ timezone: clientTz }).catch(() => {});
                    }
                } catch (_) {}

                // Initialize Push Notifications
                if (isNativePlatform()) {
                    Notifications.init().then(() => Notifications.setupListeners()).catch(console.error);
                } else if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
                    // Only automatically initialize on web if they ALREADY granted it.
                    // Otherwise, WebPushPrompt component will handle asking them.
                    Notifications.init().then(() => Notifications.setupListeners()).catch(console.error);
                }

                // Matches - with stale-while-revalidate cache save
                if (matchesResult.status === 'fulfilled' && matchesFetchSeqRef.current === 0) {
                    const rawMatches = Array.isArray(matchesResult.value?.matches)
                        ? matchesResult.value.matches
                        : (Array.isArray(matchesResult.value) ? matchesResult.value : []);
                    const freshMatches = dedupeMatchesById(rawMatches);
                    const nextHasMore = typeof matchesResult.value?.hasMore === 'boolean'
                        ? matchesResult.value.hasMore
                        : freshMatches.length >= 24;
                    setMatches(freshMatches);
                    setPage(1);
                    setHasMore(nextHasMore);
                    try {
                        localStorage.setItem('matches_cache_v2', JSON.stringify({ data: freshMatches, hasMore: nextHasMore, ts: Date.now() }));
                    } catch (e) {}
                }

                // Connections - with stale-while-revalidate cache save
                if (connsResult.status === 'fulfilled') {
                    hasFetchedConnections.current = true;
                    const freshConns = Array.isArray(connsResult.value) ? connsResult.value : [];
                    setConnections(freshConns);
                    const totalUnread = freshConns.reduce((acc: number, curr: any) => acc + (curr.unreadCount || 0), 0);
                    setUnreadMessageCount(totalUnread);
                    try {
                        localStorage.setItem('connections_cache_v2', JSON.stringify({ data: freshConns, ts: Date.now() }));
                    } catch (_) {}
                }

                // Requests - with stale-while-revalidate cache save
                if (reqsResult.status === 'fulfilled') {
                    hasFetchedRequests.current = true;
                    const freshReqs = Array.isArray(reqsResult.value) ? reqsResult.value : [];
                    setRequests(freshReqs);
                    setRequestsCount(freshReqs.length);
                    try {
                        localStorage.setItem('requests_cache_v1', JSON.stringify({ data: freshReqs, ts: Date.now() }));
                    } catch (_) {}
                }

                setLoading(false);

                // Counts (requests badge + unread messages badge)
                if (countsResult.status === 'fulfilled') {
                    if (countsResult.value?.requestCount !== undefined) {
                        setRequestsCount(countsResult.value.requestCount);
                    }
                    if (countsResult.value?.unreadMessages !== undefined) {
                        setUnreadMessageCount(countsResult.value.unreadMessages);
                    }
                }

            } catch (err: any) {
                console.error('Auth/init error', err);
                router.push('/login');
            }
        };
        checkAuth();
    }, [router]);

    // Load saved Active Tab & Chat Connection on mount (Hydration-safe)
    useEffect(() => {
        if (typeof window !== 'undefined') {
            const savedTab = localStorage.getItem('dashboard_active_tab');
            if (savedTab && savedTab !== 'refer') {
                setActiveTab(savedTab);
            } else if (savedTab === 'refer') {
                localStorage.setItem('dashboard_active_tab', 'home');
            }
            const savedConn = localStorage.getItem('dashboard_selected_connection');
            if (savedConn) {
                try {
                    setSelectedConnection(JSON.parse(savedConn));
                } catch (e) {
                    console.error("Failed to parse saved connection from cache", e);
                }
            }
        }
    }, []);

    // Sync Active Tab to localStorage
    useEffect(() => {
        if (typeof window !== 'undefined') {
            localStorage.setItem('dashboard_active_tab', activeTab);
        }
    }, [activeTab]);

    // Sync Selected Connection to localStorage
    useEffect(() => {
        if (typeof window !== 'undefined') {
            if (selectedConnection) {
                localStorage.setItem('dashboard_selected_connection', JSON.stringify(selectedConnection));
            } else {
                localStorage.removeItem('dashboard_selected_connection');
            }
        }
    }, [selectedConnection]);

    // Check for Deep Links, Payment Return & Actions
    useEffect(() => {
        // Use hook for reactivity
        const orderId = searchParams.get('order_id');
        const action = searchParams.get('action');
        const tab = searchParams.get('tab');
        const edit = searchParams.get('edit');
        const chatId = searchParams.get('chatId');
        const partnerName = searchParams.get('partnerName') || searchParams.get('name') || searchParams.get('callerName') || searchParams.get('senderName');
        const partnerPhoto = searchParams.get('partnerPhoto') || searchParams.get('photo') || searchParams.get('callerPhoto');

        if (tab === 'refer') {
            router.push('/dashboard/refer');
            return;
        }
        if (tab) {
            setActiveTab(tab);
            if (tab === 'profile' && edit === 'true') {
                setIsEditingProfile(true);
            }
        }
        if (chatId) {
            setActiveTab('connections');

            let resolvedName = partnerName ? decodeURIComponent(partnerName) : '';
            let resolvedPhoto = partnerPhoto ? decodeURIComponent(partnerPhoto) : '';

            if (!resolvedName || !resolvedPhoto) {
                const found = (Array.isArray(connections) ? connections : []).find((c: any) => 
                    c?.partner?.id === chatId || c?.partner?.userId === chatId || c?.interactionId === chatId
                );
                if (found?.partner) {
                    if (!resolvedName) resolvedName = found.partner.name || found.partner.full_name || '';
                    if (!resolvedPhoto) resolvedPhoto = found.partner.photoUrl || found.partner.avatar_url || '';
                }
            }

            // Auto open the chat window with sender's real name and photo
            setSelectedConnection({
                interactionId: chatId,
                partner: {
                    id: chatId,
                    name: resolvedName,
                    photoUrl: resolvedPhoto
                }
            });
            
            // Clean URL without refresh
            const newUrl = new URL(window.location.href);
            newUrl.searchParams.delete('chatId');
            newUrl.searchParams.delete('name');
            newUrl.searchParams.delete('photo');
            newUrl.searchParams.delete('partnerName');
            newUrl.searchParams.delete('partnerPhoto');
            window.history.replaceState({}, '', newUrl.toString());
        }

        const viewProfileId = searchParams.get('viewProfile') || searchParams.get('profileId');
        if (viewProfileId) {
            if (tab !== 'requests' && tab !== 'connections') {
                handleOpenProfileById(viewProfileId);
            }
            const newUrl = new URL(window.location.href);
            newUrl.searchParams.delete('viewProfile');
            newUrl.searchParams.delete('profileId');
            window.history.replaceState({}, '', newUrl.toString());
        }

        if (action === 'open_premium') {
            setInitialStoreTab('premium');
            setShowCoinStore(true);
            // Clean URL without refresh
            const newUrl = new URL(window.location.href);
            newUrl.searchParams.delete('action');
            window.history.replaceState({}, '', newUrl.toString());
        }

        const paymentProvider = searchParams.get('provider');
        const paypalToken = paymentProvider === 'paypal' ? searchParams.get('token') : null;
        const effectiveOrderId = paypalToken || orderId;
        if (effectiveOrderId && !verifiedOrdersRef.current.has(effectiveOrderId)) {
            verifiedOrdersRef.current.add(effectiveOrderId);
            // Verify Payment (supports Cashfree redirect & PayPal return_url capture)
            api.payments.verifyPayment(
                paypalToken
                    ? { provider: 'paypal', orderId: paypalToken }
                    : { orderId: effectiveOrderId }
            )
                .then((res: any) => {
                    window.history.replaceState({}, '', '/dashboard');
                    if (res.success) {
                        toast.success("Payment Successful! Balance Updated.");
                        api.profile.getMe().then(setCurrentUser).catch(() => {});
                    } else {
                        toast.error(res?.error || "Payment verification failed. Please contact support if charged.");
                    }
                })
                .catch((err: any) => {
                    console.error(err);
                    toast.error(err?.message || "Payment verification failed. Please refresh or contact support.");
                });
        }
    }, [searchParams]);

    const [unreadMessageCount, setUnreadMessageCount] = useState(0);

    const primaryNavItems = useMemo(() => [
        { id: 'home', label: 'Home', icon: Home },
        { id: 'matches', label: 'Matches', icon: Heart },
        { id: 'live_events', label: 'Live Video', icon: Radio, highlight: true },
        { id: 'connections', label: 'Chat', icon: MessageCircle, badge: unreadMessageCount },
        { id: 'requests', label: 'Requests', icon: Users, badge: requestsCount },
    ], [unreadMessageCount, requestsCount]);

    const secondaryNavItems = useMemo(() => [
        { id: 'map', label: 'Live Map', icon: MapPin },
        { id: 'events', label: 'Meetups', icon: Calendar },
        { id: 'community', label: 'Lounge', icon: Coffee },
    ], []);

    const navItems = useMemo(() => [...primaryNavItems, ...secondaryNavItems], [primaryNavItems, secondaryNavItems]);

    // Fetch data based on active tab — guard against repeated re-fetches on tab switch
    // FIX: These refs prevent double-fetching within a single session, but reset on
    // component unmount so navigating away and back always loads fresh data.
    const hasFetchedRequests = useRef(false);
    const hasFetchedConnections = useRef(false);

    useEffect(() => {
        if (activeTab === 'connections') {
            fetchConnections();
        } else if (!hasFetchedConnections.current) {
            hasFetchedConnections.current = true;
            fetchConnections();
        }
        if (activeTab === 'requests') {
            fetchRequests();
        }
        if (activeTab === 'map' && mapProfiles.length === 0) fetchMapProfiles();

        const tabFeatureMap: Record<string, string> = {
            map: 'nearby_map',
            events: 'meetups',
            community: 'verified_lounge',
            live_events: 'speed_dating',
            refer: 'referrals',
            matches: 'ai_search',
            connections: 'chat_messaging',
            requests: 'match_request',
            profile: 'profile_growth'
        };
        const mappedFeature = tabFeatureMap[activeTab];
        if (mappedFeature) {
            growthTracker.trackFeature(mappedFeature, `visit_${activeTab}_tab`, {}, 10 * 60_000);
        }
    }, [activeTab]);

    useEffect(() => {
        if (selectedKundli) growthTracker.trackFeature('kundli_astrology', 'open_kundli_modal', {}, 60_000);
    }, [selectedKundli]);

    useEffect(() => {
        if (showFilterModal) growthTracker.trackFeature('ai_search', 'open_filter_modal', {}, 120_000);
    }, [showFilterModal]);

    useEffect(() => {
        if (showCoinStore) growthTracker.trackFeature('monetization', 'open_coin_store', {}, 120_000);
    }, [showCoinStore]);

    useEffect(() => {
        if (showSpeedDatingLobby) growthTracker.trackFeature('blind_chat', 'open_speed_dating_lobby', {}, 120_000);
    }, [showSpeedDatingLobby]);

    const fetchMapProfiles = async () => {
        try {
            setMapLoading(true);
            const data = await api.matches.getMapUsers();
            setMapProfiles(data.profiles || []);
        } catch (err) {
            console.error('Failed to load map users', err);
        } finally {
            setMapLoading(false);
        }
    };

    const refreshCounts = async () => {
        try {
            const reqs = await api.interactions.getRequests();
            setRequestsCount(reqs.length);
        } catch (e) { console.error(e); }
    };

    const activeDiscoveryOptsRef = useRef<{ scope?: 'all' | 'nearby' | 'country' | 'international'; country?: string; lat?: number; lng?: number }>({});

    const fetchMatches = useCallback(async (
        pageNum = 1,
        opts?: { scope?: 'all' | 'nearby' | 'country' | 'international'; country?: string; lat?: number; lng?: number }
    ) => {
        if (pageNum > 1 && isFetchingMatchesMoreRef.current) return;

        if (pageNum === 1) {
            isFetchingMatchesMoreRef.current = false;
        } else {
            isFetchingMatchesMoreRef.current = true;
        }

        const seq = ++matchesFetchSeqRef.current;

        try {
            if (opts) {
                activeDiscoveryOptsRef.current = opts;
            }
            const effectiveOpts = opts || activeDiscoveryOptsRef.current;
            if (pageNum > 1) setLoadingMore(true);
            else if (opts) setLoading(true);

            const data = await api.matches.getAll(pageNum, 24, effectiveOpts);
            if (seq !== matchesFetchSeqRef.current) return;

            const newMatches = dedupeMatchesById(Array.isArray(data?.matches) ? data.matches : []);
            const nextHasMore = typeof data?.hasMore === 'boolean'
                ? data.hasMore
                : newMatches.length >= 24;

            setHasMore(nextHasMore);

            if (pageNum === 1) {
                setMatches(newMatches);
                if (!effectiveOpts?.scope || effectiveOpts.scope === 'all') {
                    try {
                        localStorage.setItem('matches_cache_v2', JSON.stringify({ data: newMatches, hasMore: nextHasMore, ts: Date.now() }));
                    } catch (_) {}
                }
            } else if (newMatches.length === 0) {
                setHasMore(false);
            } else {
                setMatches(prev => {
                    const seenIds = new Set(prev.map((m: any) => m?.id).filter(Boolean));
                    const uniqueNew = newMatches.filter((m: any) => m?.id && !seenIds.has(m.id));
                    const merged = [...prev, ...uniqueNew];
                    if (!effectiveOpts?.scope || effectiveOpts.scope === 'all') {
                        try {
                            localStorage.setItem('matches_cache_v2', JSON.stringify({ data: merged.slice(0, 72), hasMore: nextHasMore, ts: Date.now() }));
                        } catch (_) {}
                    }
                    return merged;
                });
            }
            setPage(pageNum);
        } catch (err: any) {
            if (seq === matchesFetchSeqRef.current) {
                console.error('Failed to load matches', err);
                toast.error(err?.message || 'Failed to load more matches. Please try again.');
            }
        } finally {
            if (pageNum > 1) {
                isFetchingMatchesMoreRef.current = false;
            }
            if (seq === matchesFetchSeqRef.current) {
                setLoading(false);
                setLoadingMore(false);
            }
        }
    }, []);

    const fetchRequests = async () => {
        try {
            if (requests.length === 0) setLoading(true);
            const data = await api.interactions.getRequests();
            const fresh = Array.isArray(data) ? data : [];
            setRequests(fresh);
            setRequestsCount(fresh.length);
            try {
                localStorage.setItem('requests_cache_v1', JSON.stringify({ data: fresh, ts: Date.now() }));
            } catch (_) {}
        } catch (e: any) {
            console.error('fetchRequests error:', e);
            toast.error(`Failed to load requests: ${e.message || 'Unknown error'}`);
        } finally {
            setLoading(false);
        }
    };

    const fetchConnections = async () => {
        try {
            if (connections.length === 0) setLoading(true);
            const data = await api.interactions.getConnections();
            const fresh = Array.isArray(data) ? data : [];
            setConnections(fresh);

            // Calculate total unread
            const totalUnread = fresh.reduce((acc: number, curr: any) => acc + (curr.unreadCount || 0), 0);
            setUnreadMessageCount(totalUnread);
            try {
                localStorage.setItem('connections_cache_v2', JSON.stringify({ data: fresh, ts: Date.now() }));
            } catch (_) {}

            // Handle Push Notification Deep Link
            const urlChatId = searchParams.get('chatId');
            if (urlChatId) {
                const connToOpen = fresh.find((c: any) => c.partner?.id === urlChatId);
                if (connToOpen) {
                    setSelectedConnection(connToOpen);
                    // Clean URL
                    const newUrl = new URL(window.location.href);
                    newUrl.searchParams.delete('chatId');
                    newUrl.searchParams.delete('tab');
                    window.history.replaceState({}, '', newUrl.toString());
                }
            }
        } catch (e: any) {
            console.error('fetchConnections error:', e);
            toast.error(`Failed to load connections: ${e.message || 'Network error — check if backend is running'}`);
        } finally {
            setLoading(false);
        }
    };

    const activeTabRef = useRef(activeTab);
    activeTabRef.current = activeTab;
    const selectedConnectionRef = useRef(selectedConnection);
    selectedConnectionRef.current = selectedConnection;
    const connectionsRef = useRef(connections);
    connectionsRef.current = connections;
    const handleMessageSentActionRef = useRef<((partnerId: string, messageData?: any) => void) | null>(null);
    const handleMarkReadRef = useRef<((partnerId: string) => void) | null>(null);

    // Open chats in-place when clicking push notifications and sync inline push replies immediately
    useEffect(() => {
        if (typeof window === 'undefined') return;

        const handlePushOrSyncEvent = (raw: any) => {
            const payload = raw?.detail || raw;
            if (!payload || typeof payload !== 'object') return;

            if (payload.type === 'OPEN_CHAT_FROM_PUSH' && payload.partnerId) {
                const targetId = String(payload.partnerId);
                const matched = (Array.isArray(connectionsRef.current) ? connectionsRef.current : []).find(
                    (c: any) => c?.partner?.id === targetId || c?.partner?.userId === targetId || c?.interactionId === targetId
                );
                setActiveTab('connections');
                setSelectedConnection({
                    interactionId: matched?.interactionId || targetId,
                    partner: {
                        id: targetId,
                        name: matched?.partner?.name || matched?.partner?.full_name || payload.partnerName || '',
                        photoUrl: matched?.partner?.photoUrl || matched?.partner?.avatar_url || payload.partnerPhoto || ''
                    }
                });
                if (payload.focusReply) {
                    setTimeout(() => {
                        window.dispatchEvent(new CustomEvent('lp_native_reply_sent', {
                            detail: { type: 'FOCUS_CHAT_REPLY', partnerId: targetId }
                        }));
                    }, 300);
                }
                return;
            }

            const partnerId = payload.connId || payload.partnerId;
            if ((payload.type === 'SW_REPLY_SENT' || payload.type === 'NATIVE_REPLY_SENT' || (!payload.type && payload.text)) && partnerId) {
                handleMarkReadRef.current?.(partnerId);
                handleMessageSentActionRef.current?.(partnerId, payload.message || {
                    text: payload.text,
                    timestamp: payload.timestamp || Date.now()
                });
            }
        };

        let bc: BroadcastChannel | null = null;
        try {
            if (typeof BroadcastChannel !== 'undefined') {
                bc = new BroadcastChannel('lp_chat_sync');
                bc.onmessage = (e) => handlePushOrSyncEvent(e.data);
            }
        } catch (_) {}

        const swListener = (e: MessageEvent) => handlePushOrSyncEvent(e.data);
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.addEventListener('message', swListener);
        }
        window.addEventListener('lp_native_reply_sent', handlePushOrSyncEvent);

        return () => {
            window.removeEventListener('lp_native_reply_sent', handlePushOrSyncEvent);
            if ('serviceWorker' in navigator) {
                navigator.serviceWorker.removeEventListener('message', swListener);
            }
            if (bc) {
                try { bc.close(); } catch (_) {}
            }
        };
    }, []);

    // Real-time Message Listener for Unread Counts (registered once per socket)
    useEffect(() => {
        if (!socket) return;

        const handleNewMessage = (msg: any) => {
            const isChatting = activeTabRef.current === 'connections' && selectedConnectionRef.current?.partner?.id === msg.senderId;

            if (!isChatting) {
                setUnreadMessageCount(prev => prev + 1);
            }

            setConnections(prev => {
                const existingIndex = prev.findIndex(c => c.partner?.id === msg.senderId);

                if (existingIndex > -1) {
                    const newConns = [...prev];
                    const [targetConn] = newConns.splice(existingIndex, 1);
                    const updatedConn = {
                        ...targetConn,
                        unreadCount: isChatting ? (targetConn.unreadCount || 0) : ((targetConn.unreadCount || 0) + 1),
                        lastMessage: msg.text || msg.content,
                        lastMessageSenderId: msg.senderId,
                        latestMessageAt: msg.timestamp || msg.createdAt || new Date().toISOString()
                    };
                    return [updatedConn, ...newConns];
                }

                fetchConnections();
                return prev;
            });
        };

        const handleNewNotification = (notif: any) => {
            if (notif?.type === 'match') {
                api.profile.invalidate(notif?.fromUserId || notif?.partnerId);
                fetchConnections();
                refreshCounts();
                try { fetchMatches(1); } catch (_) {}
            } else if (notif?.type === 'request') {
                fetchRequests();
                refreshCounts();
            }
        };

        socket.on('receiveMessage', handleNewMessage);
        socket.on('notification:new', handleNewNotification);

        return () => {
            socket.off('receiveMessage', handleNewMessage);
            socket.off('notification:new', handleNewNotification);
        };
    }, [socket]);

    // Instantly remove blocked users and refresh data when blocked in chat
    useEffect(() => {
        const handleUserBlocked = (e: any) => {
            const blockedId = e?.detail?.blockedId;
            closeChat();
            if (blockedId) {
                setConnections(prev => prev.filter(c => (c.partner?.id || c.id) !== blockedId));
                setMatches(prev => prev.filter(m => m.id !== blockedId));
            }
            fetchConnections();
            try { fetchMatches(1); } catch (_) {}
        };

        window.addEventListener('userBlocked', handleUserBlocked);
        return () => {
            window.removeEventListener('userBlocked', handleUserBlocked);
        };
    }, []);

    // Handle instant read update
    const handleMarkRead = (partnerId: string) => {
        setConnections(prev => {
            const connIndex = prev.findIndex(c => c.partner?.id === partnerId);
            if (connIndex === -1) return prev;

            const oldUnread = prev[connIndex].unreadCount || 0;
            if (oldUnread === 0) return prev; // No change

            // Update global count
            setUnreadMessageCount(curr => Math.max(0, curr - oldUnread));

            // Return new connections list with 0 unread
            const newConns = [...prev];
            newConns[connIndex] = { ...newConns[connIndex], unreadCount: 0 };
            return newConns;
        });
    };

    const handleMessageSentAction = (partnerId: string, messageData?: any) => {
        setConnections(prev => {
            const existingIndex = prev.findIndex(c => c.partner?.id === partnerId);
            if (existingIndex > -1) {
                const newConns = [...prev];
                const [targetConn] = newConns.splice(existingIndex, 1);
                if (messageData) {
                    targetConn.lastMessage = typeof messageData === 'string' ? messageData : (messageData.text || messageData.content);
                    targetConn.lastMessageSenderId = currentUser?.id || currentUser?.userId;
                    targetConn.latestMessageAt = messageData.timestamp || messageData.createdAt || new Date().toISOString();
                }
                return [targetConn, ...newConns];
            }
            return prev;
        });

        // Re-fetch connections list so new chats appear instantly in Connections tab
        api.interactions.getConnections().then(setConnections).catch(() => {});
    };

    handleMarkReadRef.current = handleMarkRead;
    handleMessageSentActionRef.current = handleMessageSentAction;

    // Client-side filter function - ROBUST & AUDITED
    const filterMatches = (matchList: any[]) => {
        if (!activeFilters || !Array.isArray(matchList)) return matchList || [];

        const safeStr = (val: any): string => {
            if (typeof val === 'string') return val;
            if (val && typeof val === 'object') return typeof val.name === 'string' ? val.name : (typeof val.value === 'string' ? val.value : '');
            return '';
        };

        return matchList.filter((match) => {
            if (!match) return false;
            const meta = match.metadata || {};

            // Unified Data Accessors (Check root first, then meta)
            const age = match.age ?? meta.basics?.age ?? meta.age ?? 0;
            const heightStr = safeStr(match.height || meta.basics?.height || meta.height);
            const religionStr = (safeStr(match.religion?.religion) || safeStr(meta.religion?.religion) || safeStr(meta.background?.religion) || safeStr(match.religion)).toLowerCase();
            const casteStr = (safeStr(match.religion?.caste) || safeStr(meta.religion?.caste)).toLowerCase();
            const dietStr = (safeStr(match.lifestyle?.diet) || safeStr(meta.lifestyle?.diet) || safeStr(match.diet)).toLowerCase();
            const maritalStr = (safeStr(match.maritalStatus) || safeStr(meta.maritalStatus) || 'single').toLowerCase();
            const incomeStr = String(match.career?.income || meta.career?.income || '').toLowerCase();

            // Safe Location search across multiple fields
            const locStr = [match.city, match.state, match.location_name, meta.location?.city, meta.location?.state].filter(Boolean).join(' ').toLowerCase();

            // 0. ID-Verified Only Safety Filter
            if (activeFilters.verifiedOnly && !match.isVerified && !match.isIdVerified) return false;

            // 1. Age Filter
            if (activeFilters.ageRange && Array.isArray(activeFilters.ageRange) && activeFilters.ageRange.length >= 2) {
                if (age > 0 && (age < activeFilters.ageRange[0] || age > activeFilters.ageRange[1])) return false;
            }

            // 2. Height Filter
            if (heightStr && activeFilters.heightRange && Array.isArray(activeFilters.heightRange) && activeFilters.heightRange.length >= 2) {
                const parseHeight = (h: string): number => {
                    const clean = h.replace(/[^0-9.]/g, ' ').trim().split(/\s+/).map(Number);
                    if (h.includes("'") || clean.length >= 2) return (clean[0] * 12) + (clean[1] || 0);
                    if (clean[0] > 8 && clean[0] < 250) return Math.round(clean[0] / 2.54); // cm assumption
                    if (clean[0] < 8) return clean[0] * 12; // feet assumption
                    return 0;
                };
                const inches = parseHeight(heightStr);
                // Only filter if we successfully parsed a valid height
                if (inches > 0 && (inches < activeFilters.heightRange[0] || inches > activeFilters.heightRange[1])) return false;
            }

            // 3. Marital Status (Normalize 'Single' <-> 'Never Married')
            if (activeFilters.maritalStatus && Array.isArray(activeFilters.maritalStatus) && activeFilters.maritalStatus.length > 0) {
                const normalizedFilters = activeFilters.maritalStatus.map(s => {
                    const lower = s.toLowerCase();
                    if (lower.includes('never married') || lower.includes('single')) return 'single';
                    return lower;
                });
                const normalizedStatus = maritalStr === 'never married' ? 'single' : maritalStr;

                // Matches if status is in list OR (status is 'single' and list has 'never married')
                const isMatch = normalizedFilters.some(f =>
                    normalizedStatus.includes(f) || (f === 'single' && normalizedStatus === 'single')
                );
                if (!isMatch) return false;
            }

            // 4. Religion
            if (activeFilters.religions && Array.isArray(activeFilters.religions) && activeFilters.religions.length > 0) {
                if (!activeFilters.religions.some(r => religionStr.includes(r.toLowerCase()))) return false;
            }

            // 5. Caste
            if (activeFilters.caste && typeof activeFilters.caste === 'string' && !casteStr.includes(activeFilters.caste.toLowerCase())) return false;

            // 6. Lifestyle (Diet, Smoking, Drinking)
            if (activeFilters.diet && typeof activeFilters.diet === 'string' && !dietStr.includes(activeFilters.diet.toLowerCase())) return false;

            if (activeFilters.smoking && typeof activeFilters.smoking === 'string') {
                const smoking = (match.lifestyle?.smoking || meta.lifestyle?.smoking || 'No').toLowerCase();
                if (smoking !== activeFilters.smoking.toLowerCase()) return false;
            }
            if (activeFilters.drinking && typeof activeFilters.drinking === 'string') {
                const drinking = (match.lifestyle?.drinking || meta.lifestyle?.drinking || 'No').toLowerCase();
                if (drinking !== activeFilters.drinking.toLowerCase()) return false;
            }

            // 7. Income (Min LPA)
            if (activeFilters.minIncome) {
                let val = 0;
                // If explicitly says LPA, trust it
                if (incomeStr.toLowerCase().includes('lpa')) {
                    const match = incomeStr.match(/([\d.]+)/);
                    val = match ? parseFloat(match[0]) : 0;
                } else {
                    // Heuristic: If number > 100, assume it's raw rupees and convert to LPA
                    const nums = incomeStr.replace(/,/g, '').match(/(\d+)/);
                    val = nums ? parseInt(nums[0]) : 0;
                    if (val > 100) val = val / 100000;
                }

                if (val < activeFilters.minIncome) return false;
            }

            // 8. Location & Country
            if (activeFilters.country && typeof activeFilters.country === 'string') {
                const targetC = activeFilters.country.toLowerCase();
                const matchCountry = (match.country || meta.location?.country || '').toLowerCase();
                const matchLocName = (match.location_name || '').toLowerCase();
                const isIndia = targetC === 'india';
                const isMatch = matchCountry.includes(targetC) || 
                                matchLocName.includes(targetC) || 
                                (isIndia && (!matchCountry || matchCountry === 'india'));
                if (!isMatch) return false;
            }

            if (activeFilters.location && typeof activeFilters.location === 'string' && !locStr.includes(activeFilters.location.toLowerCase())) return false;

            // 9. Mother Tongue
            if (activeFilters.motherTongue && Array.isArray(activeFilters.motherTongue) && activeFilters.motherTongue.length > 0) {
                const mt = (meta.motherTongue || match.motherTongue || '').toLowerCase();
                if (!activeFilters.motherTongue.some(lang => mt.includes(lang.toLowerCase()))) return false;
            }

            return true;
        });
    };

    // Filtering is handled inside MatchesTab directly; omit redundant top-level pass

    // Incoming Call Listener - REMOVED (Handled by Global CallManager)
    /*
    useEffect(() => {
        if (!socket) return;
        socket.on("callUser", (data: any) => {
             // Let CallManager handle this globally to avoid double modals
             console.log("Dashboard: Handing over incoming call to CallManager");
        });
        return () => { socket.off("callUser"); };
    }, [socket]);
    */

    const clearClientSession = async () => {
        isLoggingOutRef.current = true;
        try {
            [
                'dashboard_active_tab',
                'dashboard_selected_connection',
                'matches_cache_v2',
                'connections_cache_v2',
                'connections_cache_v1',
                'requests_cache_v1',
                'stories_feed_cache_v1',
            ].forEach((key) => localStorage.removeItem(key));
        } catch (_) {}
        try {
            await authLogout();
        } catch (_) {
            router.replace('/login?logged_out=1');
        }
    };

    const handleLogout = async () => {
        const ok = await confirmAction({
            title: 'Log Out?',
            message: 'Are you sure you want to log out of your account?',
            confirmLabel: 'Log Out',
            variant: 'primary'
        });
        if (ok) {
            await clearClientSession();
        }
    };

    const handleDeactivateAccount = async () => {
        const ok = await confirmAction({
            title: 'Deactivate Account for 15 Days?',
            message: 'This will temporarily hide your profile, reels, and stories from other users. You can reactivate it at any time by logging back in.',
            confirmLabel: 'Deactivate',
            variant: 'danger'
        });
        if (ok) {
            try {
                await api.profile.deactivateAccount(15);
                toast.success("Account deactivated successfully.");
                await clearClientSession();
            } catch (err: any) {
                toast.error(err.message || "Failed to deactivate account.");
            }
        }
    };

    const handleDeleteAccount = async () => {
        const confirmName = await promptAction({
            title: 'Delete Account Permanently?',
            message: "WARNING: This will permanently delete your account, matches, messages, and all data. This action is irreversible.",
            requiredText: 'DELETE',
            confirmLabel: 'Delete Permanently',
            variant: 'danger'
        });
        if (confirmName === 'DELETE') {
            try {
                await api.profile.deleteAccount();
                toast.success("Your account has been permanently deleted.");
                await clearClientSession();
            } catch (err: any) {
                toast.error(err.message || "Failed to delete account.");
            }
        } else if (confirmName !== null) {
            toast.error("Confirmation text did not match. Deletion cancelled.");
        }
    };

    const handleToggleSettingsLiveLocation = async () => {
        const isCurrentlyEnabled = currentUser?.location?.live_enabled !== false;
        const nextState = !isCurrentlyEnabled;
        try {
            if (nextState) {
                // Turning ON: Attempt high-accuracy GPS update
                if (typeof window !== 'undefined' && navigator.geolocation) {
                    navigator.geolocation.getCurrentPosition(
                        async (pos) => {
                            try {
                                const { latitude, longitude } = pos.coords;
                                await api.profile.toggleLiveLocation(true, { lat: latitude, lng: longitude });
                                toast.success("Live Location enabled! Visible on the map radar.");
                                setCurrentUser((prev: any) => ({
                                    ...prev,
                                    location: { ...(prev?.location || {}), lat: latitude, lng: longitude, live_enabled: true }
                                }));
                            } catch (e: any) {
                                toast.error(e?.message || "Failed to update location");
                            }
                        },
                        async () => {
                            await api.profile.toggleLiveLocation(true);
                            toast.success("Live Location enabled with profile location.");
                            setCurrentUser((prev: any) => ({
                                ...prev,
                                location: { ...(prev?.location || {}), live_enabled: true }
                            }));
                        },
                        { timeout: 8000 }
                    );
                } else {
                    await api.profile.toggleLiveLocation(true);
                    toast.success("Live Location enabled.");
                    setCurrentUser((prev: any) => ({
                        ...prev,
                        location: { ...(prev?.location || {}), live_enabled: true }
                    }));
                }
            } else {
                // Turning OFF
                await api.profile.toggleLiveLocation(false);
                toast.info("Live Location disabled. You are now hidden from the map radar.");
                setCurrentUser((prev: any) => ({
                    ...prev,
                    location: { ...(prev?.location || {}), live_enabled: false }
                }));
            }
        } catch (err: any) {
            toast.error(err?.message || "Failed to update live location setting");
        }
    };

    const handleAcceptRequest = async (requestId: string) => {
        try {
            const targetReq = (Array.isArray(requests) ? requests : []).find(
                (r: any) => r.interactionId === requestId || r.id === requestId
            );

            const res = await api.interactions.acceptRequest(requestId);
            const acceptedPartnerId = res?.partner?.id || targetReq?.fromUser?.id;

            api.profile.invalidate(acceptedPartnerId);

            if (acceptedPartnerId) {
                const partnerPhotos = Array.isArray(res?.partner?.photos) && res.partner.photos.length > 0
                    ? res.partner.photos
                    : undefined;
                const partnerPhotoUrl = res?.partner?.photoUrl;
                setMatches(prev => (Array.isArray(prev) ? prev.map(m => {
                    if (m.id !== acceptedPartnerId) return m;
                    return {
                        ...m,
                        match_status: 'connected',
                        isBlurred: false,
                        ...(partnerPhotoUrl ? { photoUrl: partnerPhotoUrl } : {}),
                        ...(partnerPhotos ? { photos: partnerPhotos, hasValidPhoto: true } : {}),
                    };
                }) : prev));
            }

            // Parallel refresh of requests, active connections, badge counts, and unblurred matches
            await Promise.all([
                fetchRequests(),
                fetchConnections(),
                refreshCounts(),
                fetchMatches(1).catch(() => {})
            ]);

            // Immediately transition the user directly into chat with their new connection
            const partnerData = res?.partner || (targetReq?.fromUser ? {
                id: targetReq.fromUser.id,
                name: targetReq.fromUser.name || 'Match',
                photoUrl: targetReq.fromUser.photoUrl,
                role: targetReq.fromUser.career?.profession || 'Member',
                location: typeof targetReq.fromUser.location === 'string' ? targetReq.fromUser.location : (targetReq.fromUser.location?.city || '')
            } : null);

            if (partnerData) {
                toast.success(`Connected with ${partnerData.name}! Opening chat...`);
                openChat({
                    interactionId: res?.interactionId || targetReq?.interactionId || requestId,
                    partner: partnerData
                });
            } else {
                toast.success("Interest request accepted! You are now connected.");
            }
        } catch (e: any) {
            console.error("Accept request failed:", e);
            toast.error(e?.message || "Failed to accept");
        }
    };

    const handleDeclineRequest = async (requestId: string) => {
        try {
            await api.interactions.declineRequest(requestId);
            fetchRequests();
            refreshCounts();
        } catch (e) {
            toast.error("Failed to decline");
        }
    };

    const renderHeader = () => (
        <header className={`sticky top-0 z-40 bg-white/70 dark:bg-gray-900/70 backdrop-blur-2xl border-b border-gray-100/50 dark:border-gray-800/50 shadow-sm transition-all duration-300 pt-[env(safe-area-inset-top,0px)] ${activeTab === 'map' ? 'hidden sm:block' : ''}`}>
            <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 py-3 flex items-center justify-between pl-[max(0.75rem,calc(env(safe-area-inset-left,0px)+0.75rem))] pr-[max(0.75rem,calc(env(safe-area-inset-right,0px)+0.75rem))]">
                <div className="flex items-center gap-3 sm:gap-6">
                    {/* Premium Logo (Compact on mobile for max header space) */}
                    <div className="flex items-center gap-2 group cursor-pointer" onClick={() => setActiveTab('home')}>
                        <div className="relative">
                            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl overflow-hidden shadow-md shadow-purple-500/20 group-hover:scale-105 transition-all duration-300 border border-purple-500/30 bg-gray-950 flex items-center justify-center shrink-0">
                                <img src="/icon.png" alt="LifePartner AI Logo" className="w-full h-full object-cover" />
                            </div>
                            <div className="absolute inset-0 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-500 opacity-0 group-hover:opacity-40 blur-lg transition-opacity pointer-events-none"></div>
                        </div>
                        <div className="hidden min-[400px]:flex items-baseline gap-1 shrink-0">
                            <span className="text-base sm:text-xl font-heading font-bold bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 bg-clip-text text-transparent">
                                LifePartner
                            </span>
                            <span className="text-base sm:text-xl font-heading font-bold text-gray-800 dark:text-gray-200">AI</span>
                        </div>
                    </div>

                    <nav className="hidden lg:flex items-center gap-1 p-1 bg-white/60 dark:bg-gray-800/60 backdrop-blur-md rounded-full border border-gray-200/60 dark:border-gray-700/60 shadow-sm overflow-x-auto no-scrollbar">
                        {primaryNavItems.map((item: any) => (
                            <button
                                key={item.id}
                                onClick={() => setActiveTab(item.id)}
                                className={`
                                    px-3 py-1.5 rounded-full text-xs xl:text-sm font-extrabold flex items-center gap-1.5 transition-all whitespace-nowrap
                                    ${'highlight' in item && item.highlight
                                        ? activeTab === item.id
                                            ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md'
                                            : 'bg-gradient-to-r from-violet-100 to-indigo-100 dark:from-violet-900/40 dark:to-indigo-900/40 text-violet-700 dark:text-violet-300 hover:from-violet-200 hover:to-indigo-200'
                                        : activeTab === item.id
                                            ? 'bg-indigo-600 text-white shadow-md'
                                            : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700/60 hover:text-gray-900 dark:hover:text-white'}
                                `}
                            >
                                <item.icon size={16} />
                                <span>{item.label}</span>
                                {'highlight' in item && item.highlight && activeTab !== item.id && (
                                    <span className="inline-flex w-1.5 h-1.5 rounded-full bg-violet-500 animate-pulse" />
                                )}
                                {item.badge && (typeof item.badge === 'number' || typeof item.badge === 'string') ? (
                                    <span className="bg-red-500 text-white text-[10px] px-1.5 py-0.5 rounded-full font-bold">{item.badge}</span>
                                ) : null}
                            </button>
                        ))}
                        {secondaryNavItems.map((item: any) => (
                            <button
                                key={item.id}
                                onClick={() => setActiveTab(item.id)}
                                className={`
                                    hidden xl:flex px-3 py-1.5 rounded-full text-xs xl:text-sm font-extrabold items-center gap-1.5 transition-all whitespace-nowrap
                                    ${activeTab === item.id
                                        ? 'bg-indigo-600 text-white shadow-md'
                                        : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700/60 hover:text-gray-900 dark:hover:text-white'}
                                `}
                            >
                                <item.icon size={16} />
                                <span>{item.label}</span>
                            </button>
                        ))}
                    </nav>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">

                    {/* Always Visible Coin Balance Badge */}
                    {currentUser && (
                        <button
                            onClick={() => {
                                setInitialStoreTab('coins');
                                setShowCoinStore(true);
                            }}
                            className="flex items-center gap-1 sm:gap-1.5 bg-gradient-to-r from-amber-500/10 to-yellow-500/20 hover:from-amber-500/20 hover:to-yellow-500/30 text-amber-700 dark:text-amber-300 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-black transition-all border border-amber-300/80 dark:border-amber-700/60 shadow-sm shrink-0 active:scale-95"
                            title="Coins Balance - Click to add coins"
                        >
                            <Coins size={14} className="fill-amber-400 text-amber-600 dark:text-amber-300 shrink-0" />
                            <span className="font-extrabold">{currentUser.coins || 0}</span>
                        </button>
                    )}

                    {/* Queen VIP Badge for Female Users */}
                    {currentUser?.gender === 'Female' && (
                        <div
                            className="hidden md:flex items-center gap-1.5 bg-gradient-to-r from-pink-500/15 via-rose-500/15 to-purple-500/15 text-pink-700 dark:text-pink-300 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full text-xs font-black border border-pink-300/80 dark:border-pink-800/60 shadow-sm shrink-0"
                            title="Queen VIP Active - 100% Free Lifetime Messaging & Anti-Creep Shield"
                        >
                            <Crown size={14} className="fill-amber-400 text-amber-500 shrink-0 animate-pulse" />
                            <span className="font-extrabold tracking-wide">Queen VIP</span>
                        </div>
                    )}

                    {(activeTab === 'matches' || activeTab === 'map') && (() => {
                        const activeFilterCount = countActiveFilters(activeFilters);
                        return (
                            <button
                                onClick={() => setShowFilterModal(true)}
                                className={`relative w-8 h-8 sm:w-10 sm:h-10 rounded-full hover:bg-secondary/20 flex items-center justify-center transition-colors ${activeFilterCount > 0 ? 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60' : ''}`}
                                title="Smart Filters"
                                aria-label="Open smart filters"
                            >
                                <Filter size={18} className={activeFilterCount > 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-foreground'} />
                                {activeFilterCount > 0 && (
                                    <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 bg-indigo-600 text-white text-[9px] font-black rounded-full border-2 border-white dark:border-slate-900 flex items-center justify-center">
                                        {activeFilterCount}
                                    </span>
                                )}
                            </button>
                        );
                    })()}

                    {(activeTab === 'connections' || activeTab === 'requests') && (
                        <button
                            onClick={() => setShowCallHistory(true)}
                            className="w-8 h-8 sm:w-10 sm:h-10 rounded-full hover:bg-secondary/20 flex items-center justify-center transition-colors text-muted-foreground"
                            title="Call History"
                        >
                            <Clock size={18} />
                        </button>
                    )}

                    {/* Theme Toggle - Visible across Mobile, Tablet, and Desktop */}
                    <button
                        onClick={() => setTheme(isDarkMode ? 'light' : 'dark')}
                        className="flex w-8 h-8 sm:w-10 sm:h-10 rounded-full hover:bg-secondary/20 items-center justify-center transition-colors text-muted-foreground active:scale-95 shrink-0"
                        title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                        aria-label="Toggle dark mode"
                    >
                        {isDarkMode ? <Sun size={18} className="text-amber-400" /> : <Moon size={18} />}
                    </button>
                    <NotificationBell />

                    {currentUser && (
                        <button
                            onClick={() => setActiveTab('profile')}
                            title="My Profile & Settings"
                            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-gradient-to-tr from-amber-400 to-orange-500 p-[2px] cursor-pointer transition-all shrink-0 ${
                                activeTab === 'profile'
                                    ? 'ring-2 ring-indigo-500 ring-offset-2 ring-offset-background scale-105 shadow-md'
                                    : 'hover:scale-105'
                            }`}
                        >
                            <img src={currentUser.photos?.[0] || currentUser.photoUrl || "/avatar-fallback.svg"} className="rounded-full w-full h-full border-2 border-background object-cover" alt="Profile" onError={(e) => { const t = e.target as HTMLImageElement; t.onerror = () => { t.onerror = null; t.src = '/avatar-fallback.svg'; }; t.src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(currentUser.full_name || 'Me')}`; }} />
                        </button>
                    )}
                </div>

            </div >
        </header >
    );

    if (loading || !currentUser) {
        return (
            <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-gray-950 relative overflow-hidden">
                {/* Decorative background orbs */}
                <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-indigo-500/10 dark:bg-indigo-500/5 rounded-full blur-3xl animate-pulse"></div>
                <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-pink-500/10 dark:bg-pink-500/5 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }}></div>

                <div className="relative z-10 flex flex-col items-center gap-6 text-center px-4">
                    {/* Bouncing Sparkles Icon */}
                    <div className="w-20 h-20 bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 rounded-2xl flex items-center justify-center shadow-xl shadow-indigo-500/30 animate-bounce">
                        <Sparkles className="text-white" size={40} fill="white" />
                    </div>
                    <div>
                        <h2 className="text-2xl font-heading font-bold text-gray-900 dark:text-white flex items-center gap-2 justify-center">
                            <span>LifePartner</span>
                            <span className="bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 bg-clip-text text-transparent">AI</span>
                        </h2>
                        <p className="text-sm text-gray-500 dark:text-gray-400 mt-2 font-medium tracking-wide">
                            Setting up your personalized matches feed...
                        </p>
                    </div>

                    {/* Progress Dots */}
                    <div className="flex gap-2.5 mt-2">
                        <span className="w-3 h-3 rounded-full bg-gradient-to-r from-indigo-500 to-purple-500 animate-[bounce_1s_infinite_0ms]"></span>
                        <span className="w-3 h-3 rounded-full bg-gradient-to-r from-purple-500 to-pink-500 animate-[bounce_1s_infinite_200ms]"></span>
                        <span className="w-3 h-3 rounded-full bg-gradient-to-r from-pink-500 to-rose-500 animate-[bounce_1s_infinite_400ms]"></span>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className={`flex flex-col bg-background font-sans text-foreground pb-safe ${activeTab === 'map' ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'}`}>
            {renderHeader()}
            <main className={`flex-1 w-full max-w-7xl mx-auto flex gap-8 ${
                activeTab === 'map' ? 'pt-0 px-0 sm:pt-6 overflow-hidden' :
                activeTab === 'community' ? 'pt-1 px-1 sm:px-4 sm:pt-4 max-w-7xl lg:px-8' :
                'pt-3 sm:pt-6 px-3 sm:px-4 lg:px-8'
            }`}>
                {/* Main Feed Column */}
                <div className={`flex-1 min-w-0 flex flex-col ${
                    activeTab === 'map' ? 'pb-0 h-full' :
                    activeTab === 'community' ? ((isViewportMobile && isViewportKeyboardOpen) ? 'pb-0 h-full' : 'pb-24 lg:pb-4 h-[calc(100dvh-80px)] lg:h-[calc(100vh-95px)]') :
                    'pb-24 lg:pb-8'
                }`}>
                    {(activeTab === 'home' || activeTab === 'matches') && (
                        <NewYear2027Banner userName={currentUser?.name || currentUser?.full_name} />
                    )}
                    <div className={activeTab === 'home' ? 'block' : 'hidden'}>
                        {visitedTabs.has('home') && (
                            <HomeTab
                                currentUser={currentUser}
                                setCurrentUser={setCurrentUser}
                                matches={matches}
                                setMatches={setMatches}
                                connections={connections}
                                openChat={openChat}
                                setGiftData={setGiftData}
                                loading={loading}
                                onNavigateTab={(tab) => {
                                    if (tab === 'refer') {
                                        router.push('/dashboard/refer');
                                    } else if (tab === 'profile_edit') {
                                        setActiveTab('profile');
                                        setIsEditingProfile(true);
                                    } else {
                                        setActiveTab(tab);
                                    }
                                }}
                                onSelectProfile={handleOpenProfile}
                                onSelectKundli={setSelectedKundli}
                                onJoinLiveRoom={async (event?: any) => {
                                    if (event && (event.host_name || event.host_id)) {
                                        const myUserId = currentUser?.id || currentUser?.userId;
                                        if (myUserId && event.host_id === myUserId) {
                                            startCall({
                                                id: myUserId,
                                                name: event.title || 'Your Live Broadcast',
                                                photoUrl: currentUser.avatar_url || currentUser.photoUrl || event.host_avatar,
                                                _isHostRoom: true,
                                                eventId: event.id
                                            }, 'speed_date');
                                        } else {
                                            try {
                                                const res = await fetchAPI('/dates/events/join', {
                                                    method: 'POST',
                                                    body: JSON.stringify({ event_id: event.id })
                                                });
                                                if (res && res.error) {
                                                    toast.error(res.error);
                                                    return;
                                                }
                                            } catch (e: any) {
                                                toast.error(e.message || "Failed to join live event");
                                                return;
                                            }
                                            startCall({
                                                id: event.host_id || event.id,
                                                name: event.host_name,
                                                photoUrl: event.host_avatar,
                                                _speedDateInitiator: true
                                            }, 'speed_date');
                                        }
                                    } else {
                                        setShowSpeedDatingLobby(true);
                                    }
                                }}
                                onOpenStory={(storySet) => setActiveStorySet(storySet)}
                            />
                        )}
                    </div>

                    <div className={activeTab === 'live_events' ? 'block' : 'hidden'}>
                        {visitedTabs.has('live_events') && (
                            <LiveVideoEventsHub
                                onJoinLive={async (event?: any) => {
                                    if (event && (event.host_name || event.host_id)) {
                                        const myUserId = currentUser?.id || currentUser?.userId;
                                        if (myUserId && event.host_id === myUserId) {
                                            startCall({
                                                id: myUserId,
                                                name: event.title || 'Your Live Broadcast',
                                                photoUrl: currentUser.avatar_url || currentUser.photoUrl || event.host_avatar,
                                                _isHostRoom: true,
                                                eventId: event.id
                                            }, 'speed_date');
                                        } else {
                                            try {
                                                const res = await fetchAPI('/dates/events/join', {
                                                    method: 'POST',
                                                    body: JSON.stringify({ event_id: event.id })
                                                });
                                                if (res && res.error) {
                                                    toast.error(res.error);
                                                    return;
                                                }
                                            } catch (e: any) {
                                                toast.error(e.message || "Failed to join live event");
                                                return;
                                            }
                                            startCall({
                                                id: event.host_id || event.id,
                                                name: event.host_name,
                                                photoUrl: event.host_avatar,
                                                _speedDateInitiator: true
                                            }, 'speed_date');
                                        }
                                    } else {
                                        setShowSpeedDatingLobby(true);
                                    }
                                }}
                            />
                        )}
                    </div>

                    <div className={activeTab === 'matches' ? 'block' : 'hidden'}>
                        {visitedTabs.has('matches') && (
                            <MatchesTab
                                currentUser={currentUser}
                                setCurrentUser={setCurrentUser}
                                matches={matches}
                                setMatches={setMatches}
                                fetchMatches={fetchMatches}
                                hasMore={hasMore}
                                loadingMore={loadingMore}
                                page={page}
                                activeFilters={activeFilters}
                                setActiveFilters={setActiveFilters}
                                setSelectedProfile={handleOpenProfile}
                                setSelectedKundli={setSelectedKundli}
                                setGiftData={setGiftData}
                                connections={connections}
                                openChat={openChat}
                                setActiveTab={setActiveTab}
                                setShowCoinStore={setShowCoinStore}
                                setShowSpeedDatingLobby={setShowSpeedDatingLobby}
                                onOpenFilters={() => setShowFilterModal(true)}
                            />
                        )}
                    </div>

                    <div className={activeTab === 'map' ? 'block h-full' : 'hidden'}>
                        {visitedTabs.has('map') && (
                            <InteractiveMap 
                                profiles={mapProfiles} 
                                currentUser={currentUser} 
                                onViewProfile={handleOpenProfile} 
                                onBack={() => setActiveTab('matches')} 
                                onUpdateCurrentUser={(updated) => setCurrentUser(updated)}
                            />
                        )}
                    </div>

                    <div className={activeTab === 'requests' ? 'block' : 'hidden'}>
                        {visitedTabs.has('requests') && (
                            <RequestsTab
                                requests={requests}
                                handleAcceptRequest={handleAcceptRequest}
                                handleDeclineRequest={handleDeclineRequest}
                                loading={loading}
                                onViewProfile={handleOpenProfile} 
                                onNavigateTab={setActiveTab}
                                connectionsCount={connections.length}
                                onOpenCallHistory={() => setShowCallHistory(true)}
                            />
                        )}
                    </div>

                    <div className={activeTab === 'connections' ? 'block' : 'hidden'}>
                        {visitedTabs.has('connections') && (
                            <ConnectionsTab
                                currentUser={currentUser}
                                setCurrentUser={setCurrentUser}
                                connections={connections}
                                setConnections={setConnections}
                                onlineUsers={onlineUsers}
                                openChat={openChat}
                                setGameTarget={setGameTarget}
                                setUnreadMessageCount={setUnreadMessageCount}
                                onOpenStory={(storySet) => setActiveStorySet(storySet)}
                                onViewProfile={handleOpenProfile}
                                onNavigateTab={setActiveTab}
                                requestsCount={requestsCount || requests.length}
                                onOpenCallHistory={() => setShowCallHistory(true)}
                            />
                        )}
                    </div>

                    <div className={activeTab === 'events' ? 'block' : 'hidden'}>
                        {visitedTabs.has('events') && (
                            <MeetSpots currentUser={currentUser} />
                        )}
                    </div>

                    <div className={activeTab === 'community' ? 'block h-full' : 'hidden'}>
                        {visitedTabs.has('community') && (
                            <div className="h-full w-full">
                                <CommunityChat 
                                    currentUser={currentUser} 
                                    isActive={activeTab === 'community'}
                                    onClose={() => setActiveTab('home')} 
                                    onOpenStore={() => {
                                        setInitialStoreTab('premium');
                                        setShowCoinStore(true);
                                    }}
                                     onViewProfile={async (member: any) => {
                                        const targetId = member.userId || member.id;
                                        if (!targetId) return;
                                        try {
                                            const fullProfile = await api.profile.getById(targetId);
                                            handleOpenProfile(fullProfile);
                                        } catch (e) {
                                            const matchFound = matches.find((m: any) => m.id === targetId);
                                            handleOpenProfile(matchFound || {
                                                id: targetId,
                                                userId: targetId,
                                                name: member.name,
                                                photoUrl: member.photo,
                                                photos: member.photo ? [member.photo] : [],
                                                isVerified: Boolean(member.isVerified)
                                            });
                                        }
                                    }}
                                    onInstantMessage={(member: any) => {
                                        const targetId = member.userId || member.id;
                                        if (!targetId) return;
                                        openChat({
                                            interactionId: targetId,
                                            partner: {
                                                id: targetId,
                                                name: member.name || 'User',
                                                photoUrl: member.photo || `https://api.dicebear.com/7.x/initials/svg?seed=${targetId}`,
                                                role: 'Online'
                                            }
                                        });
                                    }}
                                />
                            </div>
                        )}
                    </div>

                    <div className={activeTab === 'profile' ? 'block' : 'hidden'}>
                        {visitedTabs.has('profile') && currentUser && (
                            isEditingProfile ? (
                                <ProfileEditor
                                    initialData={currentUser}
                                    onSave={async (newData) => {
                                        setCurrentUser(newData);
                                        setIsEditingProfile(false);
                                        toast.success("Profile Saved!");
                                        try { localStorage.removeItem('matches_cache_v2'); } catch (_) {}

                                        try {
                                            const freshData = await api.profile.getMe();
                                            if (freshData) setCurrentUser(freshData);
                                        } catch (e) { console.error("Refresh failed", e); }
                                        try { fetchMatches(1); } catch (_) {}
                                    }}
                                    onCancel={() => setIsEditingProfile(false)}
                                />
                            ) : (
                                <div className="space-y-6">
                                    <ProfileView
                                        profile={currentUser}
                                        onEdit={() => setIsEditingProfile(true)}
                                    />

                                    {/* Profile Stats Row */}
                                    <div className="bg-white dark:bg-gray-800 p-4 rounded-2xl shadow-sm border border-gray-100 dark:border-gray-700 flex flex-col sm:flex-row justify-between items-center bg-gradient-to-r from-white to-gray-50 dark:from-gray-800 dark:to-gray-800/80 gap-4">
                                        <div className="flex w-full sm:w-auto justify-around sm:justify-start gap-4 sm:gap-8">
                                            <button
                                                onClick={() => setActiveTab('connections')}
                                                className="text-center min-w-[90px] hover:bg-gray-100/80 dark:hover:bg-gray-700/50 px-3 py-1.5 rounded-xl transition-colors"
                                            >
                                                <div className="text-2xl font-bold text-indigo-600 dark:text-indigo-400">{connections.length}</div>
                                                <div className="text-xs text-gray-500 dark:text-gray-400 uppercase font-bold tracking-wide">Connections</div>
                                            </button>
                                            <div className="w-[1px] h-10 bg-gray-200 dark:bg-gray-700 self-center"></div>
                                            <button
                                                onClick={() => setActiveTab('requests')}
                                                className="text-center min-w-[90px] hover:bg-gray-100/80 dark:hover:bg-gray-700/50 px-3 py-1.5 rounded-xl transition-colors"
                                            >
                                                <div className="text-2xl font-bold text-rose-600 dark:text-rose-400">{requestsCount || requests.length}</div>
                                                <div className="text-xs text-gray-500 dark:text-gray-400 uppercase font-bold tracking-wide">Requests</div>
                                            </button>
                                        </div>
                                        <div className="flex items-center gap-2 w-full sm:w-auto">
                                            <Button
                                                variant="outline"
                                                className="flex-1 sm:flex-none border-indigo-200 dark:border-indigo-800/50 text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 font-semibold"
                                                onClick={() => setActiveTab('connections')}
                                            >
                                                Manage Chats
                                            </Button>
                                            <Button
                                                variant="outline"
                                                className="flex-1 sm:flex-none border-rose-200 dark:border-rose-800/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 font-semibold"
                                                onClick={() => setActiveTab('requests')}
                                            >
                                                Requests ({requestsCount || requests.length})
                                            </Button>
                                        </div>
                                    </div>

                                    {/* Quick Actions - Symmetrical 6-Column Grid on Desktop, Balanced on Mobile/Tablet */}
                                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                                        {/* Premium Status Card */}
                                        <div
                                            onClick={() => {
                                                if (currentUser.gender === 'Female') {
                                                    toast.success("👑 Queen VIP is 100% Free Forever for Women: Unlimited Direct Chat, Blurred-Photo Shield & Verified Community!");
                                                    return;
                                                }
                                                setInitialStoreTab('premium');
                                                setShowCoinStore(true);
                                            }}
                                            className={`col-span-2 sm:col-span-1 p-3.5 rounded-2xl border cursor-pointer transition-all hover:scale-[1.02] flex flex-row sm:flex-col items-center justify-between sm:justify-center gap-2 ${currentUser.is_premium || currentUser.gender === 'Female' ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800' : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:border-indigo-300 dark:hover:border-indigo-500/50'}`}
                                        >
                                            <div className={`p-2 rounded-full ${currentUser.is_premium || currentUser.gender === 'Female' ? 'bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-lg shadow-orange-500/30' : 'bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400'}`}>
                                                <Crown size={20} />
                                            </div>
                                            <div className="text-left sm:text-center">
                                                <div className={`font-bold text-sm ${currentUser.gender === 'Female' ? 'text-pink-600 dark:text-pink-400' : currentUser.is_premium ? 'text-amber-800 dark:text-amber-500' : 'text-gray-700 dark:text-gray-300'}`}>
                                                    {currentUser.gender === 'Female' ? '👑 Queen VIP' : currentUser.is_premium ? 'Premium Active' : 'Get Premium'}
                                                </div>
                                                <div className={`text-[10px] ${currentUser.gender === 'Female' ? 'text-pink-600/80 dark:text-pink-400/80 font-bold' : currentUser.is_premium ? 'text-amber-700 dark:text-amber-600/80' : 'text-gray-500 dark:text-gray-400'} font-medium`}>
                                                    {currentUser.gender === 'Female'
                                                        ? '100% Free Lifetime VIP'
                                                        : currentUser.is_premium && currentUser.premium_expiry
                                                            ? `${Math.ceil((new Date(currentUser.premium_expiry).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24))} Days Left`
                                                            : 'Unlock Features'}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Boost Card */}
                                        <div
                                            onClick={async () => {
                                                if (!currentUser || currentUser.coins < 50) {
                                                    setInitialStoreTab('coins');
                                                    setShowCoinStore(true);
                                                    toast.error("You need 50 coins to boost!");
                                                    return;
                                                }
                                                const ok = await confirmAction({
                                                    title: 'Boost Your Profile?',
                                                    message: 'Spend 50 coins to boost your profile visibility to top matches?',
                                                    confirmLabel: 'Boost (50 Coins)',
                                                    variant: 'primary'
                                                });
                                                if (ok) {
                                                    try {
                                                        await api.wallet.boostProfile();
                                                        toast.success("Profile Boosted!");
                                                        api.profile.getMe().then(setCurrentUser);
                                                    } catch (e) { toast.error("Boost failed."); }
                                                }
                                            }}
                                            className="p-3.5 rounded-2xl bg-gradient-to-br from-indigo-50 to-purple-50 dark:from-indigo-900/20 dark:to-purple-900/20 border border-indigo-100 dark:border-indigo-800 cursor-pointer hover:border-indigo-300 dark:hover:border-indigo-500/50 transition-all hover:scale-[1.02] flex flex-col items-center justify-center gap-2"
                                        >
                                            <div className="p-2 rounded-full bg-indigo-100 dark:bg-indigo-900/50 text-indigo-600 dark:text-indigo-400">
                                                <Zap size={20} className="fill-indigo-600 dark:fill-indigo-400" />
                                            </div>
                                            <div className="text-center">
                                                <div className="font-bold text-sm text-indigo-900 dark:text-indigo-300">Boost</div>
                                                <div className="text-[10px] text-indigo-600 dark:text-indigo-400">Get Visible</div>
                                            </div>
                                        </div>

                                        {/* Free Coins Card */}
                                        <div
                                            onClick={() => router.push('/dashboard/refer')}
                                            className="p-3.5 rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 dark:from-emerald-900/20 dark:to-teal-900/20 border border-emerald-100 dark:border-emerald-800 cursor-pointer hover:border-emerald-300 dark:hover:border-emerald-500/50 transition-all hover:scale-[1.02] flex flex-col items-center justify-center gap-2"
                                        >
                                            <div className="p-2 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400">
                                                <Users size={20} />
                                            </div>
                                            <div className="text-center">
                                                <div className="font-bold text-sm text-emerald-900 dark:text-emerald-300">Free Coins</div>
                                                <div className="text-[10px] text-emerald-600 dark:text-emerald-400">Refer Friend</div>
                                            </div>
                                        </div>

                                        {/* Push Notifications Toggle Card */}
                                        <div
                                            onClick={togglePushNotifications}
                                            className={`p-3.5 rounded-2xl border cursor-pointer transition-all hover:scale-[1.02] flex flex-col items-center justify-center gap-2 ${
                                                pushEnabled
                                                    ? 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 hover:border-blue-300'
                                                    : 'bg-gray-100 dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:border-gray-400'
                                            }`}
                                        >
                                            <div className={`p-2 rounded-full transition-colors ${
                                                pushEnabled
                                                    ? 'bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400'
                                                    : 'bg-gray-200 dark:bg-gray-700 text-gray-400 dark:text-gray-500'
                                            }`}>
                                                <Bell size={20} />
                                            </div>
                                            <div className="text-center">
                                                <div className={`font-bold text-sm ${
                                                    pushEnabled ? 'text-blue-900 dark:text-blue-300' : 'text-gray-500 dark:text-gray-400'
                                                }`}>{pushEnabled ? 'Notifs On' : 'Notifs Off'}</div>
                                                <div className={`text-[10px] ${
                                                    pushEnabled ? 'text-blue-600 dark:text-blue-400' : 'text-gray-400 dark:text-gray-500'
                                                }`}>{pushEnabled ? 'Tap to disable' : 'Tap to enable'}</div>
                                            </div>
                                        </div>

                                        {/* Lockscreen Message Preview Privacy Toggle */}
                                        <div
                                            onClick={toggleHideMessagePreview}
                                            className={`p-3.5 rounded-2xl border cursor-pointer transition-all hover:scale-[1.02] flex flex-col items-center justify-center gap-2 ${
                                                hidePreview
                                                    ? 'bg-violet-50 dark:bg-violet-900/20 border-violet-200 dark:border-violet-800 hover:border-violet-300'
                                                    : 'bg-gray-50 dark:bg-gray-800/70 border-gray-200 dark:border-gray-700 hover:border-violet-300'
                                            }`}
                                        >
                                            <div className={`p-2 rounded-full transition-colors ${
                                                hidePreview
                                                    ? 'bg-violet-100 dark:bg-violet-900/50 text-violet-600 dark:text-violet-400'
                                                    : 'bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400'
                                            }`}>
                                                {hidePreview ? <Lock size={20} /> : <Eye size={20} />}
                                            </div>
                                            <div className="text-center">
                                                <div className={`font-bold text-sm ${
                                                    hidePreview ? 'text-violet-900 dark:text-violet-300' : 'text-gray-700 dark:text-gray-300'
                                                }`}>{hidePreview ? 'Private Alerts' : 'Full Preview'}</div>
                                                <div className={`text-[10px] ${
                                                    hidePreview ? 'text-violet-600 dark:text-violet-400' : 'text-gray-500 dark:text-gray-400'
                                                }`}>{hidePreview ? 'Text hidden' : 'Tap to hide text'}</div>
                                            </div>
                                        </div>

                                        {/* Appearance / Dark-Light Mode Card */}
                                        <div
                                            onClick={() => setTheme(isDarkMode ? 'light' : 'dark')}
                                            className={`p-3.5 rounded-2xl border cursor-pointer transition-all hover:scale-[1.02] flex flex-col items-center justify-center gap-2 ${
                                                isDarkMode
                                                    ? 'bg-slate-800/80 border-amber-500/30 hover:border-amber-400/60'
                                                    : 'bg-amber-50/70 border-amber-200/80 hover:border-indigo-300'
                                            }`}
                                        >
                                            <div className={`p-2 rounded-full transition-colors ${
                                                isDarkMode
                                                    ? 'bg-amber-500/20 text-amber-400'
                                                    : 'bg-indigo-100 text-indigo-600'
                                            }`}>
                                                {isDarkMode ? <Sun size={20} /> : <Moon size={20} />}
                                            </div>
                                            <div className="text-center">
                                                <div className={`font-bold text-sm ${
                                                    isDarkMode ? 'text-amber-200' : 'text-gray-800'
                                                }`}>{isDarkMode ? 'Light Mode' : 'Dark Mode'}</div>
                                                <div className={`text-[10px] ${
                                                    isDarkMode ? 'text-amber-400/80' : 'text-indigo-600'
                                                }`}>{isDarkMode ? 'Tap for Light' : 'Tap for Dark'}</div>
                                            </div>
                                        </div>

                                        {/* Logout Card */}
                                        <div
                                            onClick={handleLogout}
                                            className="col-span-2 sm:col-span-1 p-3.5 rounded-2xl bg-red-50 dark:bg-red-900/20 border border-red-100 dark:border-red-800 cursor-pointer hover:border-red-300 dark:hover:border-red-500/50 transition-all hover:scale-[1.02] flex flex-row sm:flex-col items-center justify-center gap-2"
                                        >
                                            <div className="p-2 rounded-full bg-red-100 dark:bg-red-900/50 text-red-500 dark:text-red-400">
                                                <LogOut size={20} />
                                            </div>
                                            <div className="text-center">
                                                <div className="font-bold text-sm text-red-900 dark:text-red-300">Log Out</div>
                                                <div className="text-[10px] text-red-500 dark:text-red-400">Sign Out</div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* User Experience Rating & Drop-Off Feedback Card */}
                                    <AppExperienceFeedback
                                        userId={currentUser.id}
                                        userName={currentUser.name}
                                        variant="card"
                                    />

                                    {/* Account Settings Section */}
                                    <div className="mt-8 bg-white dark:bg-gray-800 p-6 rounded-2xl border border-gray-100 dark:border-gray-700/60 shadow-sm space-y-6">
                                        <div>
                                            <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                                                <ShieldAlert className="text-amber-500" size={20} />
                                                Account Settings & Privacy
                                            </h3>
                                            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                                Manage your account visibility and permanent data removal.
                                            </p>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            {/* Live Location Privacy Setting */}
                                            <div className="p-4 rounded-xl border border-dashed border-indigo-200 dark:border-indigo-900/40 bg-indigo-50/30 dark:bg-indigo-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:col-span-2">
                                                <div className="space-y-1">
                                                    <div className="flex items-center gap-2">
                                                        <Radio size={18} className="text-indigo-600 dark:text-indigo-400" />
                                                        <h4 className="text-sm font-bold text-gray-800 dark:text-gray-200">
                                                            Live Location & Map Visibility
                                                        </h4>
                                                        <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                                                            currentUser?.location?.live_enabled !== false
                                                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                                                                : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                                                        }`}>
                                                            {currentUser?.location?.live_enabled !== false ? 'ON' : 'OFF'}
                                                        </span>
                                                    </div>
                                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                                        Control whether nearby verified singles can discover you on the Interactive Live Map. Turn this off anytime to browse the map incognito without sharing your live GPS coordinates.
                                                    </p>
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    <Button
                                                        variant={currentUser?.location?.live_enabled !== false ? "primary" : "outline"}
                                                        size="sm"
                                                        onClick={handleToggleSettingsLiveLocation}
                                                        className={`font-bold transition-all ${
                                                            currentUser?.location?.live_enabled !== false
                                                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                                                : 'border-indigo-300 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/30'
                                                        }`}
                                                    >
                                                        {currentUser?.location?.live_enabled !== false ? 'Turn OFF Live Location' : 'Turn ON Live Location'}
                                                    </Button>
                                                </div>
                                            </div>

                                            {/* Deactivate Option */}
                                            <div className="p-4 rounded-xl border border-dashed border-gray-200 dark:border-gray-700/80 bg-gray-50/50 dark:bg-gray-800/50 hover:bg-gray-50 dark:hover:bg-gray-800/80 transition-colors flex flex-col justify-between space-y-4">
                                                <div>
                                                    <h4 className="text-sm font-bold text-gray-800 dark:text-gray-200">Deactivate Account (15 Days)</h4>
                                                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                                        Temporarily hide your profile, reels, and stories from other users. You can reactivate by logging back in at any time.
                                                    </p>
                                                </div>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={handleDeactivateAccount}
                                                    className="w-full justify-center border-amber-200 dark:border-amber-900/40 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/20 font-bold"
                                                >
                                                    Deactivate Account
                                                </Button>
                                            </div>

                                            {/* Delete Option */}
                                            <div className="p-4 rounded-xl border border-dashed border-red-100 dark:border-red-900/20 bg-red-50/10 dark:bg-red-950/5 hover:bg-red-50/20 dark:hover:bg-red-950/10 transition-colors flex flex-col justify-between space-y-4">
                                                <div>
                                                    <h4 className="text-sm font-bold text-red-700 dark:text-red-400">Permanently Delete Account</h4>
                                                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                                        Permanently delete your profile, messages, matches, and all other database records. This action is irreversible.
                                                    </p>
                                                </div>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={handleDeleteAccount}
                                                    className="w-full justify-center border-red-200 dark:border-red-900/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 font-bold"
                                                >
                                                    Delete Permanently
                                                </Button>
                                            </div>

                                            {/* Blocked Users Option */}
                                            <div className="p-4 rounded-xl border border-dashed border-gray-200 dark:border-gray-700/80 bg-gray-50/50 dark:bg-gray-800/50 hover:bg-gray-50 dark:hover:bg-gray-800/80 transition-colors flex flex-col justify-between space-y-4 sm:col-span-2">
                                                <div className="flex items-start justify-between">
                                                    <div>
                                                        <h4 className="text-sm font-bold text-gray-800 dark:text-gray-200 flex items-center gap-2">
                                                            <Ban size={16} className="text-red-500" />
                                                            Blocked Users & Safety
                                                        </h4>
                                                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                                            Review contacts you have blocked from the chat or matching. You can unblock any user at any time if you wish to restore contact.
                                                        </p>
                                                    </div>
                                                </div>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={fetchBlockedUsers}
                                                    disabled={loadingBlocked}
                                                    className="w-full sm:w-auto self-start border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 font-bold"
                                                >
                                                    {loadingBlocked ? 'Loading...' : 'Manage Blocked Users'}
                                                </Button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )
                        )}
                    </div>
                </div>


            </main>



            {/* Modals */}
            <CoinStoreModal
                isOpen={showCoinStore}
                onClose={() => setShowCoinStore(false)}
                initialTab={initialStoreTab}
                onSuccess={() => {
                    setShowCoinStore(false);
                    // refresh user to update coins
                    api.profile.getMe().then(setCurrentUser);
                }}
            />

            {/* Blocked Users Modal */}
            <BlockedUsersModal
                isOpen={showBlockedModal}
                onClose={() => setShowBlockedModal(false)}
                blockedUsers={blockedUsers}
                unblockingId={unblockingId}
                onUnblock={handleUnblockUser}
            />

            

            {selectedConnection && (
                <ChatWindow
                    currentUser={currentUser}
                    connectionId={selectedConnection.interactionId || selectedConnection.id}
                    partner={selectedConnection.partner || {
                        id: selectedConnection.id,
                        name: selectedConnection.name || 'User',
                        photoUrl: selectedConnection.photoUrl || `https://api.dicebear.com/7.x/initials/svg?seed=${selectedConnection.id}`,
                    }}
                    initialMessage={selectedConnection.initialMessage}
                    onClose={closeChat}
                    onVideoCall={() => startCall(selectedConnection.partner || selectedConnection, 'video', selectedConnection.interactionId)}
                    onAudioCall={() => startCall(selectedConnection.partner || selectedConnection, 'audio', selectedConnection.interactionId)}
                    onMessagesRead={() => handleMarkRead(selectedConnection.partner?.id || selectedConnection.id)}
                    onMessageSent={(msg) => handleMessageSentAction(selectedConnection.partner?.id || selectedConnection.id, msg)}
                />
            )}

            {selectedProfile && (() => {
                const latestMatch = matches.find((m: any) => m.id === selectedProfile.id);
                const matchedConn = connections.find((c: any) => c.partner?.id === selectedProfile.id || c.id === selectedProfile.id);
                const isPartnerConnected = Boolean(matchedConn && matchedConn.matchStatus !== 'direct_pending');
                const preferredPhotos = (() => {
                    const latestPhotos = Array.isArray(latestMatch?.photos) ? latestMatch.photos : [];
                    const selectedPhotos = Array.isArray(selectedProfile.photos) ? selectedProfile.photos : [];
                    const connPhotos = Array.isArray(matchedConn?.partner?.photos) ? matchedConn.partner.photos : [];
                    if (latestPhotos.length > 0 && !latestMatch?.isBlurred) return latestPhotos;
                    if (selectedPhotos.length > 0 && !selectedProfile.isBlurred) return selectedPhotos;
                    if (connPhotos.length > 0 && !matchedConn?.partner?.isBlurred) return connPhotos;
                    return selectedPhotos.length > 0 ? selectedPhotos : latestPhotos;
                })();
                const preferredPhotoUrl =
                    (!latestMatch?.isBlurred && latestMatch?.photoUrl && latestMatch.photoUrl !== '/avatar-fallback.svg')
                        ? latestMatch.photoUrl
                        : ((!matchedConn?.partner?.isBlurred && matchedConn?.partner?.photoUrl && matchedConn.partner.photoUrl !== '/avatar-fallback.svg')
                            ? matchedConn.partner.photoUrl
                            : (selectedProfile.photoUrl || latestMatch?.photoUrl));
                const resolvedProfileStatus = (() => {
                    if (isPartnerConnected) return 'connected';
                    if (latestMatch?.match_status === 'connected' || latestMatch?.match_status === 'accepted') return latestMatch.match_status;
                    if (selectedProfile.match_status === 'connected' || selectedProfile.match_status === 'accepted') return selectedProfile.match_status;
                    if (selectedProfile.match_status === 'received_pending' || latestMatch?.match_status === 'received_pending') return 'received_pending';
                    return latestMatch?.match_status || selectedProfile.match_status || null;
                })();
                const resolvedIncomingInteractionId =
                    resolvedProfileStatus === 'received_pending'
                        ? (selectedProfile.incoming_interaction_id || selectedProfile.interactionId || latestMatch?.incoming_interaction_id || null)
                        : null;
                const profileToShow = {
                    ...(latestMatch || {}),
                    ...selectedProfile,
                    match_status: resolvedProfileStatus,
                    ...(resolvedIncomingInteractionId ? { incoming_interaction_id: resolvedIncomingInteractionId } : {}),
                    isBlurred: isPartnerConnected ? false : (latestMatch ? Boolean(latestMatch.isBlurred) : Boolean(selectedProfile.isBlurred)),
                    photos: preferredPhotos,
                    ...(preferredPhotoUrl ? { photoUrl: preferredPhotoUrl } : {}),
                };
                return (
                    <ProfileModal
                        profile={profileToShow}
                        currentUser={currentUser}
                        onClose={() => handleCloseProfile(false)}
                        onConnect={(result) => {
                            const didConnect = Boolean(
                                result?.connected ||
                                isPartnerConnected ||
                                profileToShow.match_status === 'received_pending'
                            );
                            setMatches(prev => prev.map(m =>
                                m.id === profileToShow.id
                                    ? {
                                        ...m,
                                        match_status: didConnect
                                            ? 'connected'
                                            : ((m.match_status === 'connected' || m.match_status === 'accepted') ? m.match_status : 'pending'),
                                        ...(didConnect ? { isBlurred: false, incoming_interaction_id: null } : {})
                                    }
                                    : m
                            ));
                            if (didConnect) {
                                fetchRequests();
                                refreshCounts();
                            }
                            fetchConnections();
                            // Invalidate localStorage cache so next fetch returns fresh status & photos
                            api.profile.invalidate(profileToShow.id);
                            if (!didConnect) {
                                toast.success(`Interest sent to ${profileToShow.name}!`);
                            }
                        }}
                        onDeclineRequest={() => {
                            setMatches(prev => prev.map(m =>
                                m.id === profileToShow.id
                                    ? { ...m, match_status: 'declined', incoming_interaction_id: null }
                                    : m
                            ));
                            fetchRequests();
                            refreshCounts();
                            api.profile.invalidate(profileToShow.id);
                        }}
                        isConnectedProp={isPartnerConnected}
                        onChat={() => {
                            const conn = connections.find((c: any) => c.partner?.id === profileToShow.id || c.id === profileToShow.id);
                            setSelectedProfile(null);
                            openChat(conn || {
                                interactionId: profileToShow.interactionId || profileToShow.id,
                                partner: {
                                    id: profileToShow.id,
                                    name: profileToShow.name || 'Match',
                                    photoUrl: profileToShow.photoUrl || (Array.isArray(profileToShow.photos) ? profileToShow.photos[0] : ''),
                                    role: profileToShow.career?.profession || 'Member',
                                    location: typeof profileToShow.location === 'string' ? profileToShow.location : (profileToShow.location?.city || '')
                                }
                            });
                        }}
                        onUpgrade={() => {
                            setSelectedProfile(null);
                            setShowCoinStore(true);
                        }}
                    />
                );
            })()}

            {/* Video Call Modal - UPDATED: Handled globally by GlobalCallUI, removed from here */}

            {/* Speed Dating Modals */}
            {showSpeedDatingLobby && (
                <SpeedDatingLobby
                    onClose={() => setShowSpeedDatingLobby(false)}
                    onMatchFound={(partner: any, initiator: boolean, callMode?: 'audio' | 'video') => {
                        setShowSpeedDatingLobby(false);
                        // Both sides open the modal immediately.
                        // Initiator: no incomingCall → calls callUser() to send WebRTC offer
                        // Receiver: waits; when offer arrives via socket, CallContext replaces this
                        //           state with incomingCallData so auto-answer fires correctly
                        startCall({ ...partner, _speedDateInitiator: initiator, _speedDateMode: callMode || 'video' }, 'speed_date');
                    }}
                />
            )}

            {/* Call History Modal */}
            {showCallHistory && (
                <CallHistoryModal
                    onClose={() => setShowCallHistory(false)}
                />
            )}

            

            {/* Filter Modal */}
            <FilterModal
                isOpen={showFilterModal}
                onClose={() => setShowFilterModal(false)}
                onApply={async (filters) => {
                    if (!hasCustomFilterState(filters)) {
                        setActiveFilters(null);
                        try {
                            await fetchMatches(1, { scope: 'all' });
                        } catch (_) {}
                        return;
                    }
                    setActiveFilters(filters);
                    try {
                        const results = await api.matches.search('', filters);
                        if (Array.isArray(results?.matches)) {
                            setMatches(dedupeMatchesById(results.matches));
                            setHasMore(false);
                        } else if (filters?.country) {
                            await fetchMatches(1, { scope: 'country', country: filters.country });
                        }
                    } catch (_) {
                        if (filters?.country) {
                            try {
                                await fetchMatches(1, { scope: 'country', country: filters.country });
                            } catch (_) {}
                        }
                    }
                }}
                initialFilters={activeFilters || undefined}
            />

            {/* Gift Modal */}
            {giftData && (
                <GiftModal
                    isOpen={!!giftData}
                    onClose={() => setGiftData(null)}
                    toUserId={giftData.userId}
                    toUserName={giftData.userName}
                />
            )}

            {/* Global Kundli Modal */}
            {selectedKundli && (
                <KundliModal
                    isOpen={true}
                    onClose={() => setSelectedKundli(null)}
                    data={selectedKundli.data}
                    names={selectedKundli.names}
                />
            )}

            {/* Game Modal - Launched from Connections List */}
            {gameTarget && (
                <GameModal
                    onClose={() => setGameTarget(null)}
                    partnerName={gameTarget.name}
                    partnerId={gameTarget.id}
                />
            )}

            {/* Explicit Consent Game Invitation Popup */}
            {pendingGameInvite && (
                <div className="fixed inset-0 z-[4000] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in">
                    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-sm w-full text-center space-y-4 shadow-2xl text-white">
                        <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-emerald-500 via-teal-500 to-indigo-600 flex items-center justify-center text-3xl mx-auto shadow-lg shadow-emerald-500/30">
                            🎮
                        </div>
                        <div>
                            <h3 className="font-extrabold text-lg">Game Invitation</h3>
                            <p className="text-xs text-slate-300 mt-1">
                                <strong className="text-white">{pendingGameInvite.senderName}</strong> wants to play <strong className="text-emerald-400">Snakes & Ladders Arena</strong> with you!
                            </p>
                        </div>
                        <div className="flex gap-3 pt-2">
                            <Button onClick={handleDeclineInvite} variant="outline" className="flex-1 rounded-2xl border-slate-700 text-slate-300 hover:bg-slate-800">
                                Decline
                            </Button>
                            <Button onClick={handleAcceptInvite} className="flex-1 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-bold shadow-lg">
                                Accept & Join
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* Mobile Bottom Navigation - Docked Edge-to-Edge */}
            {!selectedConnection && !(isViewportMobile && isViewportKeyboardOpen) && (
                <div className="lg:hidden block">
                    <BottomNav
                        activeTab={activeTab}
                        setActiveTab={setActiveTab}
                        requestsCount={requestsCount}
                        unreadCount={unreadMessageCount}
                    />
                </div>
            )}

            {(activeTab === 'home' || activeTab === 'matches' || activeTab === 'profile') && <FloatingLoveGuru />}

            {activeStorySet && (
                <StoryModal
                    stories={activeStorySet.stories}
                    initialIndex={activeStorySet.initialIndex || 0}
                    user={activeStorySet.user}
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
                    currentUser={currentUser}
                    onClose={() => setActiveStorySet(null)}
                    onDelete={async (deletedId: string) => {
                        try {
                            await api.profile.deleteStory(deletedId);
                            // Update currentUser stories locally
                            if (currentUser && currentUser.stories) {
                                const remainingStories = currentUser.stories.filter((s: any) => String(s.id) !== String(deletedId));
                                setCurrentUser({ ...currentUser, stories: remainingStories });
                            }
                            // Update activeStorySet locally
                            setActiveStorySet((prev) => {
                                if (!prev) return null;
                                const remaining = prev.stories.filter((s: any) => String(s.id) !== String(deletedId));
                                if (remaining.length === 0) return null;
                                return { ...prev, stories: remaining };
                            });
                            // Re-fetch me
                            api.profile.getMe().then(res => { if (res) setCurrentUser(res); });
                        } catch (e: any) {
                            console.error('Delete Story Error:', e);
                        }
                    }}
                    onStoryViewed={(storyId) => {
                        if (typeof window !== 'undefined' && storyId) {
                            window.dispatchEvent(new CustomEvent('story:viewed:local', { detail: { storyId } }));
                        }
                        setActiveStorySet(prev => {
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
                    }}
                />
            )}

            {/* End of Main Content - Duplicate Block Removed */}
        </div >
    );
}

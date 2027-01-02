'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useSocket } from '@/context/SocketContext';
import { X, Heart, Camera, Sparkles, Bell, Eye, Lock, Radio, MessageCircle } from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { api } from '@/lib/api';

interface NotificationToast {
    id: string;
    type: 'request' | 'like' | 'story' | 'match' | 'witty_reengagement' | string;
    message: string;
    body?: string;
    bannerUrl?: string;
    fromUserId?: string;
    fromUserName?: string;
    fromUserPhoto?: string;
    isBlurred?: boolean;
    photo_privacy?: string;
    timestamp: Date;
    interactionId?: string;
}

// Synthesize a beautiful, premium, soft sine-wave chime using browser Web Audio API
const playNotificationSound = () => {
    try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        const w = window as any;
        if (!w.__lpSharedAudioCtx || w.__lpSharedAudioCtx.state === 'closed') {
            w.__lpSharedAudioCtx = new AudioCtx();
        }
        const audioCtx: AudioContext = w.__lpSharedAudioCtx;
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
        
        // Helper to play a soft tone with exponential decay envelope
        const playTone = (freq: number, startTime: number, duration: number, volume: number) => {
            const osc = audioCtx.createOscillator();
            const gainNode = audioCtx.createGain();
            
            osc.connect(gainNode);
            gainNode.connect(audioCtx.destination);
            
            osc.type = 'sine';
            osc.frequency.value = freq;
            
            // Attack / Decay envelope
            gainNode.gain.setValueAtTime(0, startTime);
            gainNode.gain.linearRampToValueAtTime(volume, startTime + 0.04); // 40ms attack
            gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration); // smooth decay
            
            osc.start(startTime);
            osc.stop(startTime + duration);
        };
        
        const now = audioCtx.currentTime;
        // Premium arpeggio chime (E5 -> B5) with a 120ms offset for a crisp "chime" sound
        playTone(659.25, now, 0.4, 0.07);
        playTone(987.77, now + 0.12, 0.5, 0.05);
        
    } catch (e) {
        console.warn("Failed to play notification sound:", e);
    }
};

export default function NotificationToastBanner() {
    const { socket } = useSocket() as any;
    const router = useRouter();
    const pathname = usePathname();
    const toastHook = useToast();
    const [toasts, setToasts] = useState<NotificationToast[]>([]);
    const timersRef = useRef<Record<string, NodeJS.Timeout>>({});

    const dismiss = (id: string) => {
        if (timersRef.current[id]) {
            clearTimeout(timersRef.current[id]);
            delete timersRef.current[id];
        }
        setToasts(prev => prev.filter(t => t.id !== id));
    };

    useEffect(() => {
        if (!socket) return;

        const handleNewNotification = (data: any) => {
            // Suppress chat/DM banners: MessageToastBanner handles receiveMessage in-app, and sw.js/FCM handle background pushes
            if (data.type === 'direct_message' || data.type === 'story_reply') return;

            // Don't show toasts while actively chatting with the sender or on active calls
            if (pathname?.includes('/call') || pathname?.includes('/video')) return;
            if (data.fromUserId) {
                if (pathname?.includes(data.fromUserId)) return;
                if (typeof window !== 'undefined' && (window as any).__activeChatPartnerId === data.fromUserId) return;
            }

            const toastId = `notif-${Date.now()}`;
            
            const isBlurred = Boolean(data.isBlurred || data.photo_privacy === 'blurred_until_accept');
            // Build the toast object
            const newToast: NotificationToast = {
                id: toastId,
                type: data.type || 'info',
                message: data.message || 'New notification',
                body: data.body,
                bannerUrl: data.bannerUrl,
                fromUserId: data.fromUserId,
                interactionId: data.interactionId,
                fromUserName: data.fromUserName || (data.type === 'witty_reengagement' ? 'LifePartner AI' : 'LifePartner Member'),
                fromUserPhoto: data.type === 'witty_reengagement' 
                    ? '/icon.png' 
                    : (isBlurred ? '/avatar-fallback.svg' : (data.fromUserPhoto || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(data.fromUserName || 'User')}`)),
                isBlurred,
                photo_privacy: data.photo_privacy,
                timestamp: new Date(data.timestamp || Date.now())
            };

            setToasts(prev => {
                // Max 3 toasts, filter out existing toast from the same user for the same type to prevent spamming
                const filtered = prev.filter(t => !(t.fromUserId === data.fromUserId && t.type === data.type));
                const updated = [...filtered, newToast];
                return updated.slice(-3); // Keep only the latest 3
            });

            // Play the premium chime arpeggio
            playNotificationSound();

            // Auto-dismiss after 6 seconds
            timersRef.current[toastId] = setTimeout(() => {
                dismiss(toastId);
            }, 6000);
        };

        const handleLiveWave = (data: any) => {
            if (!data || !data.senderName) return;
            if (pathname?.includes('/call') || pathname?.includes('/video')) return;

            const toastId = `wave-${Date.now()}`;
            const isBlurred = Boolean(data.isBlurred);
            const newToast: NotificationToast = {
                id: toastId,
                type: 'wave',
                message: `👋 ${data.senderName} sent you a Live Wave!`,
                fromUserId: data.fromUserId,
                fromUserName: data.senderName,
                fromUserPhoto: isBlurred
                    ? '/avatar-fallback.svg'
                    : (data.senderPhoto || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(data.senderName)}`),
                isBlurred,
                timestamp: new Date(data.timestamp || Date.now())
            };

            setToasts(prev => {
                const filtered = prev.filter(t => !(t.fromUserId === data.fromUserId && t.type === 'wave'));
                return [...filtered, newToast].slice(-3);
            });

            playNotificationSound();

            timersRef.current[toastId] = setTimeout(() => {
                dismiss(toastId);
            }, 6000);
        };

        socket.on('notification:new', handleNewNotification);
        socket.on('live_wave_received', handleLiveWave);

        return () => {
            socket.off('notification:new', handleNewNotification);
            socket.off('live_wave_received', handleLiveWave);
            Object.values(timersRef.current).forEach(clearTimeout);
        };
    }, [socket, pathname]);

    if (toasts.length === 0) return null;

    // Helper to get styling based on notification type
    const getTypeConfig = (type: string) => {
        switch (type) {
            case 'request':
                return {
                    borderColor: 'border-pink-500',
                    shadowColor: 'hover:shadow-pink-200/80 dark:hover:shadow-pink-900/30',
                    iconBg: 'bg-pink-100 dark:bg-pink-950 text-pink-500',
                    icon: Heart,
                    targetTab: 'requests'
                };
            case 'like':
                return {
                    borderColor: 'border-rose-500',
                    shadowColor: 'hover:shadow-rose-200/80 dark:hover:shadow-rose-900/30',
                    iconBg: 'bg-rose-100 dark:bg-rose-950 text-rose-500',
                    icon: Heart,
                    targetTab: 'matches' // Likes show at the top of matches
                };
            case 'story':
                return {
                    borderColor: 'border-indigo-500',
                    shadowColor: 'hover:shadow-indigo-200/80 dark:hover:shadow-indigo-900/30',
                    iconBg: 'bg-indigo-100 dark:bg-indigo-950 text-indigo-500',
                    icon: Camera,
                    targetTab: 'home'
                };
            case 'story_like':
                return {
                    borderColor: 'border-rose-500',
                    shadowColor: 'hover:shadow-rose-200/80 dark:hover:shadow-rose-900/30',
                    iconBg: 'bg-rose-100 dark:bg-rose-950 text-rose-500',
                    icon: Heart,
                    targetTab: 'home'
                };
            case 'story_reaction':
                return {
                    borderColor: 'border-amber-500',
                    shadowColor: 'hover:shadow-amber-200/80 dark:hover:shadow-amber-900/30',
                    iconBg: 'bg-amber-100 dark:bg-amber-950 text-amber-500',
                    icon: Sparkles,
                    targetTab: 'home'
                };
            case 'match':
                return {
                    borderColor: 'border-amber-500',
                    shadowColor: 'hover:shadow-amber-200/80 dark:hover:shadow-amber-900/30',
                    iconBg: 'bg-amber-100 dark:bg-amber-950 text-amber-500',
                    icon: Sparkles,
                    targetTab: 'connections' // Matches go to chat tab
                };
            case 'view':
                return {
                    borderColor: 'border-cyan-500',
                    shadowColor: 'hover:shadow-cyan-200/80 dark:hover:shadow-cyan-900/30',
                    iconBg: 'bg-cyan-100 dark:bg-cyan-950 text-cyan-500',
                    icon: Eye,
                    targetTab: 'matches'
                };
            case 'witty_reengagement':
                return {
                    borderColor: 'border-indigo-500',
                    shadowColor: 'hover:shadow-indigo-200/80 dark:hover:shadow-indigo-900/30',
                    iconBg: 'bg-indigo-100 dark:bg-indigo-950 text-indigo-500',
                    icon: Sparkles,
                    targetTab: 'matches'
                };
            case 'wave':
                return {
                    borderColor: 'border-indigo-500',
                    shadowColor: 'hover:shadow-indigo-200/80 dark:hover:shadow-indigo-900/30',
                    iconBg: 'bg-indigo-100 dark:bg-indigo-950 text-indigo-500',
                    icon: Radio,
                    targetTab: 'matches'
                };
            case 'connection_online':
                return {
                    borderColor: 'border-emerald-500',
                    shadowColor: 'hover:shadow-emerald-200/80 dark:hover:shadow-emerald-900/30',
                    iconBg: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-500',
                    icon: Sparkles,
                    targetTab: 'connections'
                };
            case 'direct_message':
                return {
                    borderColor: 'border-indigo-500',
                    shadowColor: 'hover:shadow-indigo-200/80 dark:hover:shadow-indigo-900/30',
                    iconBg: 'bg-indigo-100 dark:bg-indigo-950 text-indigo-500',
                    icon: MessageCircle,
                    targetTab: 'connections'
                };
            case 'story_reply':
                return {
                    borderColor: 'border-pink-500',
                    shadowColor: 'hover:shadow-pink-200/80 dark:hover:shadow-pink-900/30',
                    iconBg: 'bg-pink-100 dark:bg-pink-950 text-pink-500',
                    icon: Camera,
                    targetTab: 'connections'
                };
            default:
                return {
                    borderColor: 'border-blue-500',
                    shadowColor: 'hover:shadow-blue-200/80 dark:hover:shadow-blue-900/30',
                    iconBg: 'bg-blue-100 dark:bg-blue-950 text-blue-500',
                    icon: Bell,
                    targetTab: 'matches'
                };
        }
    };

    return (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 md:left-auto md:right-4 md:translate-x-0 z-[9999] flex flex-col gap-2 pointer-events-none w-full max-w-[360px] px-4 md:px-0">
            {toasts.map((toast) => {
                const config = getTypeConfig(toast.type);
                const IconComponent = config.icon;

                return (
                    <div
                        key={toast.id}
                        className={`pointer-events-auto flex gap-3 bg-white dark:bg-gray-900 border-l-4 ${config.borderColor} rounded-xl shadow-xl p-4 w-full animate-in slide-in-from-top-8 md:slide-in-from-right-8 fade-in duration-300 cursor-pointer hover:scale-[1.02] ${config.shadowColor} transition-all border border-gray-100 dark:border-gray-800`}
                        onClick={() => {
                            dismiss(toast.id);
                            
                            // 1. Sync the active tab in localStorage
                            if (typeof window !== 'undefined') {
                                localStorage.setItem('dashboard_active_tab', config.targetTab);
                                // Dispatch custom event in case user is already on `/dashboard`
                                window.dispatchEvent(new CustomEvent('changeTab', { 
                                    detail: { tab: config.targetTab } 
                                }));
                            }

                            // 2. Navigate to dashboard or matching screen
                            const safePhotoParam = toast.isBlurred ? '' : (toast.fromUserPhoto || '');
                            if ((toast.type === 'match' || toast.type === 'connection_online' || toast.type === 'direct_message' || toast.type === 'story_reply') && toast.fromUserId) {
                                if (pathname === '/dashboard' && typeof window !== 'undefined') {
                                    window.dispatchEvent(new CustomEvent('openChat', {
                                        detail: {
                                            partnerId: toast.fromUserId,
                                            partnerName: toast.fromUserName || 'Member',
                                            partnerPhoto: safePhotoParam
                                        }
                                    }));
                                } else {
                                    router.push(`/chat/${toast.fromUserId}?name=${encodeURIComponent(toast.fromUserName || '')}&photo=${encodeURIComponent(safePhotoParam)}`);
                                }
                            } else if (toast.type === 'story' && toast.fromUserId) {
                                if (typeof window !== 'undefined') {
                                    window.dispatchEvent(new CustomEvent('openStory', {
                                        detail: { userId: toast.fromUserId, storyId: (toast as any).storyId }
                                    }));
                                }
                                router.push('/dashboard?tab=home');
                            } else if (toast.type === 'story_like' || toast.type === 'story_reaction') {
                                if (typeof window !== 'undefined') {
                                    window.dispatchEvent(new CustomEvent('openStory', {
                                        detail: { ownStory: true, storyId: (toast as any).storyId }
                                    }));
                                }
                                router.push('/dashboard?tab=home');
                            } else if ((toast.type === 'view' || toast.type === 'like') && toast.fromUserId) {
                                if (typeof window !== 'undefined') {
                                    window.dispatchEvent(new CustomEvent('openProfile', {
                                        detail: {
                                            profileId: toast.fromUserId,
                                            profileName: toast.fromUserName,
                                            profilePhoto: safePhotoParam
                                        }
                                    }));
                                }
                                router.push(`/dashboard?tab=matches&viewProfile=${toast.fromUserId}`);
                            } else {
                                router.push('/dashboard');
                            }
                        }}
                    >
                        {/* Sender Photo with Type Icon Badge */}
                        <div className="relative flex-shrink-0">
                            <div className="relative w-12 h-12 rounded-full overflow-hidden border border-gray-100 dark:border-gray-800">
                                <img
                                    src={toast.isBlurred ? '/avatar-fallback.svg' : toast.fromUserPhoto}
                                    alt={toast.fromUserName}
                                    className={`w-full h-full object-cover ${toast.isBlurred ? 'blur-md scale-110' : ''}`}
                                    onError={(e) => {
                                        const t = e.target as HTMLImageElement;
                                        t.src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(toast.fromUserName || 'User')}`;
                                    }}
                                />
                                {toast.isBlurred && (
                                    <div className="absolute inset-0 bg-slate-950/50 flex items-center justify-center">
                                        <Lock size={14} className="text-white" />
                                    </div>
                                )}
                            </div>
                            {/* Type Icon Badge */}
                            <div className={`absolute -bottom-1 -right-1 w-6 h-6 rounded-full flex items-center justify-center border-2 border-white dark:border-gray-900 ${config.iconBg} shadow-sm`}>
                                <IconComponent size={12} className="stroke-[2.5]" />
                            </div>
                        </div>

                        {/* Text Content */}
                        <div className="flex-1 min-w-0 flex flex-col justify-center">
                            <p className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-0.5">
                                {toast.type === 'request' ? 'Interest Request' : toast.type === 'like' ? 'Profile Like' : toast.type === 'story' ? 'New Story' : toast.type === 'story_like' ? 'Story Like' : toast.type === 'story_reaction' ? 'Story Reaction' : toast.type === 'match' ? 'It\'s a Match!' : toast.type === 'view' ? 'Profile View' : toast.type === 'witty_reengagement' ? 'Recommendation ✨' : toast.type === 'connection_online' ? 'Active Match ⚡' : toast.type === 'direct_message' ? 'Direct Message' : toast.type === 'story_reply' ? 'Story Reply' : 'Notification'}
                            </p>
                            <p className="text-sm text-gray-800 dark:text-gray-100 font-semibold leading-snug">
                                {toast.message}
                            </p>
                            {toast.body && (
                                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 leading-normal">
                                    {toast.body}
                                </p>
                            )}
                            {toast.type === 'request' && toast.interactionId && (
                                <div className="flex gap-2 mt-3" onClick={(e) => e.stopPropagation()}>
                                    <button
                                        onClick={async () => {
                                            try {
                                                const res = await api.interactions.acceptRequest(toast.interactionId!);
                                                toastHook.success("Connected! Opening chat... 🎉");
                                                dismiss(toast.id);
                                                const partnerId = res?.partner?.id || toast.fromUserId;
                                                if (partnerId && typeof window !== 'undefined') {
                                                    const partnerName = res?.partner?.name || toast.fromUserName || '';
                                                    const partnerPhoto = res?.partner?.photoUrl || toast.fromUserPhoto || '';
                                                    if (pathname === '/dashboard') {
                                                        window.dispatchEvent(new CustomEvent('openChat', {
                                                            detail: { partnerId, partnerName, partnerPhoto }
                                                        }));
                                                    } else {
                                                        router.push(`/chat/${partnerId}?name=${encodeURIComponent(partnerName)}&photo=${encodeURIComponent(partnerPhoto)}`);
                                                    }
                                                }
                                            } catch (err: any) {
                                                toastHook.error(err.message || "Failed to accept request.");
                                            }
                                        }}
                                        className="px-3 py-1 bg-green-500 text-white rounded-lg text-xs font-bold shadow hover:bg-green-600 transition-colors"
                                    >
                                        Accept & Chat ✅
                                    </button>
                                    <button
                                        onClick={async () => {
                                            try {
                                                await api.interactions.declineRequest(toast.interactionId!);
                                                toastHook.success("Request Declined.");
                                                dismiss(toast.id);
                                            } catch (err: any) {
                                                toastHook.error(err.message || "Failed to decline request.");
                                            }
                                        }}
                                        className="px-3 py-1 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded-lg text-xs font-bold border border-gray-200 dark:border-gray-700 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                                    >
                                        Decline ❌
                                    </button>
                                </div>
                            )}
                             {toast.bannerUrl && (
                                <div className="mt-3 overflow-hidden rounded-lg border border-gray-100 dark:border-gray-800 shadow-sm">
                                    <img
                                        src={
                                            toast.bannerUrl.startsWith('http') && typeof window !== 'undefined' && window.location.hostname === 'localhost'
                                                ? toast.bannerUrl.replace('https://www.lifepartnerai.in', '').replace('https://lifepartnerai.in', '')
                                                : toast.bannerUrl
                                        }
                                        alt=""
                                        className="w-full h-24 object-cover hover:scale-105 transition-transform duration-500"
                                        onError={(e) => {
                                            const img = e.target as HTMLImageElement;
                                            console.warn("Notification Toast Banner failed to load image:", img.src);
                                            img.style.display = 'none';
                                        }}
                                    />
                                </div>
                            )}
                        </div>

                        {/* Close button */}
                        <button
                            type="button"
                            aria-label="Dismiss notification"
                            onClick={(e) => { e.stopPropagation(); dismiss(toast.id); }}
                            className="flex-shrink-0 self-start p-1 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                        >
                            <X size={14} />
                        </button>
                    </div>
                );
            })}
        </div>
    );
}

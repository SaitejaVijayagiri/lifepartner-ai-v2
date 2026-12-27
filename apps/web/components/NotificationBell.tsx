'use client';

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Bell, Check, Trash2, Heart, Eye, Camera, MessageCircle, Sparkles } from 'lucide-react';
import { useSocket } from '@/context/SocketContext';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { useRouter } from 'next/navigation';

export const NotificationBell = () => {
    const { socket } = useSocket() as any;
    const router = useRouter();
    const [notifications, setNotifications] = useState<any[]>([]);
    const [unreadCount, setUnreadCount] = useState(0);
    const [isOpen, setIsOpen] = useState(false);
    const [mounted, setMounted] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);

    useEffect(() => { setMounted(true); }, []);

    // Click outside to close (supports portaled dropdown panel)
    useEffect(() => {
        const handleClickOutside = (event: any) => {
            if (
                (dropdownRef.current && dropdownRef.current.contains(event.target)) ||
                (panelRef.current && panelRef.current.contains(event.target))
            ) {
                return;
            }
            setIsOpen(false);
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Fetch Initial
    const fetchNotifications = async () => {
        try {
            const res = await api.notifications.getAll();
            if (res) {
                setNotifications(Array.isArray(res.notifications) ? res.notifications : []);
                setUnreadCount(Number(res.unreadCount) || 0);
            }
        } catch (e) {
            console.error("Failed to fetch notifications", e);
        }
    };

    useEffect(() => {
        fetchNotifications();

        const markPartnerMessageNotifsRead = (partnerId: string | null | undefined) => {
            if (!partnerId) return;
            const target = String(partnerId).trim().toLowerCase();
            setNotifications((prev: any[]) => {
                if (!Array.isArray(prev)) return prev;
                let decremented = 0;
                const next = prev.map(n => {
                    const nFrom = String(n.fromUserId || n.data?.fromUserId || '').trim().toLowerCase();
                    if (!n.is_read && nFrom === target && (n.type === 'direct_message' || n.type === 'story_reply')) {
                        decremented += 1;
                        if (n.id) api.notifications.markRead(n.id).catch(() => {});
                        return { ...n, is_read: true };
                    }
                    return n;
                });
                if (decremented > 0) {
                    setUnreadCount((c: number) => Math.max(0, c - decremented));
                }
                return next;
            });
        };

        const handleChatEvent = (e: any) => {
            const payload = e?.detail || e;
            markPartnerMessageNotifsRead(payload?.partnerId || payload?.connId);
        };

        let bc: BroadcastChannel | null = null;
        try {
            if (typeof BroadcastChannel !== 'undefined') {
                bc = new BroadcastChannel('lp_chat_sync');
                bc.onmessage = (e) => {
                    if (e?.data?.type === 'SW_REPLY_SENT' || e?.data?.type === 'NATIVE_REPLY_SENT') {
                        markPartnerMessageNotifsRead(e.data.connId || e.data.partnerId);
                    }
                };
            }
        } catch (_) {}

        window.addEventListener('openChat', handleChatEvent);
        window.addEventListener('lp_native_reply_sent', handleChatEvent);

        const handleNewNotification = (data: any) => {
            setNotifications((prev: any[]) => {
                const list = Array.isArray(prev) ? prev : [];
                if (data?.id && list.some(n => String(n?.id) === String(data.id))) {
                    return list;
                }
                return [data, ...list];
            });
            setUnreadCount((prev: number) => prev + 1);
        };

        if (socket) {
            socket.on('notification:new', handleNewNotification);
        }

        return () => {
            window.removeEventListener('openChat', handleChatEvent);
            window.removeEventListener('lp_native_reply_sent', handleChatEvent);
            if (bc) {
                try { bc.close(); } catch (_) {}
            }
            if (socket) {
                socket.off('notification:new', handleNewNotification);
            }
        };
    }, [socket]);

    const markRead = (id: string) => {
        const target = notifications.find((n: any) => n.id === id);
        if (!target || target.is_read) return;
        // Instant 0ms optimistic update
        setNotifications((prev: any[]) => prev.map(n => n.id === id ? { ...n, is_read: true } : n));
        setUnreadCount((prev: number) => Math.max(0, prev - 1));
        api.notifications.markRead(id).catch(() => {});
    };

    const deleteNotif = (id: string) => {
        // Instant 0ms optimistic update
        const wasUnread = notifications.find((n: any) => n.id === id && !n.is_read);
        setNotifications((prev: any[]) => prev.filter(n => n.id !== id));
        if (wasUnread) setUnreadCount((prev: number) => Math.max(0, prev - 1));
        api.notifications.remove(id).catch(e => console.error('Delete failed', e));
    };

    const markAllRead = () => {
        // Instant 0ms optimistic update
        setNotifications((prev: any[]) => prev.map(n => ({ ...n, is_read: true })));
        setUnreadCount(0);
        api.notifications.markAllRead().catch(() => {});
    };

    const handleNotificationClick = (n: any) => {
        if (n.id && !n.is_read) {
            markRead(n.id);
        }

        const fromUserId = n.fromUserId || n.data?.fromUserId;
        const type = n.type;
        const senderName = n.fromUserName || n.data?.fromUserName || (n.message ? n.message.split(' ')[0] : 'Member');
        const senderPhoto = n.isBlurred ? '' : (n.fromUserPhoto || n.data?.fromUserPhoto || '');

        setIsOpen(false);

        if ((type === 'match' || type === 'connection_online' || type === 'direct_message' || type === 'story_reply') && fromUserId) {
            if (typeof window !== 'undefined' && window.location.pathname === '/dashboard') {
                window.dispatchEvent(new CustomEvent('openChat', {
                    detail: {
                        partnerId: fromUserId,
                        partnerName: senderName,
                        partnerPhoto: senderPhoto
                    }
                }));
            } else {
                router.push(`/chat/${fromUserId}?name=${encodeURIComponent(senderName)}${senderPhoto ? `&photo=${encodeURIComponent(senderPhoto)}` : ''}`);
            }
        } else if ((type === 'view' || type === 'like') && fromUserId) {
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('openProfile', { 
                    detail: { 
                        profileId: fromUserId, 
                        profileName: senderName,
                        profilePhoto: senderPhoto 
                    } 
                }));
            }
            router.push(`/dashboard?tab=matches&viewProfile=${fromUserId}`);
        } else if (type === 'request') {
            if (typeof window !== 'undefined') {
                localStorage.setItem('dashboard_active_tab', 'requests');
                window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'requests' } }));
            }
            router.push('/dashboard?tab=requests');
        } else if (type === 'like') {
            if (typeof window !== 'undefined') {
                localStorage.setItem('dashboard_active_tab', 'matches');
                window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'matches' } }));
            }
            router.push('/dashboard?tab=matches');
        } else if (type === 'story') {
            if (typeof window !== 'undefined') {
                localStorage.setItem('dashboard_active_tab', 'home');
                window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'home' } }));
                if (fromUserId) {
                    window.dispatchEvent(new CustomEvent('openStory', {
                        detail: { userId: fromUserId, storyId: n.data?.storyId }
                    }));
                }
            }
            router.push('/dashboard?tab=home');
        } else if (type === 'story_like' || type === 'story_reaction') {
            if (typeof window !== 'undefined') {
                localStorage.setItem('dashboard_active_tab', 'home');
                window.dispatchEvent(new CustomEvent('openStory', {
                    detail: { ownStory: true, storyId: n.data?.storyId }
                }));
            }
            router.push('/dashboard?tab=home');
        } else if (type === 'direct_message' || type === 'story_reply') {
            if (typeof window !== 'undefined') {
                localStorage.setItem('dashboard_active_tab', 'connections');
                window.dispatchEvent(new CustomEvent('changeTab', { detail: { tab: 'connections' } }));
            }
            router.push('/dashboard?tab=connections');
        } else {
            router.push('/dashboard');
        }
    };

    return (
        <div className="relative" ref={dropdownRef}>
            <button
                onClick={() => setIsOpen(!isOpen)}
                className="relative p-2 text-gray-500 dark:text-gray-400 hover:text-indigo-600 transition-colors rounded-full hover:bg-indigo-50 dark:hover:bg-gray-800"
            >
                <Bell size={24} />
                {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 w-5 h-5 bg-red-500 text-white text-xs font-bold rounded-full flex items-center justify-center shadow-sm border border-white dark:border-gray-900">
                        {unreadCount > 99 ? '99+' : unreadCount}
                    </span>
                )}
            </button>

            {isOpen && mounted && typeof document !== 'undefined' && createPortal(
                <div
                    ref={panelRef}
                    className="fixed inset-x-4 top-20 md:inset-x-auto md:right-6 md:top-[68px] md:w-96 bg-white dark:bg-gray-900 rounded-xl shadow-2xl border border-gray-100 dark:border-gray-800 overflow-hidden z-[1100] animate-in fade-in zoom-in-95 duration-200 origin-top-right"
                >
                    <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center bg-gray-50/50 dark:bg-gray-800/50">
                        <h3 className="font-bold text-gray-900 dark:text-gray-100">Notifications</h3>
                        {unreadCount > 0 && (
                            <button
                                onClick={markAllRead}
                                className="text-xs text-indigo-600 font-semibold hover:text-indigo-700 hover:underline"
                            >
                                Mark all read
                            </button>
                        )}
                    </div>

                    <div className="max-h-[60vh] overflow-y-auto overflow-x-hidden">
                        {(Array.isArray(notifications) ? notifications : []).length === 0 ? (
                            <div className="p-8 text-center text-gray-400 dark:text-gray-500">
                                <Bell className="w-8 h-8 mx-auto mb-2 opacity-20" />
                                <p className="text-sm">No notifications yet</p>
                            </div>
                        ) : (
                            <div className="divide-y divide-gray-50 dark:divide-gray-800/50">
                                {(Array.isArray(notifications) ? notifications : []).map((n, i) => {
                                    const dateStr = n.created_at || n.timestamp;
                                    const dateObj = dateStr ? new Date(dateStr) : new Date();
                                    const isValidDate = !isNaN(dateObj.getTime());

                                    const getNotifIcon = (type: string) => {
                                        switch (type) {
                                            case 'request':
                                                return <Heart size={14} className="text-pink-500" />;
                                            case 'like':
                                                return <Heart size={14} className="text-rose-500 fill-rose-500" />;
                                            case 'view':
                                                return <Eye size={14} className="text-cyan-500" />;
                                            case 'match':
                                                return <Sparkles size={14} className="text-amber-500 fill-amber-500" />;
                                            case 'connection_online':
                                                return <Sparkles size={14} className="text-emerald-500 fill-emerald-500" />;
                                            case 'story':
                                                return <Camera size={14} className="text-indigo-500" />;
                                            case 'story_like':
                                                return <Heart size={14} className="text-rose-500 fill-rose-500" />;
                                            case 'story_reaction':
                                                return <Sparkles size={14} className="text-amber-500" />;
                                            case 'story_reply':
                                                return <Camera size={14} className="text-pink-500" />;
                                            case 'direct_message':
                                                return <MessageCircle size={14} className="text-indigo-500" />;
                                            default:
                                                return <Bell size={14} className="text-blue-500" />;
                                        }
                                    };

                                    return (
                                        <div
                                            key={n.id || i}
                                            className={`flex items-start gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors cursor-pointer ${!n.is_read ? 'bg-indigo-50/30 dark:bg-indigo-900/30' : ''}`}
                                            onClick={() => handleNotificationClick(n)}
                                        >
                                            <div className="mt-1 flex items-center justify-center w-7 h-7 rounded-full bg-gray-100 dark:bg-gray-800 flex-shrink-0">
                                                {getNotifIcon(n.type)}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm text-gray-800 dark:text-gray-200 leading-relaxed font-semibold">
                                                    {n.message}
                                                </p>
                                                <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                                                    {isValidDate ? dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                                                    {' · '}
                                                    {isValidDate ? dateObj.toLocaleDateString() : ''}
                                                </p>
                                            </div>
                                            {/* Delete button */}
                                            {n.id && (
                                                <button
                                                    onClick={(e) => { e.stopPropagation(); deleteNotif(n.id); }}
                                                    className="shrink-0 p-1.5 rounded-lg text-gray-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                                                    title="Delete"
                                                >
                                                    <Trash2 size={13} />
                                                </button>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                    <div className="p-2 border-t border-gray-50 dark:border-gray-800/50 bg-gray-50/30 dark:bg-gray-800/30 text-center">
                        <p className="text-xs text-gray-400 dark:text-gray-500">Real-time updates active</p>
                    </div>
                </div>,
                document.body
            )}
        </div>
    );
};

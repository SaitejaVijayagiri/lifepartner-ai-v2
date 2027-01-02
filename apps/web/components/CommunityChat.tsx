'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useSocket } from '@/context/SocketContext';
import { Send, Users, ShieldCheck, Lock, X, Trash2, MessageCircle, User, Eye, Maximize2, Minimize2, RotateCcw, Flag } from 'lucide-react';
import ReportModal from './ReportModal';
import { api } from '@/lib/api';
import VerificationBadge from './VerificationBadge';
import { isProfilePhotoBlurred } from '@/lib/utils';
import { useVisualViewport } from '@/lib/useVisualViewport';

export default function CommunityChat({ 
    currentUser, 
    onOpenStore, 
    onClose,
    onViewProfile,
    onInstantMessage,
    isActive = true,
    defaultFullscreen = false
}: { 
    currentUser: any, 
    onOpenStore?: () => void, 
    onClose?: () => void,
    onViewProfile?: (member: any) => void,
    onInstantMessage?: (member: any) => void,
    isActive?: boolean,
    defaultFullscreen?: boolean
}) {
    const router = useRouter();
    const { socket } = useSocket() as any;
    const [messages, setMessages] = useState<any[]>([]);
    const [onlineMembers, setOnlineMembers] = useState<any[]>([]);
    const [inputText, setInputText] = useState("");
    const [status, setStatus] = useState<'connecting' | 'connected' | 'denied'>('connecting');
    const [errorMessage, setErrorMessage] = useState<string>("");
    const [isFullscreen, setIsFullscreen] = useState(defaultFullscreen);
    const [showMobileUsersModal, setShowMobileUsersModal] = useState(false);
        const [selectedMember, setSelectedMember] = useState<any | null>(null);
    const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);
    const blockedUserIdsRef = useRef<Set<string>>(new Set());
    const [reportTarget, setReportTarget] = useState<{ id: string; name: string } | null>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const { isMobile, isKeyboardOpen, viewportHeight, viewportTop } = useVisualViewport();

    useEffect(() => {
        blockedUserIdsRef.current = new Set(blockedUserIds);
    }, [blockedUserIds]);

    useEffect(() => {
        if (!currentUser || !isActive) return;
        api.interactions.getBlockedUsers()
            .then((res: any) => {
                const list = Array.isArray(res) ? res : (res?.blocked || []);
                const ids = list.map((b: any) => String(b.id || b.blocked_id || b.userId)).filter(Boolean);
                if (ids.length > 0) {
                    setBlockedUserIds(prev => Array.from(new Set([...prev, ...ids])));
                }
            })
            .catch(() => {});
    }, [currentUser, isActive]);

    // Escape key listener to exit full screen
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && isFullscreen) {
                setIsFullscreen(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isFullscreen]);

    const joinRoom = () => {
        if (!socket || !currentUser || !isActive) return;
        setStatus('connecting');
        const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
        if (token) {
            socket.emit('authenticate', { token });
        }
        socket.emit('join_community');
    };

    useEffect(() => {
        if (!socket || !currentUser || !isActive) return;

        joinRoom();

        // Listeners
        const onJoined = (data: any) => {
            setStatus('connected');
            setErrorMessage("");
            const serverBlocked = Array.isArray(data?.blockedUserIds) ? data.blockedUserIds.map(String) : [];
            if (serverBlocked.length > 0) {
                setBlockedUserIds(prev => Array.from(new Set([...prev, ...serverBlocked])));
                serverBlocked.forEach((id: string) => blockedUserIdsRef.current.add(id));
            }
            if (data?.history && Array.isArray(data.history)) {
                setMessages(data.history.filter((m: any) => !blockedUserIdsRef.current.has(String(m?.sender?.id || m?.sender?.userId))));
            }
        };

        const onError = (data: any) => {
            setStatus('denied');
            if (data?.message) setErrorMessage(data.message);
        };

        const onMsg = (msg: any) => {
            const senderId = String(msg?.sender?.id || msg?.sender?.userId || '');
            if (senderId && blockedUserIdsRef.current.has(senderId)) return;
            setMessages(prev => {
                if (msg?.id && prev.some(m => String(m?.id) === String(msg.id))) {
                    return prev;
                }
                return [...prev, msg].slice(-100); // Keep last 100
            });
        };

        const onUsers = (users: any[]) => {
            setOnlineMembers((Array.isArray(users) ? users : []).filter((u: any) => !blockedUserIdsRef.current.has(String(u.userId || u.id))));
        };

        const onDeleted = ({ messageId }: { messageId: string }) => {
            setMessages(prev => prev.filter(m => m.id !== messageId));
        };

        socket.on('joined_community', onJoined);
        socket.on('community_error', onError);
        socket.on('receive_community_message', onMsg);
        socket.on('update_community_users', onUsers);
        socket.on('community_message_deleted', onDeleted);

        return () => {
            socket.off('joined_community', onJoined);
            socket.off('community_error', onError);
            socket.off('receive_community_message', onMsg);
            socket.off('update_community_users', onUsers);
            socket.off('community_message_deleted', onDeleted);
            socket.emit('leave_community');
        };
    }, [socket, currentUser?.id, isActive]);

    // Auto-scroll
    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages]);

    const handleSend = (e: React.FormEvent) => {
        e.preventDefault();
        if (!inputText.trim()) return;

        socket.emit('send_community_message', { text: inputText });
        setInputText("");
    };

    const handleDeleteMessage = (messageId: string) => {
        if (!messageId) return;
        // Optimistic UI removal
        setMessages(prev => prev.filter(m => m.id !== messageId));
        if (socket) {
            socket.emit('delete_community_message', { messageId });
        }
    };

    const handleViewProfile = (member: any) => {
        if (!member) return;
        const targetId = member.userId || member.id;
        if (!targetId) return;

        if (onViewProfile) {
            onViewProfile(member);
        } else {
            router.push(`/profile/${targetId}`);
        }
        setSelectedMember(null);
        setShowMobileUsersModal(false);
    };

    const handleInstantMessage = (member: any) => {
        if (!member) return;
        const targetId = member.userId || member.id;
        if (!targetId) return;

        if (onInstantMessage) {
            onInstantMessage(member);
        } else {
            window.dispatchEvent(new CustomEvent('openChat', {
                detail: {
                    partnerId: targetId,
                    partnerName: member.name || 'User',
                    partnerPhoto: member.photo || member.photoUrl || ''
                }
            }));
            if (onClose) onClose();
        }
        setSelectedMember(null);
        setShowMobileUsersModal(false);
    };

    if (!currentUser) {
        return (
            <div className="relative w-full h-full flex items-center justify-center bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
            </div>
        );
    }

    if (status === 'denied') {
        return (
            <div className="relative w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gray-50 dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800">
                {onClose && (
                    <button onClick={onClose} className="absolute top-4 right-4 p-2 text-gray-500 hover:text-gray-800 dark:hover:text-white bg-gray-200 dark:bg-gray-800 rounded-full">
                        <X size={20} />
                    </button>
                )}
                <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center justify-center mb-4">
                    <ShieldCheck className="text-blue-500 dark:text-blue-400" size={32} />
                </div>
                <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">Verification Required</h3>
                <p className="text-gray-500 dark:text-gray-400 mb-6 max-w-xs">
                    {errorMessage || "The Community Lounge is a safe space for genuine singles. Verify your profile for FREE to join!"}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                    <button 
                        type="button"
                        onClick={joinRoom} 
                        className="px-5 py-2 bg-gray-200 dark:bg-gray-800 text-gray-800 dark:text-gray-200 rounded-full font-bold text-sm hover:bg-gray-300 dark:hover:bg-gray-700 transition-colors flex items-center gap-1.5"
                    >
                        <RotateCcw size={15} /> Reconnect
                    </button>
                    <button onClick={() => { if(onClose) onClose(); router.push('/dashboard?tab=profile'); }} className="px-6 py-2 bg-blue-600 text-white rounded-full font-bold text-sm hover:bg-blue-700 transition-colors shadow-lg shadow-blue-500/30">
                        Go to Profile to Verify
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div 
            style={(isFullscreen || (isMobile && isKeyboardOpen)) && viewportHeight > 0 ? {
                position: 'fixed',
                left: 0,
                right: 0,
                width: '100%',
                maxWidth: '100%',
                bottom: 'auto',
                zIndex: 2200,
                borderRadius: 0,
                height: `${viewportHeight}px`,
                maxHeight: `${viewportHeight}px`,
                top: `${Math.max(0, viewportTop)}px`
            } : undefined}
            className={`transition-all duration-150 flex flex-col ${
            isFullscreen
                ? 'fixed inset-0 z-[2200] w-screen h-[100dvh] max-h-[100dvh] bg-white dark:bg-gray-950 rounded-none border-0 shadow-none'
                : 'relative w-full h-full bg-white dark:bg-gray-900 rounded-2xl sm:rounded-3xl shadow-xl overflow-hidden border border-gray-100 dark:border-gray-800'
        }`}>
            {/* Header */}
            <div className={`${isKeyboardOpen ? 'p-2 px-3.5' : 'p-3.5 sm:p-4'} bg-gradient-to-r from-indigo-900 via-indigo-900 to-purple-900 text-white flex justify-between items-center shrink-0 transition-all`}>
                <div className="flex items-center gap-3">
                    <div className="bg-white/10 p-2 rounded-xl backdrop-blur-md border border-white/10">
                        <ShieldCheck size={22} className="text-blue-300" />
                    </div>
                    <div>
                        <h2 className="font-bold text-base sm:text-lg flex items-center gap-2">
                            Verified Lounge
                            <span className="bg-emerald-500/20 text-[10px] font-extrabold px-2 py-0.5 rounded-full border border-emerald-400/30 text-emerald-300">LIVE</span>
                        </h2>
                        <p className="text-xs text-indigo-200/90 flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-pulse"></span>
                            Open to all Verified Members
                        </p>
                    </div>
                </div>
                <div className="flex items-center gap-1.5 sm:gap-2">
                    <button 
                        type="button"
                        onClick={() => setShowMobileUsersModal(true)}
                        className="bg-white/10 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 hover:bg-white/20 transition-colors border border-white/10"
                        title="View online members"
                    >
                        <Users size={14} className="text-emerald-300" /> 
                        <span>{onlineMembers.length} <span className="hidden sm:inline">Online</span></span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsFullscreen(prev => !prev)}
                        className="p-1.5 sm:p-2 bg-white/10 hover:bg-white/20 rounded-full transition-all text-white active:scale-95 flex items-center justify-center border border-white/10"
                        title={isFullscreen ? "Exit Fullscreen (Esc)" : "Full Screen View"}
                        aria-label={isFullscreen ? "Exit Fullscreen" : "Full Screen View"}
                    >
                        {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                    </button>
                    {onClose && (
                        <button 
                            type="button"
                            onClick={onClose} 
                            className="p-1.5 sm:p-2 bg-white/10 hover:bg-white/20 rounded-full transition-colors border border-white/10" 
                            title={isFullscreen ? "Close Full Screen" : "Back to Home"}
                        >
                            <X size={16} />
                        </button>
                    )}
                </div>
            </div>

            <div className="flex flex-1 min-h-0 overflow-hidden">
                {/* Messages Area */}
                <div className="flex-1 min-h-0 flex flex-col min-w-0">
                    <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 bg-slate-50 dark:bg-gray-950 relative" ref={scrollRef}>
                        <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-5 pointer-events-none"></div>

                        {/* Welcome Message */}
                        <div className="text-center py-8 text-gray-400 text-sm">
                            <p>🔒 This is a secure, monitored space.</p>
                            <p>Be respectful to your fellow community members.</p>
                        </div>

                        {messages.filter((m) => !blockedUserIds.includes(String(m?.sender?.id || m?.sender?.userId))).map((msg, idx) => {
                            const currentUserId = currentUser?.id || currentUser?.userId;
                            const isMe = Boolean(currentUserId && msg.sender.id === currentUserId);
                            const canDelete = Boolean(msg.id) && isMe;
                            return (
                                <div key={msg.id || idx} className={`flex gap-3 group ${isMe ? 'flex-row-reverse' : ''} animate-in fade-in slide-in-from-bottom-2`}>
                                    <img 
                                        src={isProfilePhotoBlurred(msg.sender, currentUserId) ? '/avatar-fallback.svg' : (msg.sender.photo || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(msg.sender.name || 'User')}`)} 
                                        alt={msg.sender.name || 'Member'}
                                        onClick={() => !isMe && setSelectedMember(msg.sender)}
                                        className={`w-8 h-8 rounded-full border border-gray-200 self-end mb-1 shrink-0 ${isProfilePhotoBlurred(msg.sender, currentUserId) ? 'blur-sm opacity-75' : ''} ${!isMe ? 'cursor-pointer hover:ring-2 hover:ring-indigo-500/50 transition-all' : ''}`} 
                                        onError={(e) => { const t = e.target as HTMLImageElement; t.onerror = null; t.src = '/avatar-fallback.svg'; }} 
                                        title={!isMe ? `Tap to view ${msg.sender.name}'s card or send message` : undefined}
                                    />
                                    <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} max-w-[80%]`}>
                                        {!isMe && (
                                            <button
                                                type="button"
                                                onClick={() => setSelectedMember(msg.sender)}
                                                className="text-[10px] text-gray-500 hover:text-indigo-600 dark:hover:text-indigo-400 ml-1 mb-0.5 flex items-center gap-1 font-bold transition-colors cursor-pointer group/name"
                                                title={`Tap to view ${msg.sender.name}'s matchcard or message`}
                                            >
                                                <span>{msg.sender.name}</span>
                                                {msg.sender.isVerified && <VerificationBadge size={10} />}
                                                <span className="text-[10px] text-indigo-500 opacity-0 group-hover/name:opacity-100 transition-opacity ml-1">· view card</span>
                                            </button>
                                        )}
                                        <div className={`flex items-center gap-1.5 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
                                            <div className={`px-4 py-2 rounded-2xl shadow-sm text-sm break-words ${isMe
                                                ? 'bg-indigo-600 text-white rounded-br-sm'
                                                : 'bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 border border-gray-100 dark:border-gray-700 rounded-bl-sm'
                                                }`}>
                                                {msg.text}
                                            </div>
                                            {!isMe && msg.sender?.id && (
                                                <button
                                                    type="button"
                                                    onClick={() => setReportTarget({ id: String(msg.sender.userId || msg.sender.id), name: msg.sender.name || 'Member' })}
                                                    title="Report & Block User"
                                                    className="opacity-60 sm:opacity-0 group-hover:opacity-100 p-1.5 text-gray-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-full transition-all"
                                                >
                                                    <Flag size={13} />
                                                </button>
                                            )}
                                            {canDelete && (
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteMessage(msg.id)}
                                                    title="Delete your message"
                                                    className="opacity-60 sm:opacity-0 group-hover:opacity-100 p-1.5 text-gray-400 hover:text-red-500 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-full transition-all"
                                                >
                                                    <Trash2 size={13} />
                                                </button>
                                            )}
                                        </div>
                                        <span className="text-[10px] text-gray-400 mt-0.5 px-1">
                                            {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Input Area */}
                    <form onSubmit={handleSend} className={`px-2.5 pt-2 sm:px-3 sm:pt-2.5 bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border-t border-gray-200/80 dark:border-gray-800 flex items-center gap-2 shrink-0 z-20 ${isKeyboardOpen ? 'pb-2' : 'pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] lg:pb-3'}`}>
                        <input
                            type="text"
                            value={inputText}
                            onChange={(e) => setInputText(e.target.value)}
                            enterKeyHint="send"
                            autoComplete="off"
                            autoCorrect="on"
                            autoCapitalize="sentences"
                            spellCheck={true}
                            onFocus={(e) => {
                                if (typeof window !== 'undefined') {
                                    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                                    document.documentElement.scrollTop = 0;
                                    document.body.scrollTop = 0;
                                }
                                const formEl = e.currentTarget.closest('form');
                                [80, 260, 450].forEach((delay) => {
                                    setTimeout(() => {
                                        if (typeof window !== 'undefined' && isMobile) {
                                            window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
                                        }
                                        if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
                                        if (!isMobile) {
                                            formEl?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                                        }
                                    }, delay);
                                });
                            }}
                            placeholder="Message the lounge..."
                            className="flex-1 min-w-0 min-h-[40px] bg-gray-100/90 dark:bg-gray-800 text-gray-800 dark:text-white rounded-full px-4 py-2 text-base md:text-sm focus:outline-none focus:bg-white dark:focus:bg-gray-800 focus:ring-2 focus:ring-indigo-500/20 border border-gray-200/80 dark:border-gray-700 focus:border-indigo-400 dark:focus:border-indigo-500 transition-all placeholder:text-gray-400 dark:placeholder:text-gray-500"
                        />
                        <button
                            type="submit"
                            onMouseDown={(e) => e.preventDefault()}
                            disabled={!inputText.trim() || status !== 'connected'}
                            aria-label="Send message"
                            className="h-10 w-10 shrink-0 flex items-center justify-center bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-full hover:shadow-md active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed transition-all shadow-sm cursor-pointer"
                        >
                            <Send size={17} className="-ml-0.5" />
                        </button>
                    </form>
                </div>

                {/* Sidebar (Desktop Only) - Integrated */}
                <div className="hidden md:flex w-72 bg-white dark:bg-gray-900 border-l border-gray-100 dark:border-gray-800 flex-col">
                    <div className="p-4 border-b border-gray-100 dark:border-gray-800 font-bold text-sm text-gray-700 dark:text-gray-200 flex justify-between items-center">
                        <span>Online Members</span>
                        <span className="bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 px-2 py-0.5 rounded-full text-xs">{onlineMembers.length}</span>
                    </div>
                    <div className="flex-1 overflow-y-auto p-2 space-y-1">
                        {onlineMembers.filter((u) => !blockedUserIds.includes(String(u.userId || u.id))).map((u, i) => {
                            const currentUserId = currentUser?.id || currentUser?.userId;
                            const isCurrentUser = (u.userId || u.id) === currentUserId;
                            return (
                                <div 
                                    key={i} 
                                    onClick={() => !isCurrentUser && setSelectedMember(u)}
                                    className="flex items-center justify-between p-2 hover:bg-gray-50 dark:hover:bg-gray-800/50 rounded-lg transition-colors cursor-pointer group"
                                >
                                    <div className="flex items-center gap-3 min-w-0 flex-1">
                                        <div className="w-8 h-8 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden border border-gray-200 dark:border-gray-700 shrink-0">
                                            {u.photo ? (
                                                <img src={u.photo} alt={u.name || 'Online member'} className="w-full h-full object-cover" />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center text-gray-500 dark:text-gray-400 text-xs font-bold">
                                                    {u.name[0]}
                                                </div>
                                            )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="font-bold text-xs text-gray-800 dark:text-gray-200 truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors flex items-center gap-1">
                                                <span>{u.name}</span>
                                                {isCurrentUser && <span className="text-[10px] text-gray-400 font-normal">(You)</span>}
                                                {u.isVerified && <VerificationBadge size={10} />}
                                            </p>
                                            <p className="text-[10px] text-green-500 flex items-center gap-1">
                                                <span className="w-1.5 h-1.5 bg-green-500 rounded-full"></span> Online
                                            </p>
                                        </div>
                                    </div>

                                    {!isCurrentUser && (
                                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleInstantMessage(u);
                                                }}
                                                title={`Send instant message to ${u.name}`}
                                                className="p-1.5 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-600 hover:text-white rounded-lg transition-colors"
                                            >
                                                <MessageCircle size={13} />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleViewProfile(u);
                                                }}
                                                title={`View ${u.name}'s matchcard`}
                                                className="p-1.5 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors"
                                            >
                                                <User size={13} />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Mobile Users Modal */}
            {showMobileUsersModal && (
                <div className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-gray-900 md:hidden animate-in slide-in-from-bottom-full duration-300">
                    <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center bg-gray-50 dark:bg-gray-900">
                        <div className="flex items-center gap-2">
                            <h3 className="font-bold text-gray-900 dark:text-white">Online Members</h3>
                            <span className="bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 px-2 py-0.5 rounded-full text-xs font-bold">{onlineMembers.length}</span>
                        </div>
                        <button onClick={() => setShowMobileUsersModal(false)} className="p-2 hover:bg-gray-200 dark:hover:bg-gray-800 rounded-full">
                            <svg className="w-5 h-5 text-gray-500" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                                <path d="M6 18L18 6M6 6l12 12"></path>
                            </svg>
                        </button>
                    </div>
                    <div className="flex-1 overflow-y-auto p-4 space-y-2">
                        {onlineMembers.filter((u) => !blockedUserIds.includes(String(u.userId || u.id))).map((u, i) => {
                            const currentUserId = currentUser?.id || currentUser?.userId;
                            const isCurrentUser = (u.userId || u.id) === currentUserId;
                            return (
                                <div 
                                    key={i} 
                                    onClick={() => !isCurrentUser && setSelectedMember(u)}
                                    className="flex items-center justify-between gap-3 p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-100 dark:border-gray-800 cursor-pointer active:scale-[0.99] transition-transform"
                                >
                                    <div className="flex items-center gap-3 min-w-0 flex-1">
                                        <div className="w-10 h-10 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden border-2 border-white dark:border-gray-800 shadow-sm shrink-0">
                                            {u.photo ? (
                                                <img src={isProfilePhotoBlurred(u, currentUserId) ? '/avatar-fallback.svg' : u.photo} alt={u.name || 'Lounge member'} className={`w-full h-full object-cover ${isProfilePhotoBlurred(u, currentUserId) ? 'blur-lg scale-110' : ''}`} onError={(e) => { const t = e.target as HTMLImageElement; t.onerror = null; t.src = '/avatar-fallback.svg'; }} />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center text-gray-500 dark:text-gray-400 font-bold">
                                                    {u.name[0]}
                                                </div>
                                            )}
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <p className="font-bold text-sm text-gray-900 dark:text-white truncate flex items-center gap-1.5">
                                                <span>{u.name}</span>
                                                {isCurrentUser && <span className="text-[10px] text-gray-400 font-normal">(You)</span>}
                                                {u.isVerified && <VerificationBadge size={12} />}
                                            </p>
                                            <p className="text-xs text-green-500 flex items-center gap-1 mt-0.5 font-medium">
                                                <span className="w-1.5 h-1.5 bg-green-500 rounded-full shadow-[0_0_4px_rgba(34,197,94,0.5)]"></span> Online
                                            </p>
                                        </div>
                                    </div>

                                    {!isCurrentUser && (
                                        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                                            <button
                                                type="button"
                                                onClick={() => handleInstantMessage(u)}
                                                className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1 shadow-sm transition-colors"
                                                title="Send instant message"
                                            >
                                                <MessageCircle size={13} />
                                                <span>Chat</span>
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => handleViewProfile(u)}
                                                className="px-2.5 py-1.5 bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600 text-gray-800 dark:text-gray-200 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors"
                                                title="View matchcard"
                                            >
                                                <User size={13} />
                                                <span>Card</span>
                                            </button>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                        {onlineMembers.length === 0 && (
                            <div className="text-center py-10 text-gray-500 text-sm">
                                No one else is here right now.
                            </div>
                        )}
                    </div>
                </div>
            )}

            <ReportModal
                isOpen={!!reportTarget}
                onClose={() => setReportTarget(null)}
                targetUserId={reportTarget?.id || ''}
                targetUserName={reportTarget?.name || 'Member'}
                onSuccess={() => {
                    if (!reportTarget?.id) return;
                    const id = String(reportTarget.id);
                    setBlockedUserIds(prev => Array.from(new Set([...prev, id])));
                    blockedUserIdsRef.current.add(id);
                    setMessages(prev => prev.filter(m => String(m?.sender?.id || m?.sender?.userId) !== id));
                    setOnlineMembers(prev => prev.filter(u => String(u.userId || u.id) !== id));
                    setSelectedMember(null);
                }}
            />

            {/* Quick Action Modal: Member Card & Instant Chat */}
            {selectedMember && (
                <div 
                    className="fixed inset-0 z-[2500] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
                    onClick={() => setSelectedMember(null)}
                >
                    <div 
                        className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-3xl w-full max-w-xs overflow-hidden shadow-2xl p-6 flex flex-col items-center text-center relative animate-in zoom-in-95 duration-200"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <button 
                            type="button"
                            onClick={() => setSelectedMember(null)}
                            className="absolute top-4 right-4 p-1.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                        >
                            <X size={18} />
                        </button>

                        <div className="relative mb-3 mt-1">
                            <img 
                                src={isProfilePhotoBlurred(selectedMember, currentUser?.id || currentUser?.userId) ? '/avatar-fallback.svg' : (selectedMember.photo || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(selectedMember.name || 'User')}`)} 
                                alt={selectedMember.name || 'Selected member'}
                                className={`w-20 h-20 rounded-full object-cover border-4 border-indigo-500/20 shadow-lg ${isProfilePhotoBlurred(selectedMember, currentUser?.id || currentUser?.userId) ? 'blur-lg' : ''}`}
                                onError={(e) => { const t = e.target as HTMLImageElement; t.onerror = null; t.src = '/avatar-fallback.svg'; }}
                            />
                            <span className="absolute bottom-0 right-1 w-4 h-4 bg-green-500 border-2 border-white dark:border-gray-900 rounded-full shadow-[0_0_8px_rgba(34,197,94,0.6)]"></span>
                        </div>

                        <h3 className="font-bold text-base text-gray-900 dark:text-white flex items-center gap-1.5 justify-center">
                            <span>{selectedMember.name}</span>
                            {selectedMember.isVerified && <VerificationBadge size={14} />}
                        </h3>
                        <p className="text-xs text-green-500 font-medium flex items-center gap-1 mt-0.5 justify-center">
                            <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></span> Active in Lounge right now
                        </p>

                        <div className="w-full flex flex-col gap-2.5 mt-6">
                            <button
                                type="button"
                                onClick={() => handleInstantMessage(selectedMember)}
                                className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-bold text-sm rounded-2xl shadow-lg shadow-indigo-500/25 transition-all active:scale-95"
                            >
                                <MessageCircle size={17} />
                                Send Instant Message
                            </button>
                            <button
                                type="button"
                                onClick={() => handleViewProfile(selectedMember)}
                                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 text-gray-800 dark:text-white font-bold text-xs rounded-2xl border border-gray-200 dark:border-gray-700 transition-all active:scale-95"
                            >
                                <User size={15} />
                                View Matchcard
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const id = String(selectedMember.userId || selectedMember.id || '');
                                    if (!id) return;
                                    setReportTarget({ id, name: selectedMember.name || 'Member' });
                                }}
                                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/40 text-rose-600 dark:text-rose-400 font-bold text-xs rounded-2xl border border-rose-200 dark:border-rose-800/50 transition-all active:scale-95"
                            >
                                <Flag size={14} />
                                Report & Block User
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

'use client';

import React, { useEffect, useState, useRef } from 'react';
import { Send, MapPin, Sparkles, UserX, ShieldCheck, Heart, UserCheck, X, RefreshCw, Lock, Unlock, Flag } from 'lucide-react';
import { useSocket } from '@/context/SocketContext';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/ui/Toast';
import ReportModal from './ReportModal';
import { useVisualViewport } from '@/lib/useVisualViewport';

interface AnonymousPartner {
    id: string;
    name: string;
    photoUrl: string;
    location?: string;
    age?: number;
    gender?: string;
    realName?: string;
    realPhotoUrl?: string;
}

interface Message {
    id: string;
    senderId: string;
    text: string;
    timestamp: number;
}

interface AnonymousStrangerChatProps {
    onClose: () => void;
}

export default function AnonymousStrangerChat({ onClose }: AnonymousStrangerChatProps) {
    const { socket } = useSocket();
    const { user: currentUser } = useAuth() as any;
    const toast = useToast();

    const [isSearching, setIsSearching] = useState(true);
    const [waitingStatus, setWaitingStatus] = useState('');
    const [partner, setPartner] = useState<AnonymousPartner | null>(null);
    const [messages, setMessages] = useState<Message[]>([]);
    const [inputText, setInputText] = useState('');
    const [revealRequestedByMe, setRevealRequestedByMe] = useState(false);
    const [revealRequestedByPartner, setRevealRequestedByPartner] = useState(false);
    const [isRevealed, setIsRevealed] = useState(false);
    const [showReportModal, setShowReportModal] = useState(false);

    const messagesEndRef = useRef<HTMLDivElement>(null);
    const { isMobile, isKeyboardOpen, viewportHeight, viewportTop } = useVisualViewport();

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    };

    useEffect(() => {
        if (isKeyboardOpen) {
            setTimeout(scrollToBottom, 80);
            setTimeout(scrollToBottom, 250);
        }
    }, [isKeyboardOpen]);

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

    // Initialize Socket Listeners for Anonymous Matchmaking
    useEffect(() => {
        if (!socket) return;

        // Auto-join stranger queue
        const targetGender = currentUser?.gender?.toLowerCase() === 'female' ? 'male' : 'female';
        socket.emit('join_speed_dating_lobby', { targetGender });
        setIsSearching(true);

        const handleMatchFound = (data: { partner: AnonymousPartner; initiator: boolean }) => {
            setIsSearching(false);
            setPartner(data.partner);
            setRevealRequestedByMe(false);
            setRevealRequestedByPartner(false);
            setIsRevealed(false);
            const genderLabel = (data.partner.gender?.toLowerCase() === 'female' || data.partner.gender?.toLowerCase() === 'woman') ? 'Female ♀️' : 'Male ♂️';
            setMessages([
                {
                    id: 'sys_1',
                    senderId: 'system',
                    text: `🎭 Connected with a Verified ${genderLabel} Member from ${data.partner.location || 'a nearby city'}! Real identity & photos are 100% hidden until both tap 'Reveal & Connect'.`,
                    timestamp: Date.now()
                }
            ]);
            toast.success(`🎭 Connected with a Verified Single ${genderLabel}!`);
        };

        const handlePartnerSkipped = () => {
            toast.info("Partner skipped. Finding another stranger...");
            setPartner(null);
            setMessages([]);
            setIsRevealed(false);
            setRevealRequestedByMe(false);
            setRevealRequestedByPartner(false);
            setIsSearching(true);
            socket.emit('join_speed_dating_lobby', { targetGender });
        };

        const handleRevealRequested = () => {
            setRevealRequestedByPartner(true);
            setMessages(prev => [
                ...prev,
                {
                    id: `sys_req_${Date.now()}`,
                    senderId: 'system',
                    text: `🤝 Stranger requested to Connect & Reveal Profiles! Tap 'Accept & Connect' below to agree.`,
                    timestamp: Date.now()
                }
            ]);
            toast.info("🤝 Stranger requested to Connect & Reveal Profiles!");
        };

        const handleRevealDeclined = () => {
            setRevealRequestedByMe(false);
            setMessages(prev => [
                ...prev,
                {
                    id: `sys_dec_${Date.now()}`,
                    senderId: 'system',
                    text: `🔒 Stranger preferred to stay anonymous for now. You can keep chatting!`,
                    timestamp: Date.now()
                }
            ]);
            toast.info("Stranger preferred to stay anonymous for now.");
        };

        const handleIdentityRevealed = (data: { realUser: any }) => {
            setIsRevealed(true);
            setRevealRequestedByMe(false);
            setRevealRequestedByPartner(false);
            if (data.realUser) {
                setPartner(prev => prev ? {
                    ...prev,
                    name: data.realUser.full_name || prev.name,
                    photoUrl: data.realUser.avatar_url || prev.photoUrl
                } : null);
            }
            setMessages(prev => [
                ...prev,
                {
                    id: `sys_rev_${Date.now()}`,
                    senderId: 'system',
                    text: `🎉 Mutual consent confirmed! Real identities revealed & saved to your Matches.`,
                    timestamp: Date.now()
                }
            ]);
            toast.success("🎉 Mutual consent confirmed! Identities revealed.");
        };

        const handleAnonymousMessage = (msg: { from: string; text: string }) => {
            setMessages(prev => [
                ...prev,
                {
                    id: `msg_${Date.now()}_${Math.random()}`,
                    senderId: msg.from,
                    text: msg.text,
                    timestamp: Date.now()
                }
            ]);
        };

        const handleSpeedDateWaiting = (data: { message?: string }) => {
            if (data?.message) {
                setWaitingStatus(data.message);
            }
        };

        socket.on('speed_date_match_found', handleMatchFound);
        socket.on('anonymous_chat_partner_skipped', handlePartnerSkipped);
        socket.on('anonymous_chat_reveal_requested', handleRevealRequested);
        socket.on('anonymous_chat_reveal_declined', handleRevealDeclined);
        socket.on('anonymous_chat_identity_revealed', handleIdentityRevealed);
        socket.on('anonymous_chat_message', handleAnonymousMessage);
        socket.on('speed_date_waiting', handleSpeedDateWaiting);

        return () => {
            socket.off('speed_date_match_found', handleMatchFound);
            socket.off('anonymous_chat_partner_skipped', handlePartnerSkipped);
            socket.off('anonymous_chat_reveal_requested', handleRevealRequested);
            socket.off('anonymous_chat_reveal_declined', handleRevealDeclined);
            socket.off('anonymous_chat_identity_revealed', handleIdentityRevealed);
            socket.off('anonymous_chat_message', handleAnonymousMessage);
            socket.off('speed_date_waiting', handleSpeedDateWaiting);
            socket.emit('leave_speed_dating_lobby');
        };
    }, [socket, currentUser]);

    // Send Message Handler
    const handleSendMessage = (e: React.FormEvent) => {
        e.preventDefault();
        if (!inputText.trim() || !partner || !socket) return;

        const newMsg: Message = {
            id: `msg_${Date.now()}`,
            senderId: currentUser?.id || 'me',
            text: inputText.trim(),
            timestamp: Date.now()
        };

        setMessages(prev => [...prev, newMsg]);

        // Send via Socket to partner
        socket.emit('anonymous_chat_message', {
            to: partner.id,
            text: inputText.trim()
        });

        setInputText('');
    };

    // Skip Stranger Handler
    const handleSkip = () => {
        if (!socket) return;
        toast.info("Skipped. Searching for next stranger...");
        setPartner(null);
        setMessages([]);
        setIsRevealed(false);
        setRevealRequestedByMe(false);
        setRevealRequestedByPartner(false);
        setIsSearching(true);

        const targetGender = currentUser?.gender?.toLowerCase() === 'female' ? 'male' : 'female';
        socket.emit('anonymous_chat_skip', { partnerId: partner?.id });
    };

    // Step 1: User A requests reveal
    const handleRequestReveal = () => {
        if (!socket || !partner) return;
        setRevealRequestedByMe(true);
        socket.emit('anonymous_chat_reveal_request', { partnerId: partner.id });
        setMessages(prev => [
            ...prev,
            {
                id: `sys_req_me_${Date.now()}`,
                senderId: 'system',
                text: `🤝 You requested to Connect & Reveal Profiles. Waiting for Stranger's consent...`,
                timestamp: Date.now()
            }
        ]);
        toast.info("Connection request sent! Waiting for Stranger's consent.");
    };

    // Step 2: User B accepts reveal
    const handleAcceptReveal = () => {
        if (!socket || !partner) return;
        setRevealRequestedByPartner(false);
        socket.emit('anonymous_chat_reveal_accept', { partnerId: partner.id });
        toast.success("You accepted! Revealing identities...");
    };

    // Step 3: User B declines reveal
    const handleDeclineReveal = () => {
        if (!socket || !partner) return;
        setRevealRequestedByPartner(false);
        socket.emit('anonymous_chat_reveal_decline', { partnerId: partner.id });
        setMessages(prev => [
            ...prev,
            {
                id: `sys_dec_me_${Date.now()}`,
                senderId: 'system',
                text: `🔒 You declined the request. Staying anonymous.`,
                timestamp: Date.now()
            }
        ]);
        toast.info("You declined. Staying anonymous.");
    };

    return (
        <div className="fixed inset-0 z-[99990] flex flex-col items-center justify-center sm:p-4">
            <div className="fixed inset-0 bg-black/95 backdrop-blur-md pointer-events-none" aria-hidden="true" />
            <div 
                style={isMobile && viewportHeight > 0 ? {
                    height: `${viewportHeight}px`,
                    maxHeight: `${viewportHeight}px`,
                    top: `${Math.max(0, viewportTop)}px`,
                    position: 'fixed',
                    left: 0,
                    right: 0,
                    width: '100%',
                    maxWidth: '100%',
                    bottom: 'auto',
                    borderRadius: 0,
                } : undefined}
                className="w-full max-w-xl bg-slate-900 border border-indigo-500/30 rounded-none sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col h-[100dvh] sm:h-[85dvh] relative z-10"
            >

                {/* HEADER BAR */}
                <div className={`bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 ${isKeyboardOpen ? 'p-2 px-3.5' : 'p-4'} border-b border-indigo-500/20 flex items-center justify-between z-10 shrink-0 transition-all`}>
                    <div className="flex items-center gap-3">
                        <div className="relative">
                            <img
                                src={partner?.photoUrl || `https://api.dicebear.com/7.x/shapes/svg?seed=anonymous`}
                                alt="Partner"
                                className={`${isKeyboardOpen ? 'w-8 h-8' : 'w-11 h-11'} rounded-full object-cover border-2 border-indigo-500/40 bg-indigo-950 transition-all`}
                            />
                            <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 bg-emerald-500 border-2 border-slate-900 rounded-full"></div>
                        </div>

                        <div>
                            <div className="flex items-center gap-2">
                                <h3 className="text-white font-bold text-base tracking-tight">
                                    {isSearching ? 'Searching Stranger...' : (partner?.name || 'Anonymous Stranger')}
                                </h3>
                                {isRevealed ? (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded-full">
                                        <Unlock className="w-3 h-3" /> Revealed
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-black bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2 py-0.5 rounded-full">
                                        <Lock className="w-3 h-3" /> Hidden Identity
                                    </span>
                                )}
                            </div>

                            {partner && (
                                <div className="flex items-center gap-2 text-xs text-indigo-200/80 mt-0.5 flex-wrap">
                                    <span className="inline-flex items-center gap-1 font-bold text-pink-300 bg-pink-500/20 px-2 py-0.5 rounded-md border border-pink-500/30">
                                        {(partner.gender?.toLowerCase() === 'female' || partner.gender?.toLowerCase() === 'woman') ? '♀️ Single Female' : '♂️ Single Male'}
                                    </span>
                                    <span className="flex items-center gap-1">
                                        <MapPin size={12} className="text-pink-400" />
                                        {typeof partner.location === 'string' ? partner.location : (((partner.location as any)?.city) || 'Verified Location')}
                                    </span>
                                    <span>•</span>
                                    <span>Age {partner.age || 24}</span>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        {partner && (
                            <button
                                type="button"
                                onClick={() => setShowReportModal(true)}
                                title="Report & Block Stranger"
                                aria-label="Report Stranger"
                                className="p-2 rounded-full bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 border border-rose-500/30 transition-all cursor-pointer"
                            >
                                <Flag size={17} />
                            </button>
                        )}
                        <button
                            onClick={onClose}
                            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-all cursor-pointer"
                        >
                            <X size={20} />
                        </button>
                    </div>
                </div>

                {/* SEARCHING RADAR SCREEN */}
                {!socket ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center relative overflow-hidden space-y-4">
                        <div className="w-20 h-20 rounded-full bg-rose-500/15 border border-rose-500/30 flex items-center justify-center">
                            <Sparkles className="w-9 h-9 text-rose-400" />
                        </div>
                        <div>
                            <h4 className="text-xl font-bold text-white mb-1">Connection Unavailable</h4>
                            <p className="text-xs text-slate-300 max-w-sm leading-relaxed">
                                Live chat server is currently reconnecting. Please wait a moment or try again.
                            </p>
                        </div>
                        <div className="flex items-center gap-2 pt-2">
                            <button
                                onClick={onClose}
                                className="px-5 py-2.5 bg-white/10 hover:bg-white/20 border border-white/15 rounded-xl text-xs font-semibold text-white transition-all cursor-pointer"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                ) : isSearching ? (
                    <div className="flex-1 flex flex-col items-center justify-center p-8 text-center relative overflow-hidden space-y-4">
                        <div className="w-24 h-24 rounded-full border-4 border-indigo-500/30 flex items-center justify-center animate-ping" style={{ animationDuration: '2s' }}>
                            <Sparkles className="w-10 h-10 text-indigo-400 animate-pulse" />
                        </div>
                        <div>
                            <h4 className="text-xl font-bold text-white mb-1">
                                Searching {currentUser?.gender?.toLowerCase() === 'female' ? 'Single Male ♂️' : 'Single Female ♀️'}...
                            </h4>
                            <p className="text-xs text-indigo-200/80 max-w-sm leading-relaxed">
                                {waitingStatus || `Right now no opposite-gender members are online in the lobby. You will be matched instantly as soon as someone joins!`}
                            </p>
                        </div>
                        <div className="pt-2">
                            <button
                                onClick={onClose}
                                className="px-5 py-2.5 bg-white/10 hover:bg-white/20 border border-white/15 rounded-xl text-xs font-semibold text-white transition-all cursor-pointer"
                            >
                                Exit Lobby
                            </button>
                        </div>
                    </div>
                ) : (
                    /* CHAT MESSAGES BODY */
                    <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-slate-950/60">
                        {messages.map((msg) => {
                            if (msg.senderId === 'system') {
                                return (
                                    <div key={msg.id} className="my-3 p-3 bg-indigo-950/50 border border-indigo-500/30 rounded-2xl text-center text-xs text-indigo-200 font-medium max-w-md mx-auto backdrop-blur-sm">
                                        {msg.text}
                                    </div>
                                );
                            }

                            const isMe = msg.senderId === (currentUser?.id || 'me');

                            return (
                                <div
                                    key={msg.id}
                                    className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}
                                >
                                    <div
                                        className={`max-w-[78%] px-4 py-2.5 rounded-2xl text-sm font-medium leading-relaxed ${
                                            isMe
                                                ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-br-none shadow-md'
                                                : 'bg-slate-800 text-gray-100 border border-white/10 rounded-bl-none shadow-md'
                                        }`}
                                    >
                                        {msg.text}
                                    </div>
                                </div>
                            );
                        })}
                        <div ref={messagesEndRef} />
                    </div>
                )}

                {/* BOTTOM ACTION & INPUT BAR */}
                {!isSearching && partner && (
                    <div className={`${isKeyboardOpen ? 'px-2.5 py-2 space-y-1.5' : 'px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] space-y-2.5'} bg-slate-900/95 backdrop-blur-md border-t border-indigo-500/20 shrink-0 z-20`}>

                        {/* Interactive Mutual Consent Request Card */}
                        {revealRequestedByPartner && !isRevealed && (
                            <div className="p-3 bg-gradient-to-r from-purple-900/95 via-indigo-900/95 to-slate-900 border border-amber-400/40 rounded-2xl flex flex-col gap-2 animate-in fade-in duration-200 shadow-xl">
                                <div className="flex items-center gap-2 text-amber-300 font-bold text-xs">
                                    <span>💖</span>
                                    <span>Stranger wants to Connect & Reveal Profiles!</span>
                                </div>
                                <p className="text-[11px] text-gray-200 font-medium">
                                    Do you feel comfortable revealing your real name & profile picture to connect?
                                </p>
                                <div className="flex gap-2 pt-1">
                                    <button
                                        onClick={handleAcceptReveal}
                                        className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-md transition-all active:scale-95 cursor-pointer"
                                    >
                                        ✅ Yes, Accept & Connect
                                    </button>
                                    <button
                                        onClick={handleDeclineReveal}
                                        className="flex-1 py-2 bg-slate-800 hover:bg-slate-700 text-gray-300 font-bold text-xs rounded-xl border border-white/10 transition-all active:scale-95 cursor-pointer"
                                    >
                                        ❌ Keep Anonymous
                                    </button>
                                </div>
                            </div>
                        )}

                        {/* Quick Control Actions */}
                        <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                            <button
                                onClick={handleSkip}
                                className={`flex-1 ${isKeyboardOpen ? 'py-1.5' : 'py-2'} px-2.5 sm:px-3 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap transition-all active:scale-95 cursor-pointer`}
                            >
                                <UserX size={15} className="shrink-0" />
                                <span>Skip</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => setShowReportModal(true)}
                                className={`${isKeyboardOpen ? 'py-1.5' : 'py-2'} px-2.5 sm:px-3 bg-slate-800 hover:bg-rose-950/60 border border-rose-500/30 text-rose-300 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap transition-all active:scale-95 cursor-pointer`}
                                title="Report and block this stranger"
                            >
                                <Flag size={14} className="shrink-0" />
                                <span className="max-[359px]:hidden">Report</span>
                            </button>

                            <button
                                onClick={handleRequestReveal}
                                disabled={isRevealed || revealRequestedByMe || revealRequestedByPartner}
                                className={`flex-1 ${isKeyboardOpen ? 'py-1.5' : 'py-2'} px-2.5 sm:px-4 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap transition-all active:scale-95 cursor-pointer ${
                                    isRevealed
                                        ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                                        : revealRequestedByMe
                                            ? 'bg-amber-500/20 border border-amber-500/40 text-amber-300 opacity-80 cursor-wait'
                                            : 'bg-gradient-to-r from-amber-500 to-indigo-600 hover:from-amber-600 hover:to-indigo-700 text-white shadow-lg shadow-amber-500/20'
                                }`}
                            >
                                <Heart size={15} className={`shrink-0 ${isRevealed ? 'fill-emerald-400' : 'fill-white'}`} />
                                <span>
                                    {isRevealed ? 'Connected' : revealRequestedByMe ? 'Waiting...' : (
                                        <>
                                            <span className="min-[400px]:hidden">Reveal</span>
                                            <span className="hidden min-[400px]:inline">Reveal &amp; Connect</span>
                                        </>
                                    )}
                                </span>
                            </button>
                        </div>

                        {/* Input Box */}
                        <form onSubmit={handleSendMessage} className="flex items-center gap-2 shrink-0">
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
                                            scrollToBottom();
                                            if (!isMobile) {
                                                formEl?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                                            }
                                        }, delay);
                                    });
                                }}
                                placeholder="Message stranger..."
                                className="flex-1 min-w-0 min-h-[40px] bg-slate-800 border border-white/15 rounded-full px-4 py-2 text-base md:text-sm text-white placeholder-gray-400 focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/25 transition-all"
                            />
                            <button
                                type="submit"
                                onMouseDown={(e) => e.preventDefault()}
                                disabled={!inputText.trim()}
                                aria-label="Send message"
                                className="h-10 w-10 shrink-0 flex items-center justify-center bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:opacity-40 text-white rounded-full transition-all shadow-md active:scale-95 cursor-pointer"
                            >
                                <Send size={17} className="-ml-0.5" />
                            </button>
                        </form>
                    </div>
                )}
            </div>

            {partner && (
                <ReportModal
                    isOpen={showReportModal}
                    onClose={() => setShowReportModal(false)}
                    targetUserId={partner.id}
                    targetUserName={partner.name || 'Anonymous Stranger'}
                    onSuccess={() => {
                        handleSkip();
                    }}
                />
            )}
        </div>
    );
}

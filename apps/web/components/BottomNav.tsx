'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Heart, Users, MessageCircle, User, Coffee, MapPin, Calendar, MoreHorizontal, X, Home, Video, Headphones } from 'lucide-react';

interface BottomNavProps {
    activeTab: string;
    setActiveTab: (tab: string) => void;
    requestsCount: number;
    unreadCount: number;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, setActiveTab, requestsCount, unreadCount }) => {
    const [showMore, setShowMore] = useState(false);
    const moreRef = useRef<HTMLDivElement>(null);
    const moreButtonRef = useRef<HTMLButtonElement>(null);

    // Close drawer when clicking outside
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            const clickedOutsidePopup = moreRef.current && !moreRef.current.contains(e.target as Node);
            const clickedMoreButton = moreButtonRef.current && moreButtonRef.current.contains(e.target as Node);
            if (clickedOutsidePopup && !clickedMoreButton) {
                setShowMore(false);
            }
        };
        if (showMore) document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [showMore]);

    // Primary nav — 5 core tabs always visible on mobile & tablet
    const primaryItems = useMemo(() => [
        { id: 'home', label: 'Home', icon: Home, gradient: 'from-indigo-500 to-purple-600' },
        { id: 'matches', label: 'Matches', icon: Heart, gradient: 'from-rose-500 to-pink-500' },
        { id: 'live_events', label: 'Live', fullLabel: 'Video', icon: Video, gradient: 'from-rose-500 to-indigo-600' },
        { id: 'connections', label: 'Chat', icon: MessageCircle, badge: unreadCount, gradient: 'from-emerald-500 to-teal-500' },
        { id: 'requests', label: 'Requests', icon: Users, badge: requestsCount, gradient: 'from-amber-500 to-orange-500' },
    ], [unreadCount, requestsCount]);

    // Secondary items in "More"
    const secondaryItems: Array<{ id: string; label: string; icon: any; gradient: string; badge?: number }> = useMemo(() => [
        { id: 'jukebox', label: 'Music & Video Jukebox 🎧', icon: Headphones, gradient: 'from-pink-500 to-rose-500' },
        { id: 'profile', label: 'My Profile & Settings', icon: User, gradient: 'from-blue-500 to-cyan-500' },
        { id: 'map', label: 'Interactive Live Map', icon: MapPin, gradient: 'from-purple-500 to-indigo-500' },
        { id: 'events', label: 'Real-World Meetups', icon: Calendar, gradient: 'from-violet-500 to-purple-600' },
        { id: 'community', label: 'Verified Lounge', icon: Coffee, gradient: 'from-indigo-500 to-blue-500' },
    ], []);

    const isMoreActive = secondaryItems.some(i => i.id === activeTab);
    const moreBadge = 0;

    const handleSelect = (id: string) => {
        if (id === 'jukebox') {
            window.dispatchEvent(new CustomEvent('open-jukebox'));
            setShowMore(false);
            return;
        }
        setActiveTab(id);
        setShowMore(false);
    };

    return (
        <nav
            aria-label="Mobile Navigation"
            className="fixed bottom-0 left-0 right-0 z-[1000] lg:hidden w-full bg-white/95 dark:bg-gray-950/95 backdrop-blur-xl border-t border-gray-200/80 dark:border-gray-800/80 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] dark:shadow-[0_-4px_24px_rgba(0,0,0,0.35)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] select-none"
        >
            <div className="relative w-full max-w-2xl mx-auto">

                {/* ─── More Popup (renders ABOVE the nav bar) ─── */}
                {showMore && (
                    <div
                        ref={moreRef}
                        className="absolute bottom-full mb-2 right-2 sm:right-3 w-52 bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-100 dark:border-gray-800 overflow-hidden animate-in slide-in-from-bottom-4 fade-in duration-200"
                        style={{ zIndex: 1001 }}
                    >
                        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-gray-800">
                            <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wider">More</span>
                            <button onClick={() => setShowMore(false)} aria-label="Close menu" className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1 rounded-md">
                                <X size={14} />
                            </button>
                        </div>
                        {secondaryItems.map((item) => {
                            const isActive = activeTab === item.id;
                            return (
                                <button
                                    key={item.id}
                                    onClick={() => handleSelect(item.id)}
                                    className={`w-full flex items-center gap-3 px-4 py-3.5 transition-all text-left ${
                                        isActive
                                            ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300'
                                            : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                                    }`}
                                >
                                    <div className={`p-1.5 rounded-xl ${isActive ? `bg-gradient-to-r ${item.gradient} text-white` : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'}`}>
                                        <item.icon size={16} strokeWidth={2} />
                                    </div>
                                    <span className="font-semibold text-sm">{item.label}</span>
                                    {item.badge && item.badge > 0 ? (
                                        <span className="ml-auto bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full min-w-[18px] text-center">
                                            {item.badge > 9 ? '9+' : item.badge}
                                        </span>
                                    ) : null}
                                </button>
                            );
                        })}
                    </div>
                )}

                {/* ─── Main Nav Bar (Instagram-style Edge-to-Edge Docked) ─── */}
                <div className="flex justify-around items-center w-full h-14 sm:h-16 px-2 sm:px-4">
                    {primaryItems.map((item) => {
                        const isActive = activeTab === item.id;
                        return (
                            <button
                                key={item.id}
                                aria-current={isActive ? 'page' : undefined}
                                aria-label={item.label}
                                onClick={() => {
                                    setShowMore(false);
                                    setActiveTab(item.id);
                                }}
                                className="relative flex-1 h-full flex flex-col items-center justify-center gap-0.5 group min-w-0 active:scale-95 transition-transform"
                            >
                                {isActive && (
                                    <span className={`absolute top-0 w-7 h-0.5 rounded-b-full bg-gradient-to-r ${item.gradient}`} />
                                )}

                                <div className={`
                                    relative p-1 rounded-lg transition-colors duration-150
                                    ${isActive
                                        ? `bg-gradient-to-r ${item.gradient} text-white shadow-sm`
                                        : 'text-gray-500 dark:text-gray-400 group-active:bg-gray-100 dark:group-active:bg-gray-800'
                                    }
                                `}>
                                    <item.icon
                                        size={20}
                                        strokeWidth={isActive ? 2.4 : 1.9}
                                        fill={isActive ? 'currentColor' : 'none'}
                                    />
                                    {item.badge && item.badge > 0 ? (
                                        <span className="absolute -top-1.5 -right-2 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white ring-2 ring-white dark:ring-gray-950">
                                            {item.badge > 9 ? '9+' : item.badge}
                                        </span>
                                    ) : null}
                                </div>

                                <span className={`text-[10px] leading-none truncate max-w-[54px] sm:max-w-none transition-colors ${isActive ? 'font-bold text-gray-900 dark:text-white' : 'font-medium text-gray-500 dark:text-gray-400'}`}>
                                    {item.label}
                                    {'fullLabel' in item && item.fullLabel && (
                                        <span className="hidden sm:inline"> {item.fullLabel}</span>
                                    )}
                                </span>
                            </button>
                        );
                    })}

                    {/* ─── More Button ─── */}
                    <button
                        ref={moreButtonRef}
                        aria-label="More navigation options"
                        aria-expanded={showMore}
                        aria-haspopup="menu"
                        onClick={() => setShowMore(prev => !prev)}
                        className="relative flex-1 h-full flex flex-col items-center justify-center gap-0.5 group min-w-0 active:scale-95 transition-transform"
                    >
                        {(showMore || isMoreActive) && (
                            <span className="absolute top-0 w-7 h-0.5 rounded-b-full bg-gray-800 dark:bg-gray-200" />
                        )}
                        <div className={`
                            relative p-1 rounded-lg transition-colors duration-150
                            ${showMore || isMoreActive
                                ? 'bg-gray-800 dark:bg-gray-700 text-white shadow-sm'
                                : 'text-gray-500 dark:text-gray-400 group-active:bg-gray-100 dark:group-active:bg-gray-800'
                            }
                        `}>
                            <MoreHorizontal size={20} strokeWidth={2} />
                            {moreBadge > 0 && !showMore ? (
                                <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-red-500 text-[8px] font-bold text-white ring-2 ring-white dark:ring-gray-950">
                                    {moreBadge > 9 ? '9+' : moreBadge}
                                </span>
                            ) : null}
                        </div>
                        <span className={`text-[10px] leading-none ${showMore || isMoreActive ? 'font-bold text-gray-900 dark:text-white' : 'font-medium text-gray-500 dark:text-gray-400'}`}>
                            More
                        </span>
                    </button>
                </div>
            </div>
        </nav>
    );
};

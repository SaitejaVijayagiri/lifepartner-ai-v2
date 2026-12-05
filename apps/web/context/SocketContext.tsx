'use client';
import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { io, Socket } from 'socket.io-client';

const SocketContext = createContext<{
    socket: Socket | null;
    isConnected: boolean;
    onlineUsers: string[];
    isUserOnline: (id?: string | null) => boolean;
    incomingCall: {
        isReceivingCall: boolean;
        from: string;
        name: string;
        signal: any;
        type: 'video' | 'audio' | 'speed_date';
        location?: string;
        photoUrl?: string | null;
        avatarUrl?: string | null;
        photo?: string | null;
    } | null;
    clearIncomingCall: () => void;
    publicStats: { onlineCount: number };
} | null>(null);

export const useSocket = () => {
    const context = useContext(SocketContext);
    if (!context) {
        return {
            socket: null,
            isConnected: false,
            onlineUsers: [],
            isUserOnline: () => false,
            incomingCall: null,
            clearIncomingCall: () => { },
            publicStats: { onlineCount: 0 }
        };
    }
    return context;
};

export const SocketProvider = ({ children, userId }: { children: React.ReactNode, userId?: string }) => {
    const [socket, setSocket] = useState<Socket | null>(null);
    const [isConnected, setIsConnected] = useState(false);
    const [onlineUsers, setOnlineUsers] = useState<string[]>([]);
    const [incomingCall, setIncomingCall] = useState<{
        isReceivingCall: boolean;
        from: string;
        name: string;
        signal: any;
        type: 'video' | 'audio' | 'speed_date';
        location?: string;
        photoUrl?: string | null;
        avatarUrl?: string | null;
        photo?: string | null;
        _speedDateMode?: 'audio' | 'video';
    } | null>(null);
    const [publicStats, setPublicStats] = useState({ onlineCount: 0 });

    const getStoredUserId = () => {
        if (typeof window === 'undefined') return null;
        try {
            const directId = localStorage.getItem('userId');
            if (directId) return directId;
            const storedUser = localStorage.getItem('user');
            if (storedUser) {
                const parsed = JSON.parse(storedUser);
                if (parsed?.id) return parsed.id;
            }
        } catch {
            // ignore
        }
        return null;
    };

    useEffect(() => {
        // Connect to Backend URL with intelligent local vs production fallback
        const isLocal = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
        const envUrl = process.env.NEXT_PUBLIC_SOCKET_URL || process.env.NEXT_PUBLIC_API_URL;
        const socketUrl = (envUrl && !envUrl.includes('onrender.com')) ? envUrl : (isLocal ? 'http://localhost:4000' : 'https://lifepartner-backend-295663053086.asia-south1.run.app');

        // Dynamically read latest token on every connect / reconnect so renewed tokens stay synced
        const newSocket = io(socketUrl, {
            path: '/socket.io',
            transports: ['websocket', 'polling'], // Try WebSocket first, gracefully fallback to polling
            auth: (cb) => {
                const latestToken = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
                cb({ token: latestToken });
            },
            withCredentials: true,
            reconnectionDelay: 1000,
        });

        // Connection Events
        newSocket.on('connect', () => {
            setIsConnected(true);
            const freshToken = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
            if (freshToken) {
                newSocket.emit('authenticate', { token: freshToken });
            }
            const currentUid = userId || getStoredUserId();
            if (currentUid) {
                newSocket.emit('join-room', currentUid);
                newSocket.emit('checkPendingCall');
            }
        });

        // Reconnect Events (e.g. after network glitch or sleep)
        newSocket.io.on('reconnect', () => {
            setIsConnected(true);
            const freshToken = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
            if (freshToken) {
                newSocket.emit('authenticate', { token: freshToken });
            }
            const currentUid = userId || getStoredUserId();
            if (currentUid) {
                newSocket.emit('join-room', currentUid);
                newSocket.emit('checkPendingCall');
            }
        });

        newSocket.on('disconnect', () => {
            setIsConnected(false);
        });

        newSocket.on('connect_error', (err) => {
            console.error("Socket Error:", err.message);
            setIsConnected(false);
        });

        // Online Status Events (bounded to keep client memory & render latency flat at high concurrency)
        newSocket.on('onlineUsers', (users: string[]) => {
            setOnlineUsers(Array.isArray(users) ? users.slice(-500) : []);
        });

        newSocket.on('userOnline', (userId: string) => {
            setOnlineUsers(prev => {
                if (prev.includes(userId)) return prev;
                const next = [...prev, userId];
                return next.length > 500 ? next.slice(-500) : next;
            });
        });

        newSocket.on('userOffline', (userId: string) => {
            setOnlineUsers(prev => prev.filter(id => id !== userId));
        });

        // Public Stats
        newSocket.on('public_stats', (data: { onlineCount: number }) => {
            setPublicStats(data);
        });

        // CALL EVENTS
        newSocket.on("callUser", ({ from, name: callerName, signal, type, location, photoUrl, avatarUrl, _speedDateMode }: any) => {
            console.log("Incoming Call from", callerName, location);
            setIncomingCall({
                isReceivingCall: true,
                from,
                name: callerName,
                signal,
                type,
                location,
                photoUrl: photoUrl || avatarUrl || null,
                _speedDateMode
            });
        });

        // Global message receipt event - always mark as delivered when a message hits any open client
        newSocket.on("receiveMessage", (msg: any) => {
            if (msg && msg.id && msg.senderId) {
                newSocket.emit("messageDelivered", {
                    messageId: msg.id,
                    senderId: msg.senderId
                });
            }
        });

        // Visibility change presence sync (quietly check pending calls & reconnect only if dropped)
        const handleVisibilityChange = () => {
            if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
                const freshToken = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
                if (newSocket.connected) {
                    newSocket.emit('checkPendingCall');
                } else if (freshToken) {
                    newSocket.connect();
                }
            }
        };

        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', handleVisibilityChange);
        }

        setSocket(newSocket);

        // Join Personal Room if UserID exists (Legacy fallback)
        const initialUid = userId || getStoredUserId();
        if (initialUid) {
            newSocket.emit('join-room', initialUid);
            newSocket.emit('checkPendingCall');
        }

        return () => {
            if (typeof document !== 'undefined') {
                document.removeEventListener('visibilitychange', handleVisibilityChange);
            }
            newSocket.disconnect();
        };
    }, []);

    // Sync user auth changes into active socket session without disconnecting socket
    useEffect(() => {
        if (!socket) return;
        const currentUid = userId || getStoredUserId();
        if (currentUid) {
            const freshToken = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
            if (freshToken) {
                socket.emit('authenticate', { token: freshToken });
            }
            socket.emit('join-room', currentUid);
            socket.emit('checkPendingCall');
        }
    }, [socket, userId]);

    const clearIncomingCall = React.useCallback(() => setIncomingCall(null), []);
    const onlineUserSet = useMemo(() => new Set(onlineUsers), [onlineUsers]);
    const isUserOnline = useMemo(() => (id?: string | null) => Boolean(id && onlineUserSet.has(id)), [onlineUserSet]);
    const socketContextValue = useMemo(() => ({
        socket,
        isConnected,
        onlineUsers,
        isUserOnline,
        incomingCall,
        clearIncomingCall,
        publicStats
    }), [socket, isConnected, onlineUsers, isUserOnline, incomingCall, clearIncomingCall, publicStats]);

    return (
        <SocketContext.Provider value={socketContextValue}>
            {children}
        </SocketContext.Provider>
    );
};

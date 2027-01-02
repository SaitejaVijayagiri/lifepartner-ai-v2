'use client';

import { Mic, MicOff, Video, VideoOff, PhoneOff, Phone, Gift, Maximize2, Minimize2, RefreshCw, Volume2, VolumeX } from 'lucide-react';
import GiftModal from './GiftModal';
import { useRef, useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createPortal } from 'react-dom';
import ChatWindow from './ChatWindow';
import { useSocket } from '@/context/SocketContext';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';

// Dynamic Import for SimplePeer with pre-polyfills to avoid Next.js SSR issues
let SimplePeer: any;
if (typeof window !== 'undefined') {
    // Polyfills FIRST
    if (!(window as any).global) (window as any).global = window;
    if (!(window as any).process) (window as any).process = { env: { DEBUG: undefined }, version: '' };
    if (!(window as any).Buffer) (window as any).Buffer = require('buffer').Buffer;

    SimplePeer = require('simple-peer');
}

/**
 * Premium Web Audio API Ringtone Synthesizer
 * Generates an elegant, high-fidelity digital chime chord progression (Rhodes / bell style)
 * that repeats every 2.8 seconds and is fully compliant with browser autoplay policies.
 */
class RingtonePlayer {
    private audioCtx: AudioContext | null = null;
    private intervalId: any = null;
    private activeOscillators: { osc: OscillatorNode, gain: GainNode }[] = [];

    start() {
        if (this.audioCtx) return;
        
        try {
            const AudioCtxClass = (window.AudioContext || (window as any).webkitAudioContext);
            this.audioCtx = new AudioCtxClass();
        } catch (e) {
            console.error("Failed to create AudioContext", e);
            return;
        }

        const playChimeSequence = () => {
            if (!this.audioCtx || this.audioCtx.state === 'suspended') return;

            const now = this.audioCtx.currentTime;
            
            // Warm A-major 9th backing pad note (soft humming chord)
            this.playTone(220, 0.05, 2.5, 0.06, 'triangle', now); // A3
            this.playTone(329.63, 0.05, 2.5, 0.04, 'triangle', now); // E4

            // Elegant, clean high celesta chime notes in a beautiful arpeggio
            // E5 (659.25Hz)
            this.playTone(659.25, 0.08, 1.8, 0.12, 'sine', now);
            // A5 (880Hz)
            this.playTone(880, 0.08, 1.8, 0.12, 'sine', now + 0.15);
            // C#6 (1109.73Hz)
            this.playTone(1109.73, 0.08, 2.0, 0.15, 'sine', now + 0.30);
            // E6 (1318.51Hz)
            this.playTone(1318.51, 0.08, 2.2, 0.10, 'sine', now + 0.45);
        };

        // Resume AudioContext on user gesture if suspended
        if (this.audioCtx.state === 'suspended') {
            const resumeHandler = () => {
                this.audioCtx?.resume().then(() => {
                    playChimeSequence();
                    window.removeEventListener('click', resumeHandler);
                    window.removeEventListener('touchstart', resumeHandler);
                });
            };
            window.addEventListener('click', resumeHandler);
            window.addEventListener('touchstart', resumeHandler);
        }

        // Play first sequence immediately
        playChimeSequence();

        // Loop sequence every 2.8 seconds
        this.intervalId = setInterval(playChimeSequence, 2800);
    }

    private playTone(freq: number, attack: number, decay: number, volume: number, type: OscillatorType = 'sine', startTime?: number) {
        if (!this.audioCtx) return;
        
        const now = startTime !== undefined ? startTime : this.audioCtx.currentTime;
        const osc = this.audioCtx.createOscillator();
        const gainNode = this.audioCtx.createGain();
        const filter = this.audioCtx.createBiquadFilter();

        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);

        // Low-pass filter to give a warm, rich tone (removing sharp metallic highs)
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1400, now);

        // Envelope: soft rise followed by elegant decay
        gainNode.gain.setValueAtTime(0, now);
        gainNode.gain.linearRampToValueAtTime(volume, now + attack);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, now + attack + decay);

        osc.connect(filter);
        filter.connect(gainNode);
        gainNode.connect(this.audioCtx.destination);

        osc.start(now);
        osc.stop(now + attack + decay + 0.1);

        const trackItem = { osc, gain: gainNode };
        this.activeOscillators.push(trackItem);

        setTimeout(() => {
            this.activeOscillators = this.activeOscillators.filter(item => item !== trackItem);
        }, (attack + decay + 0.5) * 1000);
    }

    stop() {
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }

        // Fast fade-out of active notes to prevent clicks/pops on stop
        const now = this.audioCtx?.currentTime || 0;
        this.activeOscillators.forEach(({ osc, gain }) => {
            try {
                gain.gain.cancelScheduledValues(now);
                gain.gain.linearRampToValueAtTime(0, now + 0.25);
                setTimeout(() => osc.disconnect(), 300);
            } catch (e) {
                // Ignore silent errors on Audio Context shutdown
            }
        });
        this.activeOscillators = [];

        if (this.audioCtx) {
            this.audioCtx.close().catch(console.error);
            this.audioCtx = null;
        }
    }
}

interface VideoCallModalProps {
    connectionId?: string; // Optional if global call
    partner?: {
        id: string;
        name: string;
        photoUrl: string;
        role?: string;
        location?: string;
    };
    onEndCall: () => void;
    incomingCall?: {
        signal: any;
        from: string;
        name: string;
        type?: 'audio' | 'video' | 'speed_date';
        photoUrl?: string | null;
        avatarUrl?: string | null;
        photo?: string | null;
        location?: string | null;
    };
    mode?: 'audio' | 'video' | 'speed_date';
    isInitiator?: boolean;
}

export default function VideoCallModal({ connectionId, partner: initialPartner, onEndCall, incomingCall, mode = 'video', isInitiator = false }: VideoCallModalProps) {
    const { socket, onlineUsers } = useSocket();
    const router = useRouter();
    const toast = useToast();
    const [stream, setStream] = useState<MediaStream | null>(null);
    const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
    const [callAccepted, setCallAccepted] = useState(false);
    const [callEnded, setCallEnded] = useState(false);
    const [callAnswered, setCallAnswered] = useState(false); // Valid answer action
    const [status, setStatus] = useState("Initializing...");
    const [isMuted, setIsMuted] = useState(false);
    const [isVideoOff, setIsVideoOff] = useState(false);
    const [callDuration, setCallDuration] = useState(0);
    const [isMaximized, setIsMaximized] = useState(true);
    const [buzzed, setBuzzed] = useState(false);
    const [isBuzzing, setIsBuzzing] = useState(false);

    // UI Enhancements
    const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
    const [isSwitchingCamera, setIsSwitchingCamera] = useState(false);
    const [localPos, setLocalPos] = useState({ x: 16, y: 96 });
    const [isDragging, setIsDragging] = useState(false);
    const dragRef = useRef({ startX: 0, startY: 0, initialX: 0, initialY: 0 });
    const [isLocalMinimized, setIsLocalMinimized] = useState(false);
    const [isSpeakerOn, setIsSpeakerOn] = useState(true); // audio call speaker toggle
    const ringtonePlayerRef = useRef<RingtonePlayer | null>(null);
    const audioRef = useRef<HTMLAudioElement | null>(null); // dedicated audio element for audio-only calls
    const [isPartnerTyping, setIsPartnerTyping] = useState(false);
    const [mediaError, setMediaError] = useState<string | null>(null);
    const initMediaRef = useRef<(() => void) | null>(null);

    // Determine Call Type and Partner
    const isSpeedDate = mode === 'speed_date';
    const isHostRoom = !!(initialPartner as any)?._isHostRoom;
    const isSpeedDateInitiator = isSpeedDate && !isHostRoom && !!(initialPartner as any)?._speedDateInitiator;
    const isSpeedDateAudio = isSpeedDate && ((initialPartner as any)?._speedDateMode === 'audio' || (incomingCall as any)?._speedDateMode === 'audio');
    const isVideo = ((mode === 'video' || incomingCall?.type === 'video') && !isSpeedDate) || isHostRoom || (isSpeedDate && !isSpeedDateAudio);
    const partner = {
        id: initialPartner?.id || incomingCall?.from || 'unknown',
        name: initialPartner?.name || incomingCall?.name || 'Unknown User',
        photoUrl: initialPartner?.photoUrl && !initialPartner.photoUrl.includes('ui-avatars.com')
            ? initialPartner.photoUrl
            : (incomingCall?.photoUrl || incomingCall?.avatarUrl || initialPartner?.photoUrl || ('https://ui-avatars.com/api/?name=' + encodeURIComponent(initialPartner?.name || incomingCall?.name || 'U'))),
        location: initialPartner?.location || incomingCall?.location
    };

    const isOutboundNormalCall = !incomingCall && !isSpeedDate && !isHostRoom;
    const partnerActualId = partner?.id || (partner as any)?.userId || (partner as any)?.user_id;
    const isPartnerOnline = partnerActualId && partnerActualId !== 'unknown'
        ? Boolean((partner as any)?.isOnline || (Array.isArray(onlineUsers) && onlineUsers.includes(partnerActualId)))
        : true;

    const handleBuzzCall = async () => {
        if (!partner.id || partner.id === 'unknown' || buzzed || isBuzzing) return;
        setIsBuzzing(true);
        try {
            if (socket) {
                socket.emit('buzz_call', { to: partner.id, type: isVideo ? 'video' : 'audio' });
            }
            await api.calls.buzz(partner.id, isVideo ? 'video' : 'audio');
            setBuzzed(true);
            toast.success(`Sent call alert to ${partner.name}!`);
        } catch (e) {
            toast.error("Could not send alert.");
        } finally {
            setIsBuzzing(false);
        }
    };

    const handleLeaveVoiceNote = () => {
        leaveCall();
        if (partner?.id && typeof window !== 'undefined') {
            if (window.location.pathname.startsWith('/dashboard')) {
                window.dispatchEvent(new CustomEvent('openChat', {
                    detail: {
                        partnerId: partner.id,
                        partnerName: partner.name,
                        partnerPhoto: partner.photoUrl || ''
                    }
                }));
            } else {
                router.push(`/chat/${partner.id}`);
            }
        }
        toast.info(`Opening conversation with ${partner.name} to send a voice note.`);
    };

    useEffect(() => {
        if (!socket) return;

        let typingTimer: NodeJS.Timeout;
        const handlePartnerTyping = (data: any) => {
            if (data.from === partner.id) {
                setIsPartnerTyping(true);
                if (typingTimer) clearTimeout(typingTimer);
                typingTimer = setTimeout(() => setIsPartnerTyping(false), 3000);
            }
        };

        socket.on("typing", handlePartnerTyping);
        return () => {
            socket.off("typing", handlePartnerTyping);
            if (typingTimer) clearTimeout(typingTimer);
        };
    }, [socket, partner.id]);

    const iceRestartTimerRef = useRef<NodeJS.Timeout | null>(null);
    const iceRestartAttemptedRef = useRef(false);

    const setupIceConnectionMonitoring = (peerInstance: any) => {
        if (peerInstance && peerInstance._pc) {
            const pc = peerInstance._pc as RTCPeerConnection;
            pc.oniceconnectionstatechange = () => {
                const state = pc.iceConnectionState;
                console.log(`[WebRTC] ICE connection state change: ${state}`);
                if (state === 'disconnected') {
                    setStatus("Reconnecting...");
                    // Attempt one automatic ICE restart on brief network handoffs (e.g. Jio 4G <-> Wi-Fi)
                    if (!iceRestartAttemptedRef.current && typeof pc.restartIce === 'function') {
                        if (iceRestartTimerRef.current) clearTimeout(iceRestartTimerRef.current);
                        iceRestartTimerRef.current = setTimeout(() => {
                            if (pc.iceConnectionState === 'disconnected' && !isLeavingRef.current) {
                                iceRestartAttemptedRef.current = true;
                                try {
                                    console.log('[WebRTC] Triggering automatic pc.restartIce()');
                                    pc.restartIce();
                                } catch (_) {}
                            }
                        }, 2500);
                    }
                } else if (state === 'failed') {
                    if (iceRestartTimerRef.current) {
                        clearTimeout(iceRestartTimerRef.current);
                        iceRestartTimerRef.current = null;
                    }
                    setStatus("Failed");
                    toast.error("Call disconnected. Checking connection...");
                    leaveCall(true);
                } else if (state === 'connected' || state === 'completed') {
                    iceRestartAttemptedRef.current = false;
                    if (iceRestartTimerRef.current) {
                        clearTimeout(iceRestartTimerRef.current);
                        iceRestartTimerRef.current = null;
                    }
                    setStatus(isVideo ? "Connected" : (isSpeedDate ? "Speed Date Connected" : "Audio Connected"));
                }
            };
        }
    };

    useEffect(() => {
        console.log("VideoCallModal Mounted. Incoming:", !!incomingCall, "Mode:", mode, "HostRoom:", isHostRoom);
        if (isHostRoom) {
            setStatus("🔴 You are LIVE! Waiting for singles to join...");
        }
    }, []);

    const myVideo = useRef<HTMLVideoElement>(null);
    const userVideo = useRef<HTMLVideoElement>(null);
    const connectionRef = useRef<any>(null); // Type any for SimplePeer instance
    const isAnsweringRef = useRef(false);
    const isLeavingRef = useRef(false);
    const streamRef = useRef<MediaStream | null>(null); // Always-current ref (avoids stale closures)

    // STUN/TURN ICE configuration — starts immediately with Google STUN and upgrades
    // dynamically from GET /calls/ice-servers when a free/self-hosted TURN relay is configured.
    const defaultIceConfig = {
        iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'stun:stun2.l.google.com:19302' },
        ],
        iceCandidatePoolSize: 2,
    };
    const iceConfigRef = useRef<any>(defaultIceConfig);

    useEffect(() => {
        let cancelled = false;
        api.calls.getIceServers()
            .then((data: any) => {
                if (!cancelled && Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
                    iceConfigRef.current = {
                        iceServers: data.iceServers,
                        iceCandidatePoolSize: 4,
                    };
                }
            })
            .catch(() => { /* keep Google STUN default */ });
        return () => {
            cancelled = true;
            if (iceRestartTimerRef.current) {
                clearTimeout(iceRestartTimerRef.current);
                iceRestartTimerRef.current = null;
            }
        };
    }, []);

    // Call duration timer
    useEffect(() => {
        let interval: NodeJS.Timeout;
        if (callAccepted && !callEnded) {
            interval = setInterval(() => {
                setCallDuration(prev => {
                    const next = prev + 1;
                    if (isSpeedDate && !isHostRoom && next >= 180) {
                        leaveCall(true); // Hard cut-off at 3 minutes for speed dating
                    }
                    return next;
                });
            }, 1000);
        }
        return () => clearInterval(interval);
    }, [callAccepted, callEnded, isSpeedDate, isHostRoom]);

    const formatDuration = (seconds: number) => {
        const mins = Math.floor(seconds / 60);
        const secs = seconds % 60;
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    };

    // Initialize premium ringtone player context
    useEffect(() => {
        ringtonePlayerRef.current = new RingtonePlayer();
        return () => {
            ringtonePlayerRef.current?.stop();
        };
    }, []);

    // Control ringtone playback based on call states
    useEffect(() => {
        const player = ringtonePlayerRef.current;
        if (!player) return;

        const shouldRing = !isSpeedDate && !isHostRoom && !callEnded && !callAccepted && (
            (incomingCall && !callAnswered) || 
            status.includes("Calling") ||
            status.includes("Dialing")
        );

        if (shouldRing) {
            player.start();
        } else {
            player.stop();
        }
    }, [incomingCall, callAnswered, callAccepted, callEnded, status, isSpeedDate, isHostRoom]);

    // 45-second Ringing Timeout: Auto-hangup if call is unanswered
    useEffect(() => {
        if (isSpeedDate || isHostRoom || callAccepted || callEnded) return;

        const isRinging = (incomingCall && !callAnswered) || status.includes("Calling") || status.includes("Dialing");
        if (!isRinging) return;

        const timeoutTimer = setTimeout(() => {
            if (!callAccepted && !callEnded) {
                console.log("[VideoCallModal] Call timed out after 45s without answer.");
                toast.info(incomingCall ? "Call missed." : `No answer from ${partner?.name || 'user'}.`);
                leaveCall(true);
            }
        }, 45000);

        return () => clearTimeout(timeoutTimer);
    }, [incomingCall, callAnswered, callAccepted, callEnded, status, isSpeedDate, isHostRoom, partner?.name]);

    // Initialize Local Stream
    useEffect(() => {
        let active = true;
        let acquiredStream: MediaStream | null = null;
        const audioConstraints = {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
        };

        const initMedia = () => {
            setMediaError(null);
            navigator.mediaDevices.getUserMedia({ 
                video: isVideo ? { facingMode: 'user' } : false, 
                audio: audioConstraints 
            })
                .then((currentStream) => {
                    if (!active) {
                        currentStream.getTracks().forEach(t => t.stop());
                        return;
                    }
                    acquiredStream = currentStream;
                    setMediaError(null);
                    setStream(currentStream);
                    streamRef.current = currentStream; // Keep ref in sync
                    if (myVideo.current && isVideo) {
                        myVideo.current.srcObject = currentStream;
                    }

                    const shouldCall = isHostRoom ? false : (isSpeedDate ? isSpeedDateInitiator : !incomingCall);
                    if (shouldCall) {
                        callUser(currentStream);
                    }
                })
                .catch(err => {
                    if (!active) return;
                    console.error("Failed to get media", err);
                    const msg = err?.message || 'Permission denied';
                    setMediaError(msg);
                    setStatus("Microphone/Camera Error: " + msg);
                    toast.error("Camera/Mic access required");
                });
        };

        initMediaRef.current = initMedia;
        initMedia();

        return () => {
            active = false;
            if (acquiredStream) {
                acquiredStream.getTracks().forEach(t => t.stop());
            }
        };
    }, [isVideo]);

    useEffect(() => {
        if (!socket) return;

        const handleCallAccepted = (signal: any) => {
            setCallAccepted(true);
            setStatus(isVideo ? "Connected" : (isSpeedDate ? "Speed Date Connected" : "Audio Connected"));
            try {
                connectionRef.current?.signal(signal);
            } catch (err) {
                console.error("Failed to signal peer in callAccepted:", err);
            }
        };

        const handleCallEnded = () => {
            console.log("Peer ended call");
            if (isHostRoom) {
                // Host room stays active for next participant! Teardown remote peer & return to live status.
                try {
                    if (connectionRef.current) {
                        connectionRef.current.destroy();
                        connectionRef.current = null;
                    }
                } catch (e) {}
                setRemoteStream(null);
                setCallAccepted(false);
                setCallAnswered(false);
                setStatus("🔴 You are LIVE! Waiting for next single...");
                toast.info("Participant left. Your room is still LIVE for next singles!");
            } else {
                leaveCall(false); // Don't emit endCall back
            }
        };

        const handleCallError = (data: any) => {
            toast.error(data?.error || data?.message || 'Unable to start call.');
            leaveCall();
        };

        // Receiver answered — stop the dial/ringing looping sound instantly
        const handleCallAnsweredByPeer = () => {
            if ((window as any)._ringInterval) {
                clearInterval((window as any)._ringInterval);
                (window as any)._ringInterval = null;
            }
            setStatus("Connecting...");
        };

        socket.on("callAccepted", handleCallAccepted);
        socket.on("callEnded", handleCallEnded);
        socket.on("call_error", handleCallError);
        socket.on("callError", handleCallError);
        socket.on("callAnsweredByPeer", handleCallAnsweredByPeer);

        return () => {
            socket?.off("call_error", handleCallError);
            socket?.off("callError", handleCallError);
            socket?.off("callAccepted", handleCallAccepted);
            socket?.off("callEnded", handleCallEnded);
            socket?.off("callAnsweredByPeer", handleCallAnsweredByPeer);
        };
    }, [socket, isVideo, isSpeedDate, isHostRoom]);

    // Attach Remote Stream — userVideo for video, audioRef (DOM element) for all calls to guarantee playback
    useEffect(() => {
        if (!remoteStream) return;
        if (isVideo && userVideo.current) {
            userVideo.current.srcObject = remoteStream;
            userVideo.current.muted = false;
            userVideo.current.volume = isSpeakerOn ? 1.0 : 0;
            userVideo.current.play().catch(e => console.warn('Remote video autoplay blocked:', e));
        }
        if (audioRef.current) {
            audioRef.current.srcObject = remoteStream;
            audioRef.current.muted = !isSpeakerOn;
            audioRef.current.volume = isSpeakerOn ? 1.0 : 0;
            audioRef.current.play().catch(e => console.warn('Remote audio autoplay blocked:', e));
        }
    }, [remoteStream, isVideo, callAccepted, isSpeakerOn]);

    // Cleanup audio element on unmount
    useEffect(() => {
        return () => {
            if (audioRef.current) {
                audioRef.current.pause();
                audioRef.current.srcObject = null;
            }
        };
    }, []);

    // Attach Local Stream when ref renders (solves React empty box race-condition)
    useEffect(() => {
        if (myVideo.current && stream) {
            myVideo.current.srcObject = stream;
            myVideo.current.play().catch(() => {});
        }
    }, [stream, isMaximized, callAccepted, callAnswered]);

    const { user } = useAuth(); // Access auth context

    const callUser = (currentStream: MediaStream) => {
        setStatus(`Calling ${partner.name}...`);
        // trickle:false — required for this architecture (callUser socket event carries the full SDP offer)
        // Multiple STUN servers ensure fast candidate gathering (<2s)
        const peer = new SimplePeer({
            initiator: true,
            trickle: false,
            stream: currentStream,
            config: iceConfigRef.current,
        });

        peer.on("signal", (data: any) => {
            if (socket) {
                const myId = user?.id || (typeof window !== 'undefined' ? (localStorage.getItem('userId') || (() => { try { return JSON.parse(localStorage.getItem('user') || '{}')?.id; } catch { return null; } })()) : null);
                const myName = user?.name || (typeof window !== 'undefined' ? (localStorage.getItem('userName') || (() => { try { return JSON.parse(localStorage.getItem('user') || '{}')?.name; } catch { return null; } })()) : null) || "Partner";

                const callPayload = {
                    userToCall: partner.id,
                    signalData: data,
                    from: myId,
                    name: myName,
                    type: mode,
                    _speedDateMode: (initialPartner as any)?._speedDateMode || (isSpeedDateAudio ? 'audio' : 'video')
                };

                // Emit full SDP offer once
                socket.emit("callUser", callPayload);
            }
        });

        peer.on("stream", (currentRemoteStream: MediaStream) => {
            setRemoteStream(currentRemoteStream);
        });

        peer.on("connect", () => {
            setStatus(isVideo ? "Connected" : (isSpeedDate ? "Speed Date Connected" : "Audio Connected"));
        });

        peer.on("error", (err: any) => {
            console.error("Peer Error (initiator):", err.message || err);
            if (err.message?.includes('Ice connection failed') || err.code === 'ERR_ICE_CONNECTION_FAILURE') {
                toast.error("Connection failed. Check your internet and try again.");
                leaveCall(true);
            }
        });

        setupIceConnectionMonitoring(peer);
        connectionRef.current = peer;
    };

    const answerCall = () => {
        if (isAnsweringRef.current || isLeavingRef.current) return;
        isAnsweringRef.current = true;
        setCallAnswered(true);
        setStatus("Connecting...");

        // User gesture: unlock and prime DOM audio element immediately
        if (audioRef.current) {
            audioRef.current.play().catch(() => {});
        }

        if (socket) {
            socket.emit("answerCall_stop_ringing", { to: incomingCall?.from });
        }

        // Use streamRef to avoid stale closure — ref is always current even if state isn't
        const localStream = streamRef.current;
        if (!localStream) {
            console.warn("[answerCall] Stream not ready yet, requesting getUserMedia inside user gesture...");
            if (navigator?.mediaDevices?.getUserMedia) {
                navigator.mediaDevices.getUserMedia({
                    video: isVideo ? { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" } : false,
                    audio: { echoCancellation: true, noiseSuppression: true }
                }).then(newStream => {
                    streamRef.current = newStream;
                    setStream(newStream);
                    if (myVideo.current) {
                        myVideo.current.srcObject = newStream;
                    }
                    doAnswerCall(newStream);
                }).catch(err => {
                    console.warn("[answerCall] Video+audio prompt failed, trying audio only fallback:", err);
                    navigator.mediaDevices.getUserMedia({ audio: true }).then(audioStream => {
                        streamRef.current = audioStream;
                        setStream(audioStream);
                        doAnswerCall(audioStream);
                    }).catch(audioErr => {
                        console.error("[answerCall] Audio fallback also failed:", audioErr);
                        toast.error("Microphone access is required to answer the call.");
                        setStatus("Permission denied");
                    });
                });
            } else {
                toast.error("WebRTC is not supported on this browser.");
            }
            return;
        }
        doAnswerCall(localStream);
    };

    const doAnswerCall = (localStream: MediaStream) => {
        // trickle:false — required for this architecture (answerCall socket carries full SDP answer)
        const peer = new SimplePeer({
            initiator: false,
            trickle: false,
            stream: localStream,
            config: iceConfigRef.current,
        });

        peer.on("signal", (data: any) => {
            if (socket && (incomingCall || isSpeedDate)) {
                socket.emit("answerCall", { signal: data, to: incomingCall ? incomingCall.from : partner.id });
            }
        });

        peer.on("stream", (currentRemoteStream: MediaStream) => {
            setRemoteStream(currentRemoteStream);
        });

        peer.on("connect", () => {
            setCallAccepted(true);
            setStatus(isVideo ? "Connected" : (isSpeedDate ? "Speed Date Connected" : "Audio Connected"));
        });

        peer.on("error", (err: any) => {
            console.error("Peer Error (answerer):", err.message || err);
            if (err.message?.includes('Ice connection failed') || err.code === 'ERR_ICE_CONNECTION_FAILURE') {
                toast.error("Connection failed. Check your internet and try again.");
                leaveCall(true);
            }
        });

        if (incomingCall) {
            try {
                peer.signal(incomingCall.signal);
            } catch (err) {
                console.error("Failed to signal peer inside doAnswerCall:", err);
            }
        }
        setupIceConnectionMonitoring(peer);
        connectionRef.current = peer;
    };

    const toggleMute = () => {
        if (stream) {
            stream.getAudioTracks().forEach(track => {
                track.enabled = !track.enabled;
            });
            setIsMuted(!isMuted);
        }
    };

    const toggleSpeaker = () => {
        // Toggle speaker on/off for audio calls via the audio element
        const nextVal = !isSpeakerOn;
        setIsSpeakerOn(nextVal);
        if (audioRef.current) {
            audioRef.current.volume = nextVal ? 1.0 : 0;
            audioRef.current.muted = !nextVal;
        }
        // Also handle video element for video calls
        if (userVideo.current) {
            userVideo.current.volume = nextVal ? 1.0 : 0;
            userVideo.current.muted = !nextVal;
        }
    };

    const toggleVideo = () => {
        if (stream && isVideo) {
            stream.getVideoTracks().forEach(track => {
                track.enabled = !track.enabled;
            });
            setIsVideoOff(!isVideoOff);
        }
    };

    const switchCamera = async () => {
        if (!stream || !isVideo || isSwitchingCamera) return;
        setIsSwitchingCamera(true);

        const currentTrack = stream.getVideoTracks()[0];
        const oldFacingMode = facingMode;
        const targetFacingMode = oldFacingMode === 'user' ? 'environment' : 'user';
        
        let newStream: MediaStream | null = null;

        try {
            // Get current deviceId before stopping if available
            let currentDeviceId = '';
            try {
                currentDeviceId = currentTrack?.getSettings()?.deviceId || '';
            } catch (_) {}

            // CRITICAL FOR MOBILE / ANDROID:
            // Stop the active video track first to release hardware sensor lock.
            // On mobile devices, hardware camera HAL cannot start the back camera
            // while the front camera track is actively holding the sensor.
            if (currentTrack) {
                currentTrack.stop();
            }

            // Strategy 1: Try with exact facingMode constraint
            try {
                newStream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: { exact: targetFacingMode } },
                    audio: false
                });
            } catch (exactErr) {
                console.warn("[switchCamera] Exact facingMode failed, trying ideal facingMode...", exactErr);
                // Strategy 2: Try with ideal facingMode
                try {
                    newStream = await navigator.mediaDevices.getUserMedia({
                        video: { facingMode: targetFacingMode },
                        audio: false
                    });
                } catch (idealErr) {
                    console.warn("[switchCamera] Ideal facingMode failed, trying device enumeration...", idealErr);
                    // Strategy 3: Enumerate video devices and select the other camera
                    const devices = await navigator.mediaDevices.enumerateDevices();
                    const videoInputs = devices.filter(d => d.kind === 'videoinput');
                    if (videoInputs.length > 1) {
                        const nextDevice = videoInputs.find(d => d.deviceId && d.deviceId !== currentDeviceId) || videoInputs[1];
                        newStream = await navigator.mediaDevices.getUserMedia({
                            video: { deviceId: { exact: nextDevice.deviceId } },
                            audio: false
                        });
                    } else {
                        throw new Error("No alternate camera found on this device.");
                    }
                }
            }

            if (!newStream || newStream.getVideoTracks().length === 0) {
                throw new Error("No video track received from new camera");
            }

            const newVideoTrack = newStream.getVideoTracks()[0];

            // 1. Update local video DOM element and ensure playback
            if (myVideo.current) {
                myVideo.current.srcObject = newStream;
                myVideo.current.play().catch(e => console.warn("[switchCamera] Local preview play:", e));
            }

            // 2. WebRTC Peer Update: Replace track at native RTCPeerConnection sender level
            if (connectionRef.current) {
                // Native RTCRtpSender.replaceTrack (100% reliable across all browsers & WebRTC implementations)
                try {
                    if (connectionRef.current._pc) {
                        const senders = connectionRef.current._pc.getSenders();
                        const videoSender = senders.find((s: any) => s.track && s.track.kind === 'video') ||
                                            senders.find((s: any) => s.track === currentTrack);
                        if (videoSender) {
                            await videoSender.replaceTrack(newVideoTrack);
                            console.log("[switchCamera] WebRTC video sender track replaced successfully ✓");
                        }
                    }
                } catch (senderErr) {
                    console.warn("[switchCamera] Native sender replaceTrack failed:", senderErr);
                }

                // Also update SimplePeer senderMap if available
                try {
                    if (typeof connectionRef.current.replaceTrack === 'function') {
                        connectionRef.current.replaceTrack(currentTrack, newVideoTrack, streamRef.current || stream);
                    }
                } catch (spErr) {
                    // Ignore internal SimplePeer map warnings as native sender is already updated
                    console.log("[switchCamera] SimplePeer replaceTrack note:", spErr);
                }
            }

            // 3. Assemble new stream with existing audio tracks + new video track
            const currentAudioTracks = (streamRef.current || stream).getAudioTracks();
            const combinedStream = new MediaStream([...currentAudioTracks, newVideoTrack]);
            
            // Sync ref & state
            streamRef.current = combinedStream;
            setStream(combinedStream);
            setFacingMode(targetFacingMode);
            toast.success(`Switched to ${targetFacingMode === 'environment' ? 'back' : 'front'} camera`);

        } catch (err: any) {
            console.error("[switchCamera] Failed to switch camera:", err);
            toast.error("Could not switch camera: " + (err?.message || "Device error"));

            // Recovery: Try restoring the previous camera so user is not stuck on a black screen
            try {
                const recoveredStream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: oldFacingMode },
                    audio: false
                });
                const recoveredTrack = recoveredStream.getVideoTracks()[0];
                if (myVideo.current) {
                    myVideo.current.srcObject = recoveredStream;
                    myVideo.current.play().catch(() => {});
                }
                if (connectionRef.current?._pc) {
                    const senders = connectionRef.current._pc.getSenders();
                    const videoSender = senders.find((s: any) => s.track && s.track.kind === 'video');
                    if (videoSender) await videoSender.replaceTrack(recoveredTrack);
                }
                const audioTracks = (streamRef.current || stream).getAudioTracks();
                const restoredStream = new MediaStream([...audioTracks, recoveredTrack]);
                streamRef.current = restoredStream;
                setStream(restoredStream);
            } catch (recoverErr) {
                console.error("[switchCamera] Failed to restore camera:", recoverErr);
            }
        } finally {
            setIsSwitchingCamera(false);
        }
    };

    // Auto-answer Speed Dates, Host Rooms, and Answer Call push notification actions
    useEffect(() => {
        const isAnswerFromNotification = typeof window !== 'undefined' && window.location.search.includes('action=answer_call');
        if (incomingCall && (isSpeedDate || isHostRoom || isAnswerFromNotification) && stream && !callAnswered) {
             console.log("[VideoCallModal] Auto-answering incoming call...");
             answerCall();
        }
    }, [incomingCall, isSpeedDate, isHostRoom, stream, callAnswered]);

    const leaveCall = (emitEvent = true) => {
        if (isLeavingRef.current) return;
        isLeavingRef.current = true;
        console.log("[VideoCallModal] leaveCall initiated, emitEvent:", emitEvent);
        setCallEnded(true);
        (window as any)._callEnded = true;

        if ((window as any)._ringInterval) {
            try {
                clearInterval((window as any)._ringInterval);
                (window as any)._ringInterval = null;
            } catch (e) {
                console.error("Failed to clear ring interval:", e);
            }
        }
        
        // Ensure Ringtone is aggressively stopped
        try {
            ringtonePlayerRef.current?.stop();
        } catch (e) {
            console.error("Failed to stop ringtone player:", e);
        }

        try {
            // Aggressively stop all tracks in state
            stream?.getTracks().forEach(track => {
                try { track.stop(); } catch (err) { console.error("Error stopping state track:", err); }
            });
            remoteStream?.getTracks().forEach(track => {
                try { track.stop(); } catch (err) { console.error("Error stopping remote state track:", err); }
            });

            // Aggressively stop all tracks bound to the actual video DOM elements
            if (myVideo.current && myVideo.current.srcObject) {
                const domStream = myVideo.current.srcObject as MediaStream;
                domStream.getTracks().forEach(track => {
                    try { track.stop(); } catch (err) { console.error("Error stopping local DOM track:", err); }
                });
                myVideo.current.srcObject = null;
            }
            if (userVideo.current && userVideo.current.srcObject) {
                const domStream = userVideo.current.srcObject as MediaStream;
                domStream.getTracks().forEach(track => {
                    try { track.stop(); } catch (err) { console.error("Error stopping remote DOM track:", err); }
                });
                userVideo.current.srcObject = null;
            }
        } catch (e) {
            console.error("Cleanup error in track stopping:", e);
        }

        // Safely destroy connection Ref
        try {
            if (connectionRef.current) {
                connectionRef.current.destroy();
            }
        } catch (e) {
            console.error("Error destroying connectionRef:", e);
        }
        connectionRef.current = null;

        // Safely emit socket signals and post call log
        try {
            if (isHostRoom && (initialPartner as any)?.eventId) {
                import('@/lib/api').then(({ fetchAPI }) => {
                    fetchAPI('/dates/events/end', {
                        method: 'POST',
                        body: JSON.stringify({ event_id: (initialPartner as any)?.eventId })
                    }).catch(console.error);
                });
            }

            if (emitEvent && socket && !isHostRoom) {
                const targetId = incomingCall ? incomingCall.from : partner.id;
                if (targetId && targetId !== 'unknown') {
                    console.log("[VideoCallModal] Emitting endCall to:", targetId);
                    socket.emit("endCall", { to: targetId });
                    
                    // Log the call to database history
                    const durationSecs = callDuration || 0;
                    const finalStatus = isSpeedDate
                        ? (callAccepted ? 'SPEED_DATE_COMPLETED' : 'SPEED_DATE_MISSED')
                        : (callAccepted ? 'COMPLETED' : 'MISSED');
                    
                    api.calls?.log({
                        receiverId: targetId,
                        type: isVideo ? 'VIDEO' : 'AUDIO',
                        status: finalStatus,
                        duration: durationSecs
                    }).catch(err => console.error("Failed to log call:", err));
                }
            }
        } catch (e) {
            console.error("Error in leaveCall socket / logging logic:", e);
        }

        // CRITICAL UNCONDITIONAL EXIT GATE:
        // We guarantee that this callback is triggered no matter what exceptions were thrown.
        // This resets React states and closes the modal cleanly.
        try {
            console.log("[VideoCallModal] Invoking onEndCall callback");
            onEndCall();
        } catch (e) {
            console.error("Critical error inside onEndCall callback:", e);
        }
    };

    const [showGiftModal, setShowGiftModal] = useState(false);
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
        // Hide the floating Guru FAB and bottom nav while call is active
        const guru = document.getElementById('love-guru-wrapper');
        if (guru) guru.style.display = 'none';
        return () => {
            setMounted(false);
            // Restore Guru FAB when call ends
            const guru = document.getElementById('love-guru-wrapper');
            if (guru) guru.style.display = '';
        };
    }, []);

    if (callEnded || !mounted) return null;

    return createPortal(
        <div
            role="dialog"
            aria-modal="true"
            aria-label={isSpeedDate ? 'Speed Date Call' : `Call with ${partner.name}`}
            className={`fixed z-[30000] bg-slate-950 flex overflow-hidden animate-in fade-in duration-300 shadow-2xl transition-all border border-white/5
            ${isMaximized ? 'inset-0' : 'bottom-20 lg:bottom-4 right-3 sm:right-4 w-[min(18rem,calc(100vw-1.5rem))] h-[min(420px,65dvh)] sm:w-80 sm:h-[500px] rounded-3xl border border-white/10 shadow-[0_15px_40px_rgba(0,0,0,0.5)]'}
        `}>
            {/* Custom Animation Keyframes and CSS Classes */}
            <style>{`
                @keyframes pulse-ring {
                    0% { transform: scale(0.95); opacity: 0.6; }
                    50% { transform: scale(1.15); opacity: 0.3; }
                    100% { transform: scale(1.4); opacity: 0; }
                }
                @keyframes pulse-glow {
                    0%, 100% { transform: scale(1); opacity: 0.4; filter: blur(16px); }
                    50% { transform: scale(1.15); opacity: 0.7; filter: blur(24px); }
                }
                @keyframes float {
                    0%, 100% { transform: translateY(0px); }
                    50% { transform: translateY(-6px); }
                }
                @keyframes audio-wave {
                    0%, 100% { transform: scaleY(0.35); }
                    50% { transform: scaleY(1); }
                }
                .animate-pulse-ring {
                    animation: pulse-ring 3s cubic-bezier(0.215, 0.610, 0.355, 1) infinite;
                }
                .animate-pulse-glow {
                    animation: pulse-glow 4s ease-in-out infinite;
                }
                .animate-float {
                    animation: float 4s ease-in-out infinite;
                }
                .animate-audio-wave {
                    animation: audio-wave 1s ease-in-out infinite;
                    transform-origin: bottom;
                }
            `}</style>

            {/* Left: Main Area */}
            <div className="flex-1 relative bg-slate-950 flex flex-col overflow-hidden">
                {/* Dedicated DOM audio element for reliable, unblocked WebRTC audio playback on all mobile & desktop browsers */}
                <audio ref={audioRef} autoPlay playsInline className="hidden" />
                
                {/* 1. IMMERSIVE BLURRED BACKDROP */}
                <div className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none z-0 select-none">
                    {partner.photoUrl && (
                        <img 
                            src={((partner as any).isBlurred || (partner as any).photo_privacy === 'blurred_until_accept' || !partner.photoUrl) ? '/avatar-fallback.svg' : partner.photoUrl} 
                            className="w-full h-full object-cover scale-125 blur-[70px] opacity-[0.32] transition-all duration-700" 
                            alt=""
                        />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-tr from-slate-950 via-slate-950/90 to-indigo-950/20" />
                </div>

                {/* 2. FLOATING PREMIUM HEADER */}
                <div className={`absolute top-0 left-0 right-0 z-30 p-6 ${isMaximized ? 'pt-[max(1.5rem,env(safe-area-inset-top,0px))]' : ''} bg-gradient-to-b from-black/80 via-black/30 to-transparent flex justify-between items-start`}>
                    <div className="flex items-center gap-3">
                        {!isMaximized && (
                            <img src={((partner as any).isBlurred || (partner as any).photo_privacy === 'blurred_until_accept' || !partner.photoUrl) ? '/avatar-fallback.svg' : partner.photoUrl} alt={isSpeedDate ? 'Mystery date' : (partner.name || 'Call partner')} className={`w-10 h-10 rounded-full border-2 border-white/20 shadow-md object-cover ${((partner as any).isBlurred || (partner as any).photo_privacy === 'blurred_until_accept') ? 'blur-md' : ''}`} />
                        )}
                        <div className="text-white">
                            {isMaximized && (
                                <>
                                    <div className="flex items-center gap-2">
                                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]" />
                                        <h3 className="font-extrabold text-lg tracking-tight text-white drop-shadow-md">
                                            {isSpeedDate ? "Mystery Date" : partner.name}
                                        </h3>
                                    </div>
                                    {partner.location && (
                                        <div className="flex items-center gap-1 text-[10px] text-indigo-300 mt-1 font-bold tracking-wider uppercase opacity-90">
                                            <span>📍</span> {typeof partner?.location === 'string' ? partner.location : (((partner?.location as any)?.city) || 'India')}
                                        </div>
                                    )}
                                </>
                            )}
                            <div className="flex items-center gap-2 mt-1.5 w-fit flex-wrap">
                                <div className="flex items-center gap-2 text-xs text-slate-300/80 font-mono tracking-wider font-semibold bg-black/30 backdrop-blur-sm px-2 py-0.5 rounded-md border border-white/5">
                                    <span className={callAccepted ? "text-emerald-400" : "text-amber-400"}>
                                        {callAccepted ? (isSpeedDate ? formatDuration(180 - callDuration) + " remaining" : formatDuration(callDuration)) : status}
                                    </span>
                                </div>
                                {callAccepted && !callEnded && (
                                    <div className="flex items-center gap-1 bg-emerald-500/10 backdrop-blur-md px-2 py-0.5 rounded-md border border-emerald-500/20">
                                        <span className="text-[10px]">🛡️</span>
                                        <span className="text-[9px] font-bold tracking-widest text-emerald-300 uppercase hidden sm:inline">E2E Encrypted</span>
                                        <span className="text-[9px] font-bold tracking-widest text-emerald-300 uppercase sm:hidden">E2E</span>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                    
                    {/* Toggle Maximize */}
                    <button 
                        onClick={() => setIsMaximized(!isMaximized)} 
                        className="text-white/80 hover:text-white bg-white/10 hover:bg-white/20 p-2.5 rounded-xl backdrop-blur-md border border-white/10 hover:scale-105 transition-all shadow-lg"
                    >
                        {isMaximized ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
                    </button>
                </div>

                {/* 3. CENTRAL INTERACTIVE AREA */}
                <div className="flex-1 relative overflow-hidden flex items-center justify-center group z-10">
                    
                    {/* E2EE Security Badge — now shown inline in the header, not blocking video */}
                    
                    {/* INCOMING CALL SCREEN */}
                    {incomingCall && !callAnswered && !isSpeedDate ? (
                        <div className="flex flex-col items-center justify-center space-y-8 z-30 p-8 bg-slate-900/50 backdrop-blur-xl rounded-3xl border border-white/10 max-w-sm w-full mx-4 shadow-[0_25px_60px_rgba(0,0,0,0.6)] animate-float">
                            <div className="relative flex items-center justify-center">
                                {/* Pulsing rings */}
                                <div className="absolute w-44 h-44 rounded-full border-2 border-indigo-500/20 animate-pulse-ring" />
                                <div className="absolute w-36 h-36 rounded-full border border-pink-500/30 animate-pulse-ring [animation-delay:1s]" />
                                <div className="absolute w-28 h-28 rounded-full bg-gradient-to-tr from-indigo-500/15 to-pink-500/15 blur-md animate-pulse-glow" />
                                
                                <img 
                                    src={((partner as any).isBlurred || (partner as any).photo_privacy === 'blurred_until_accept' || !partner.photoUrl) ? '/avatar-fallback.svg' : partner.photoUrl} 
                                    className={`relative w-28 h-28 rounded-full border-4 border-white/20 shadow-2xl object-cover z-10 ${((partner as any).isBlurred || (partner as any).photo_privacy === 'blurred_until_accept') ? 'blur-lg' : ''}`} 
                                    alt={partner.name} 
                                />
                            </div>
                            
                            <div className="text-center">
                                <span className="text-[10px] font-extrabold tracking-widest text-indigo-400 uppercase bg-indigo-500/10 px-3 py-1 rounded-full border border-indigo-500/20">
                                    {isVideo ? '📹 Incoming Video Call' : '📞 Incoming Audio Call'}
                                </span>
                                <h2 className="text-3xl font-extrabold text-white mt-4 tracking-tight drop-shadow-lg">
                                    {partner.name}
                                </h2>
                                {partner.location && (
                                    <p className="text-slate-300/80 text-xs font-semibold mt-1.5 flex justify-center items-center gap-1 tracking-wide uppercase">
                                        <span>📍</span> From {typeof partner?.location === 'string' ? partner.location : (((partner?.location as any)?.city) || 'India')}
                                    </p>
                                )}
                            </div>
                            
                            <div className="flex gap-6 w-full justify-center pt-2">
                                {/* Decline Button */}
                                <button 
                                    onClick={() => leaveCall(true)} 
                                    className="p-4 bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white rounded-2xl border border-rose-500/30 hover:border-transparent transition-all duration-300 shadow-lg shadow-rose-500/10 hover:shadow-rose-500/30 hover:scale-110 flex items-center justify-center flex-1 max-w-[80px]"
                                >
                                    <PhoneOff size={24} />
                                </button>
                                {/* Accept Button — Phone icon for audio, Video icon for video */}
                                <button 
                                    onClick={answerCall} 
                                    className="p-4 bg-emerald-500 text-white rounded-2xl hover:bg-emerald-600 transition-all duration-300 shadow-lg shadow-emerald-500/20 hover:shadow-emerald-500/40 hover:scale-110 flex items-center justify-center flex-1 max-w-[80px] animate-bounce"
                                >
                                    {isVideo ? <Video size={24} /> : <Phone size={24} />}
                                </button>
                            </div>
                        </div>
                    ) : (
                        // ACTIVE CALL OR DIALING CONNECTING UI
                        <>
                            {callAccepted && !callEnded ? (
                                isVideo ? (
                                    // Remote Video Stream
                                    <div className="relative w-full h-full z-10">
                                        <video ref={userVideo} playsInline autoPlay className="w-full h-full object-cover" />
                                        
                                        {/* Typing status overlay */}
                                        {isPartnerTyping && (
                                            <div className="absolute top-4 left-4 bg-slate-950/80 backdrop-blur-md px-3.5 py-1.5 rounded-full border border-white/10 z-20 flex items-center gap-2 animate-float">
                                                <div className="flex gap-1">
                                                    <span className="w-1.5 h-1.5 bg-indigo-400 rounded-full animate-bounce"></span>
                                                    <span className="w-1.5 h-1.5 bg-indigo-400 rounded-full animate-bounce [animation-delay:0.2s]"></span>
                                                    <span className="w-1.5 h-1.5 bg-indigo-400 rounded-full animate-bounce [animation-delay:0.4s]"></span>
                                                </div>
                                                <span className="text-[10px] text-white/90 font-bold">{partner.name} is typing...</span>
                                            </div>
                                        )}

                                        {/* Reconnecting overlay */}
                                        {status === "Reconnecting..." && (
                                            <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-md z-30 flex flex-col items-center justify-center space-y-4">
                                                <div className="animate-spin rounded-full h-10 w-10 border-4 border-indigo-500 border-t-transparent"></div>
                                                <p className="text-white font-bold text-sm tracking-wide animate-pulse">Connection lost. Reconnecting...</p>
                                            </div>
                                        )}
                                    </div>
                                ) : (
                                    // Premium Audio Call Connected UI
                                    <div className="flex flex-col items-center justify-center space-y-6 z-30 px-6 w-full">
                                        {/* No video element needed — audio plays via audioRef (dedicated Audio object) */}
                                        <div className="relative flex items-center justify-center">
                                            <div className="absolute w-48 h-48 rounded-full border-2 border-indigo-500/10 animate-pulse-ring" />
                                            <div className="absolute w-38 h-38 rounded-full border border-pink-500/20 animate-pulse-ring [animation-delay:1.2s]" />
                                            <div className="absolute w-28 h-28 rounded-full bg-gradient-to-tr from-indigo-500/10 to-purple-500/15 blur-md animate-pulse-glow" />
                                            
                                            {isSpeedDate ? (
                                                <div className="relative w-32 h-32 rounded-full border-4 border-white/20 bg-slate-900 shadow-2xl flex items-center justify-center z-10 text-5xl">
                                                    🕵️
                                                </div>
                                            ) : (
                                <img src={((partner as any).isBlurred || (partner as any).photo_privacy === 'blurred_until_accept' || !partner.photoUrl) ? '/avatar-fallback.svg' : partner.photoUrl} className={`relative w-32 h-32 rounded-full border-4 border-white/20 shadow-2xl object-cover z-10 ${((partner as any).isBlurred || (partner as any).photo_privacy === 'blurred_until_accept') ? 'blur-lg' : ''}`} alt={partner.name} />
                                            )}
                                        </div>
 
                                        {/* Partner name + call type */}
                                        <div className="text-center flex flex-col items-center space-y-2">
                                            <h2 className="text-2xl font-extrabold text-white tracking-tight">{isSpeedDate ? 'Mystery Date' : partner.name}</h2>
                                            
                                            {isPartnerTyping && (
                                                <p className="text-xs text-indigo-400 font-bold tracking-wide flex items-center justify-center gap-1.5 animate-pulse">
                                                    <span>💬</span> {partner.name} is typing...
                                                </p>
                                            )}

                                            {status === "Reconnecting..." ? (
                                                <p className="text-xs font-bold text-rose-500 tracking-widest uppercase flex items-center justify-center gap-2 bg-rose-500/10 px-3.5 py-1 rounded-full border border-rose-500/20 animate-pulse">
                                                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping"></span>
                                                    Connection Lost... Reconnecting...
                                                </p>
                                            ) : (
                                                <p className="text-xs font-semibold text-emerald-400 tracking-widest uppercase bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20">
                                                    {isSpeedDate ? '🎙️ Speed Date (Voice Only)' : '📞 Audio Call Connected'}
                                                </p>
                                            )}
                                        </div>

                                        {/* Animated Audio Waveform */}
                                        <div className="flex items-center gap-1.5 h-10 px-6 justify-center">
                                            {[0.1, 0.4, 0.25, 0.6, 0.3, 0.5, 0.15, 0.45].map((delay, i) => (
                                                <div 
                                                    key={i} 
                                                    className="w-1 bg-gradient-to-t from-indigo-400 to-pink-400 rounded-full animate-audio-wave"
                                                    style={{ 
                                                        animationDelay: `${delay}s`,
                                                        height: '100%',
                                                        animationDuration: `${0.7 + delay}s`
                                                    }} 
                                                />
                                            ))}
                                        </div>

                                        {/* Speaker off indicator */}
                                        {!isSpeakerOn && (
                                            <div className="flex items-center gap-2 bg-rose-500/20 border border-rose-500/30 px-4 py-2 rounded-full">
                                                <VolumeX size={14} className="text-rose-400" />
                                                <span className="text-xs text-rose-300 font-bold">Speaker Off</span>
                                            </div>
                                        )}
                                    </div>
                                )
                            ) : (
                                // CONNECTING OUTGOING UI (DIALING)
                                <div className="text-center text-white p-6 z-30 max-w-sm w-full mx-4 rounded-3xl bg-slate-900/30 backdrop-blur-md border border-white/5 shadow-2xl py-12 flex flex-col items-center space-y-6 animate-float">
                                    <div className="relative flex items-center justify-center">
                                        <div className="absolute w-36 h-36 rounded-full border-2 border-indigo-500/15 animate-pulse-ring" />
                                        <div className="absolute w-28 h-28 rounded-full border border-pink-500/20 animate-pulse-ring [animation-delay:1.2s]" />
                                        
                                        {isSpeedDate ? (
                                            <div className="relative w-24 h-24 rounded-full border-2 border-white/10 bg-slate-800 shadow-xl flex items-center justify-center z-10 text-3xl">
                                                🕵️
                                            </div>
                                        ) : (
                                            <img src={((partner as any).isBlurred || (partner as any).photo_privacy === 'blurred_until_accept' || !partner.photoUrl) ? '/avatar-fallback.svg' : partner.photoUrl} alt={partner.name || 'Call partner'} className={`relative w-24 h-24 rounded-full border-2 border-white/10 shadow-xl object-cover z-10 ${((partner as any).isBlurred || (partner as any).photo_privacy === 'blurred_until_accept') ? 'blur-lg' : ''}`} />
                                        )}
                                    </div>
                                    <div>
                                        <span className="text-[10px] font-extrabold tracking-widest text-pink-400 uppercase bg-pink-500/10 px-3 py-1 rounded-full border border-pink-500/20 animate-pulse">
                                            Dialing Securely
                                        </span>
                                        <h2 className="text-xl font-bold tracking-tight text-white mt-4">
                                            {isOutboundNormalCall && !isPartnerOnline ? `${partner.name} is Offline` : status}
                                        </h2>
                                        {mediaError && (
                                            <div className="mt-3 p-3 rounded-xl bg-rose-500/15 border border-rose-400/30 text-xs text-rose-200 space-y-2">
                                                <p className="font-semibold">Camera/Mic access required: {mediaError}</p>
                                                <button
                                                    type="button"
                                                    onClick={() => initMediaRef.current?.()}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold transition-colors cursor-pointer"
                                                >
                                                    <RefreshCw size={12} /> Retry Camera &amp; Mic
                                                </button>
                                            </div>
                                        )}
                                    </div>

                                    {/* Partner Offline or Alert Helper Card */}
                                    {isOutboundNormalCall && (
                                        <div className="w-full mt-1 p-3.5 rounded-2xl bg-slate-800/80 border border-white/10 text-xs space-y-2.5">
                                            <div className="flex items-center justify-center gap-1.5 font-bold">
                                                <span className={`w-2 h-2 rounded-full ${isPartnerOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`}></span>
                                                <span className={isPartnerOnline ? 'text-emerald-300' : 'text-amber-300'}>
                                                    {isPartnerOnline ? `${partner.name} is ringing...` : `${partner.name} is offline right now`}
                                                </span>
                                            </div>
                                            <p className="text-[11px] text-slate-300 leading-snug">
                                                {isPartnerOnline 
                                                    ? "Taking longer than usual? Buzz them with an instant call notification."
                                                    : "They might have their browser closed. Send a call alert to buzz their device!"}
                                            </p>
                                            <div className="flex items-center gap-2 justify-center pt-1">
                                                <button
                                                    onClick={handleBuzzCall}
                                                    disabled={isBuzzing || buzzed}
                                                    className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all shadow-md ${
                                                        buzzed
                                                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 cursor-default'
                                                            : 'bg-gradient-to-r from-amber-500 to-rose-500 hover:from-amber-600 hover:to-rose-600 text-white active:scale-95'
                                                    }`}
                                                >
                                                    {buzzed ? (
                                                        <><span>✅</span> Alert Sent</>
                                                    ) : isBuzzing ? (
                                                        <><span>⏳</span> Sending...</>
                                                    ) : (
                                                        <><span>🔔</span> Buzz {partner.name.split(' ')[0]}</>
                                                    )}
                                                </button>
                                                <button
                                                    onClick={handleLeaveVoiceNote}
                                                    className="px-3 py-1.5 rounded-xl font-bold text-xs bg-white/10 hover:bg-white/20 text-white border border-white/20 flex items-center gap-1.5 transition-all active:scale-95"
                                                >
                                                    <span>🎙️</span> Voice Note
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* SELF CAMERA VIEW (Draggable Picture-in-Picture) */}
                            {isVideo && stream && (
                                <div
                                    className={`absolute z-20 shadow-[0_20px_50px_rgba(0,0,0,0.4)] border border-white/20 bg-slate-900/90 backdrop-blur-md group ${isDragging ? 'cursor-grabbing opacity-90 !transition-none' : 'cursor-grab transition-all duration-300'} ${isLocalMinimized ? 'rounded-full w-16 h-16 overflow-hidden border-indigo-500 shadow-indigo-500/20' : (isMaximized ? 'w-32 h-44 rounded-2xl overflow-hidden' : 'w-24 h-32 rounded-xl overflow-hidden')}`}
                                    style={{ left: localPos.x, top: localPos.y, touchAction: 'none' }}
                                    onPointerDown={(e) => {
                                        if ((e.target as HTMLElement).tagName.toLowerCase() === 'button' || (e.target as HTMLElement).closest('button')) return;
                                        setIsDragging(true);
                                        dragRef.current = { startX: e.clientX, startY: e.clientY, initialX: localPos.x, initialY: localPos.y };
                                        e.currentTarget.setPointerCapture(e.pointerId);
                                    }}
                                    onPointerMove={(e) => {
                                        if (!isDragging) return;
                                        const dx = e.clientX - dragRef.current.startX;
                                        const dy = e.clientY - dragRef.current.startY;
                                        const maxX = typeof window !== 'undefined' ? Math.max(8, window.innerWidth - 136) : 300;
                                        const maxY = typeof window !== 'undefined' ? Math.max(8, window.innerHeight - 184) : 500;
                                        setLocalPos({
                                            x: Math.min(maxX, Math.max(8, dragRef.current.initialX + dx)),
                                            y: Math.min(maxY, Math.max(8, dragRef.current.initialY + dy))
                                        });
                                    }}
                                    onPointerUp={(e) => {
                                        setIsDragging(false);
                                        e.currentTarget.releasePointerCapture(e.pointerId);
                                    }}
                                    onPointerCancel={() => setIsDragging(false)}
                                >
                                    {isLocalMinimized ? (
                                        <div className="w-full h-full flex items-center justify-center bg-indigo-950/80 cursor-pointer hover:bg-indigo-900 transition" onClick={(e) => { e.stopPropagation(); setIsLocalMinimized(false); }}>
                                            <span className="text-[10px] text-indigo-300 font-extrabold tracking-widest uppercase">YOU</span>
                                            <div className="absolute inset-0 rounded-full border-2 border-indigo-500/50 animate-pulse pointer-events-none"></div>
                                        </div>
                                    ) : (
                                        <>
                                            <video ref={myVideo} autoPlay muted playsInline className={`w-full h-full object-cover transform ${facingMode === 'user' ? 'scale-x-[-1]' : ''} pointer-events-none ${isVideoOff ? 'hidden' : ''}`} />
                                            {isVideoOff && (
                                                <div className="w-full h-full flex items-center justify-center bg-slate-950 pointer-events-none">
                                                    <VideoOff className="text-white/40" size={20} />
                                                </div>
                                            )}

                                            {/* Minimize Control */}
                                            <button
                                                onClick={(e) => { e.stopPropagation(); setIsLocalMinimized(true); }}
                                                className="absolute top-2 right-2 p-1.5 bg-black/60 hover:bg-black/90 rounded-lg text-white opacity-0 group-hover:opacity-100 border border-white/5 transition-opacity z-30 shadow-md"
                                            >
                                                <Minimize2 size={12} />
                                            </button>
                                        </>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>

                {/* 4. SLEEK FLOATING CAPSULE CONTROLS (Only visible once answered or outgoing call)
                     — positioned above the bottom nav on mobile (bottom-24 = ~96px),
                       and lower on desktop where no bottom nav exists (lg:bottom-8).    */}
                {(!incomingCall || callAnswered) && (
                    <div className="absolute bottom-24 lg:bottom-8 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 bg-slate-950/80 backdrop-blur-xl border border-white/10 px-5 py-3.5 rounded-3xl shadow-[0_20px_50px_rgba(0,0,0,0.5)] transition-all">
                    {/* Toggle Microphone */}
                    <button 
                        onClick={toggleMute} 
                        className={`p-3 sm:p-3.5 rounded-2xl transition-all duration-300 hover:scale-110 flex items-center justify-center shadow-lg ${isMuted ? 'bg-rose-500 text-white shadow-rose-500/20 hover:bg-rose-600' : 'bg-white/10 text-white hover:bg-white/20 border border-white/15'}`}
                        title={isMuted ? "Unmute Mic" : "Mute Mic"}
                    >
                        {isMuted ? <MicOff size={18} /> : <Mic size={18} />}
                    </button>

                    {/* Speaker Toggle — audio calls only */}
                    {!isVideo && (
                        <button
                            onClick={toggleSpeaker}
                            className={`p-3 sm:p-3.5 rounded-2xl transition-all duration-300 hover:scale-110 flex items-center justify-center shadow-lg ${!isSpeakerOn ? 'bg-rose-500 text-white shadow-rose-500/20 hover:bg-rose-600' : 'bg-white/10 text-white hover:bg-white/20 border border-white/15'}`}
                            title={isSpeakerOn ? "Mute Speaker" : "Unmute Speaker"}
                        >
                            {isSpeakerOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
                        </button>
                    )}

                    {/* Camera Flip */}
                    {isVideo && (
                        <button 
                            onClick={switchCamera} 
                            disabled={isSwitchingCamera}
                            className={`p-3 sm:p-3.5 rounded-2xl bg-white/10 text-white hover:bg-white/20 border border-white/15 hover:scale-110 transition-all ${isSwitchingCamera ? 'opacity-50 cursor-not-allowed' : ''}`}
                            title="Switch Camera"
                        >
                            <RefreshCw size={18} className={isSwitchingCamera ? 'animate-spin' : ''} />
                        </button>
                    )}

                    {/* Toggle Video */}
                    {isVideo && (
                        <button 
                            onClick={toggleVideo} 
                            className={`p-3 sm:p-3.5 rounded-2xl transition-all duration-300 hover:scale-110 flex items-center justify-center shadow-lg ${isVideoOff ? 'bg-rose-500 text-white shadow-rose-500/20 hover:bg-rose-600' : 'bg-white/10 text-white hover:bg-white/20 border border-white/15'}`}
                            title={isVideoOff ? "Turn Video On" : "Turn Video Off"}
                        >
                            {isVideoOff ? <VideoOff size={18} /> : <Video size={18} />}
                        </button>
                    )}

                    {/* Gift Modal Trigger */}
                    <button 
                        className="p-3 sm:p-3.5 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-lg shadow-orange-500/20 hover:scale-110 hover:shadow-orange-500/40 transition-all animate-pulse" 
                        onClick={() => setShowGiftModal(true)}
                        title="Send a Gift"
                    >
                        <Gift size={18} />
                    </button>

                    {/* Crimson End Call Button */}
                    <button 
                        className="p-3.5 sm:p-4 rounded-2xl bg-rose-600 text-white shadow-lg shadow-rose-600/30 transition-all duration-300 hover:scale-110 hover:bg-rose-700" 
                        onClick={() => leaveCall(true)}
                        title="End Call"
                    >
                        <PhoneOff size={22} />
                    </button>
                </div>
                )}
            </div>

            {/* Right Side Chat Panel (Desktop view only, styled in full premium dark style) */}
            {isMaximized && connectionId && (
                <div className="hidden lg:flex w-80 bg-slate-950 border-l border-white/10 flex-col h-full z-20">
                    <ChatWindow
                        connectionId={connectionId}
                        partner={partner}
                        className="flex-1 flex flex-col h-full bg-slate-950 text-white"
                        isCallMode={true}
                    />
                </div>
            )}

            {/* Gift Modal popup */}
            <GiftModal isOpen={showGiftModal} onClose={() => setShowGiftModal(false)} toUserId={partner.id} toUserName={partner.name} />
        </div>
        , document.body);
}

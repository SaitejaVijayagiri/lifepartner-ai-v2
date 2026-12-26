'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
    X,
    Sparkles,
    Send,
    CheckCircle2,
    RotateCcw,
    Loader2,
    ShieldCheck,
    ArrowRight,
    Mic,
    MicOff,
    Volume2,
    VolumeX,
    Play,
    Headphones,
    Square,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useToast } from '@/components/ui/Toast';

export interface GuruQuestionItem {
    id: string;
    shortLabel: string;
    question: string;
    placeholder: string;
    quickReplies: string[];
}

const VOICE_OPTIONS = [
    { id: 'Aoede', label: 'Aoede' },
    { id: 'Kore', label: 'Kore' },
    { id: 'Charon', label: 'Charon' },
] as const;

const MIC_LANGS = [
    { code: 'en-IN', label: 'EN' },
    { code: 'hi-IN', label: 'हि' },
    { code: 'te-IN', label: 'తె' },
] as const;

const DEFAULT_QUESTIONS: GuruQuestionItem[] = [
    {
        id: 'marriage_meaning',
        shortLabel: 'Marriage View',
        question: 'First, what does marriage truly mean to you?',
        placeholder: 'e.g., A lifelong friendship built on trust, mutual respect, and growing together...',
        quickReplies: [
            'Best friends & equal partners supporting each other',
            'Building a warm, stable family with shared traditions',
            'Growing together personally, spiritually & emotionally',
            'Loyal companionship through every high and low',
        ],
    },
    {
        id: 'conflict_style',
        shortLabel: 'Disagreements',
        question: 'Every couple disagrees sometimes — how do you usually handle conflicts?',
        placeholder: 'e.g., I stay calm, take a short breather if needed, and talk it through honestly...',
        quickReplies: [
            'Stay calm and talk it out right away',
            'Take a short breather, then discuss peacefully',
            'Listen first and look for a fair compromise',
            'Be direct and honest, never hold grudges',
        ],
    },
    {
        id: 'career_family',
        shortLabel: 'Career & Family',
        question: 'What are your career and family priorities over the next 5 years?',
        placeholder: 'e.g., Dual-career support, quality time with parents, and saving for a home...',
        quickReplies: [
            'Support both careers equally while prioritizing family',
            'Family time comes first with steady work-life balance',
            'Ambitious career growth with strong mutual encouragement',
            'Close to parents with healthy boundaries and teamwork',
        ],
    },
    {
        id: 'lifestyle',
        shortLabel: 'Lifestyle',
        question: 'What kind of everyday lifestyle do you expect with your life partner?',
        placeholder: 'e.g., Peaceful weekdays, home-cooked dinners, fitness, and weekend trips...',
        quickReplies: [
            'Peaceful home life, cooking together & cozy evenings',
            'Fitness, healthy routines & occasional weekend travel',
            'Active social life, cafes, movies & family gatherings',
            'Travel, exploring new cultures & trying new experiences',
        ],
    },
    {
        id: 'communication',
        shortLabel: 'Communication',
        question: 'How do you express love and stay emotionally connected in a relationship?',
        placeholder: 'e.g., Daily check-ins, thoughtful gestures, deep late-night talks...',
        quickReplies: [
            'Quality time & deep honest conversations',
            'Daily check-ins, humor & checking how their day went',
            'Acts of care, helping out & being reliably present',
            'Open affection, encouragement & celebrating small wins',
        ],
    },
    {
        id: 'dealbreakers',
        shortLabel: 'Values & Dealbreakers',
        question: 'Last one! What core values matter most — and any clear dealbreakers?',
        placeholder: 'e.g., Honesty, kindness, respect for family. Dealbreakers: dishonesty, smoking, disrespect...',
        quickReplies: [
            'Honesty, kindness & respect — no dishonesty or anger issues',
            'Loyalty, empathy & stability — no smoking or heavy drinking',
            'Equal respect & open mind — no controlling behavior',
            'Family respect & financial discipline — no poor communication',
        ],
    },
];

interface ChatBubble {
    role: 'guru' | 'user';
    text: string;
}

interface GuruProfileInterviewModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSaved?: (data: { guruCompatibility: any; traits?: any; aboutMe?: string }) => void;
}

function base64WavToObjectUrl(base64: string, mimeType = 'audio/wav'): string | null {
    try {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) {
            bytes[i] = binary.charCodeAt(i);
        }
        const blob = new Blob([bytes], { type: mimeType });
        return blob.size >= 200 ? URL.createObjectURL(blob) : null;
    } catch {
        return null;
    }
}

export default function GuruProfileInterviewModal({
    isOpen,
    onClose,
    onSaved,
}: GuruProfileInterviewModalProps) {
    const toast = useToast();
    const [mounted, setMounted] = useState(false);
    const [questions, setQuestions] = useState<GuruQuestionItem[]>(DEFAULT_QUESTIONS);
    const [stepIndex, setStepIndex] = useState(0);
    const [answers, setAnswers] = useState<Array<{ questionId: string; question: string; answer: string }>>([]);
    const [messages, setMessages] = useState<ChatBubble[]>([]);
    const [input, setInput] = useState('');
    const [phase, setPhase] = useState<'chat' | 'replying' | 'extracting' | 'review' | 'saving'>('chat');
    const [draftProfile, setDraftProfile] = useState<any | null>(null);
    const [draftTraits, setDraftTraits] = useState<any | null>(null);
    const [extractSource, setExtractSource] = useState<'ai' | 'fallback'>('ai');

    // Voice & Realism States
    const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
    const [selectedVoice, setSelectedVoice] = useState<string>('Aoede');
    const [micLang, setMicLang] = useState<string>('en-IN');
    const [autoListen, setAutoListen] = useState(false);
    const [isListening, setIsListening] = useState(false);
    const [isSpeaking, setIsSpeaking] = useState(false);
    const [isLoadingVoice, setIsLoadingVoice] = useState(false);
    const [autoplayBlocked, setAutoplayBlocked] = useState(false);
    const [voiceEngine, setVoiceEngine] = useState<'gemini' | 'browser' | null>(null);

    const audioRef = useRef<HTMLAudioElement | null>(null);
    const audioCacheRef = useRef<Map<string, string>>(new Map());
    const tempUrlsRef = useRef<string[]>([]);
    const pendingSpeakTextRef = useRef<string>('');
    const speakSeqRef = useRef(0);
    const recognitionRef = useRef<any>(null);
    const transcriptRef = useRef<string>('');
    const autoSendTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const submitAnswerRef = useRef<(rawText: string) => void>(() => {});
    const autoListenRef = useRef(false);
    const phaseRef = useRef(phase);
    const endRef = useRef<HTMLDivElement>(null);

    autoListenRef.current = autoListen;
    phaseRef.current = phase;

    useEffect(() => {
        setMounted(true);
        return () => {
            if (autoSendTimerRef.current) clearTimeout(autoSendTimerRef.current);
            audioCacheRef.current.forEach((url) => {
                try { URL.revokeObjectURL(url); } catch {}
            });
            audioCacheRef.current.clear();
            tempUrlsRef.current.forEach((url) => {
                try { URL.revokeObjectURL(url); } catch {}
            });
            tempUrlsRef.current = [];
        };
    }, []);

    const stopListening = useCallback(() => {
        if (autoSendTimerRef.current) {
            clearTimeout(autoSendTimerRef.current);
            autoSendTimerRef.current = null;
        }
        try {
            recognitionRef.current?.stop?.();
        } catch {}
        setIsListening(false);
    }, []);

    const stopSpeaking = useCallback(() => {
        speakSeqRef.current += 1;
        if (audioRef.current) {
            try {
                audioRef.current.pause();
                audioRef.current.currentTime = 0;
            } catch {}
        }
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            try {
                window.speechSynthesis.cancel();
            } catch {}
        }
        setIsSpeaking(false);
        setIsLoadingVoice(false);
    }, []);

    const startMic = useCallback(() => {
        if (typeof window === 'undefined') return;
        const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        if (!SpeechRecognition) {
            toast.info('Voice typing is not supported on this browser. Try Chrome or type/tap a chip below.');
            return;
        }
        stopSpeaking();
        transcriptRef.current = '';
        try {
            const recognition = new SpeechRecognition();
            recognition.lang = micLang;
            recognition.interimResults = true;
            recognition.continuous = false;
            recognition.onstart = () => setIsListening(true);
            recognition.onresult = (event: any) => {
                let transcript = '';
                for (let i = 0; i < event.results.length; i += 1) {
                    transcript += event.results[i][0].transcript;
                }
                const cleaned = transcript.trim();
                transcriptRef.current = cleaned;
                setInput(cleaned);
            };
            recognition.onerror = (event: any) => {
                setIsListening(false);
                if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed') {
                    toast.error('Microphone permission denied. Please allow mic access or type/tap a chip.');
                }
            };
            recognition.onend = () => {
                setIsListening(false);
                // True hands-free: auto-submit spoken answer when user pauses after >= 2 words
                const spoken = transcriptRef.current.trim();
                if (autoListenRef.current && phaseRef.current === 'chat' && spoken.split(/\s+/).length >= 2) {
                    autoSendTimerRef.current = setTimeout(() => {
                        if (phaseRef.current === 'chat' && transcriptRef.current.trim()) {
                            submitAnswerRef.current(transcriptRef.current.trim());
                            transcriptRef.current = '';
                        }
                    }, 500);
                }
            };
            recognitionRef.current = recognition;
            recognition.start();
        } catch {
            setIsListening(false);
            toast.error('Could not start microphone.');
        }
    }, [stopSpeaking, toast, micLang]);

    const toggleMic = () => {
        if (isListening) {
            stopListening();
        } else {
            startMic();
        }
    };

    const fetchAudioUrl = useCallback(async (text: string, voice: string): Promise<string | null> => {
        const cleanText = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').replace(/\s+/g, ' ').trim();
        if (!cleanText) return null;
        const key = `${voice}::${cleanText.toLowerCase()}`;
        const existing = audioCacheRef.current.get(key);
        if (existing) return existing;
        const blob = await api.ai.synthesizeGuruVoice(cleanText, voice);
        if (!blob || blob.size < 200) return null;
        const url = URL.createObjectURL(blob);
        audioCacheRef.current.set(key, url);
        return url;
    }, []);

    const speakWithBrowserFallback = useCallback((text: string, seq: number) => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
            setIsSpeaking(false);
            return;
        }
        try {
            window.speechSynthesis.cancel();
            window.speechSynthesis.resume?.();
            const utterance = new SpeechSynthesisUtterance(text);
            const voices = window.speechSynthesis.getVoices?.() || [];
            const preferred =
                voices.find((v) => /en-IN/i.test(v.lang) && /female|neerja|heera|veena|google/i.test(v.name)) ||
                voices.find((v) => /en-IN/i.test(v.lang)) ||
                voices.find((v) => /en-US|en-GB/i.test(v.lang));
            if (preferred) utterance.voice = preferred;
            utterance.lang = preferred?.lang || 'en-IN';
            utterance.rate = 0.96;
            utterance.pitch = 1.0;
            utterance.onstart = () => {
                if (speakSeqRef.current === seq) {
                    setVoiceEngine('browser');
                    setIsSpeaking(true);
                }
            };
            utterance.onend = () => {
                if (speakSeqRef.current === seq) {
                    setIsSpeaking(false);
                    if (autoListenRef.current && phaseRef.current === 'chat') {
                        startMic();
                    }
                }
            };
            utterance.onerror = () => {
                if (speakSeqRef.current === seq) {
                    setIsSpeaking(false);
                    setAutoplayBlocked(true);
                }
            };
            window.speechSynthesis.speak(utterance);
        } catch {
            setIsSpeaking(false);
        }
    }, [startMic]);

    const playSingleUrl = useCallback(async (url: string, seq: number): Promise<'ended' | 'aborted' | 'blocked' | 'error'> => {
        const audio = audioRef.current;
        if (!audio) return 'error';
        return new Promise((resolve) => {
            if (speakSeqRef.current !== seq) {
                resolve('aborted');
                return;
            }
            audio.muted = false;
            audio.volume = 1.0;
            audio.src = url;
            audio.load();
            audio.onplay = () => {
                if (speakSeqRef.current === seq) {
                    setVoiceEngine('gemini');
                    setIsSpeaking(true);
                    setAutoplayBlocked(false);
                }
            };
            audio.onended = () => {
                resolve(speakSeqRef.current === seq ? 'ended' : 'aborted');
            };
            audio.onerror = () => {
                resolve(speakSeqRef.current === seq ? 'error' : 'aborted');
            };
            audio.play().catch(() => {
                resolve(speakSeqRef.current === seq ? 'blocked' : 'aborted');
            });
        });
    }, []);

    const playQueue = useCallback(async (items: Array<{ url?: string | null; text?: string }>, voice: string) => {
        if (!voiceOutputEnabled) return;
        stopSpeaking();
        const seq = speakSeqRef.current;
        setAutoplayBlocked(false);
        const fullText = items.map((it) => it.text || '').filter(Boolean).join(' ').trim();
        if (fullText) pendingSpeakTextRef.current = fullText;

        for (let i = 0; i < items.length; i += 1) {
            if (speakSeqRef.current !== seq) return;
            const item = items[i];
            let url = item.url || null;
            if (!url && item.text) {
                setIsLoadingVoice(true);
                url = await fetchAudioUrl(item.text, voice);
                if (speakSeqRef.current !== seq) return;
                setIsLoadingVoice(false);
            }
            if (!url) {
                if (item.text) {
                    speakWithBrowserFallback(item.text, seq);
                    return;
                }
                continue;
            }
            const result = await playSingleUrl(url, seq);
            if (result === 'aborted') return;
            if (result === 'blocked') {
                setIsSpeaking(false);
                setAutoplayBlocked(true);
                return;
            }
            if (result === 'error' && item.text) {
                speakWithBrowserFallback(item.text, seq);
                return;
            }
        }

        if (speakSeqRef.current === seq) {
            setIsSpeaking(false);
            if (autoListenRef.current && phaseRef.current === 'chat') {
                startMic();
            }
        }
    }, [voiceOutputEnabled, stopSpeaking, fetchAudioUrl, playSingleUrl, speakWithBrowserFallback, startMic]);

    const speakText = useCallback(async (text: string, voiceOverride?: string) => {
        await playQueue([{ text }], voiceOverride || selectedVoice);
    }, [playQueue, selectedVoice]);

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                stopSpeaking();
                stopListening();
                onClose();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isOpen, onClose, stopSpeaking, stopListening]);

    useEffect(() => {
        if (!isOpen) return;
        let cancelled = false;
        setStepIndex(0);
        setAnswers([]);
        setInput('');
        setPhase('chat');
        setDraftProfile(null);
        setDraftTraits(null);
        setAutoplayBlocked(false);

        const openingText = `Namaste! Instead of filling long profile forms, just talk with me for 90 seconds. ${DEFAULT_QUESTIONS[0].question}`;
        setMessages([
            {
                role: 'guru',
                text: `Namaste! Instead of filling long profile forms, just talk with me for 90 seconds. I'll turn your answers into a structured Compatibility Profile so better matches can find you.`,
            },
            {
                role: 'guru',
                text: DEFAULT_QUESTIONS[0].question,
            },
        ]);

        // Speak Q1 immediately using real Gemini Studio HD voice
        setTimeout(() => {
            if (!cancelled) {
                speakText(openingText);
            }
        }, 80);

        api.ai.getGuruQuestions()
            .then((res: any) => {
                if (!cancelled && Array.isArray(res?.questions) && res.questions.length > 0) {
                    setQuestions(res.questions);
                }
            })
            .catch(() => {});

        return () => {
            cancelled = true;
            stopSpeaking();
            stopListening();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    // Prefetch next TWO questions quietly so every transition has 0ms question audio lag
    useEffect(() => {
        if (!isOpen || !voiceOutputEnabled) return;
        const qNext1 = questions[stepIndex + 1];
        const qNext2 = questions[stepIndex + 2];
        if (qNext1?.question) {
            fetchAudioUrl(qNext1.question, selectedVoice).catch(() => {});
        }
        if (qNext2?.question) {
            const t = setTimeout(() => {
                fetchAudioUrl(qNext2.question, selectedVoice).catch(() => {});
            }, 900);
            return () => clearTimeout(t);
        }
    }, [isOpen, stepIndex, questions, voiceOutputEnabled, selectedVoice, fetchAudioUrl]);

    useEffect(() => {
        endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, phase]);

    const currentQ = questions[stepIndex];
    const progressPct = phase === 'review' || phase === 'saving'
        ? 100
        : Math.round((stepIndex / Math.max(1, questions.length)) * 100);

    const finalizeInterview = async (finalAnswers: Array<{ questionId: string; question: string; answer: string }>) => {
        if (finalAnswers.length === 0) {
            toast.error('Answer at least one question to build your compatibility profile.');
            return;
        }
        setPhase('extracting');
        const wrapUp = 'Thank you for sharing so openly! Creating your structured Compatibility Profile now.';
        if (voiceOutputEnabled) {
            speakText(wrapUp);
        }
        try {
            const res = await api.ai.extractGuruProfile(finalAnswers);
            if (!res?.profile) throw new Error('Empty response');
            setDraftProfile(res.profile);
            setDraftTraits(res.traits || null);
            setExtractSource(res.source === 'ai' ? 'ai' : 'fallback');
            setPhase('review');
        } catch (err: any) {
            toast.error(err?.message || 'Could not generate your compatibility profile right now.');
            setPhase('chat');
        }
    };

    const submitAnswer = async (rawText: string) => {
        const text = rawText.trim();
        if (!text || !currentQ || phase !== 'chat') return;
        stopListening();
        stopSpeaking();

        const nextAnswers = [
            ...answers,
            { questionId: currentQ.id, question: currentQ.question, answer: text },
        ];
        setAnswers(nextAnswers);
        setInput('');
        setMessages((prev) => [...prev, { role: 'user', text }]);

        const nextIdx = stepIndex + 1;
        if (nextIdx < questions.length) {
            setPhase('replying');
            let ack = '';
            let inlineAckUrl: string | null = null;
            try {
                // Single round-trip: returns BOTH warm 1-sentence reply AND studio WAV audio!
                const ackRes = await api.ai.getGuruWarmReply(currentQ.question, text, {
                    includeAudio: voiceOutputEnabled,
                    voice: selectedVoice,
                });
                ack = typeof ackRes?.ack === 'string' ? ackRes.ack.trim() : '';
                if (ackRes?.audioBase64) {
                    inlineAckUrl = base64WavToObjectUrl(ackRes.audioBase64, ackRes.mimeType || 'audio/wav');
                    if (inlineAckUrl) tempUrlsRef.current.push(inlineAckUrl);
                }
            } catch {}

            const nextQuestion = questions[nextIdx].question;
            const combinedText = ack ? `${ack} ${nextQuestion}` : nextQuestion;

            setMessages((prev) => [...prev, { role: 'guru', text: combinedText }]);
            setStepIndex(nextIdx);
            setPhase('chat');

            if (voiceOutputEnabled) {
                // Fast queue: play short inline ack NOW, then 0ms prefetched next question!
                const queue: Array<{ url?: string | null; text?: string }> = [];
                if (ack) queue.push({ url: inlineAckUrl, text: ack });
                queue.push({ text: nextQuestion });
                playQueue(queue, selectedVoice);
            }
        } else {
            setMessages((prev) => [
                ...prev,
                { role: 'guru', text: 'Thank you for sharing openly! Creating your structured Compatibility Profile now...' },
            ]);
            finalizeInterview(nextAnswers);
        }
    };

    submitAnswerRef.current = submitAnswer;

    if (!isOpen || !mounted || typeof document === 'undefined') return null;

    const handleSkip = () => {
        if (!currentQ || phase !== 'chat') return;
        stopListening();
        const nextIdx = stepIndex + 1;
        if (nextIdx < questions.length) {
            const skipText = `No problem! ${questions[nextIdx].question}`;
            setMessages((prev) => [...prev, { role: 'guru', text: skipText }]);
            setStepIndex(nextIdx);
            if (voiceOutputEnabled) {
                playQueue([{ text: questions[nextIdx].question }], selectedVoice);
            }
        } else if (answers.length > 0) {
            finalizeInterview(answers);
        } else {
            toast.error('Please answer at least one question before finishing.');
        }
    };

    const handleRestart = () => {
        stopSpeaking();
        stopListening();
        setStepIndex(0);
        setAnswers([]);
        setInput('');
        setDraftProfile(null);
        setDraftTraits(null);
        setPhase('chat');
        const restartMsg = `Let's start fresh! ${questions[0].question}`;
        setMessages([
            { role: 'guru', text: `Let's start fresh! Speak naturally, type, or tap a quick option.` },
            { role: 'guru', text: questions[0].question },
        ]);
        if (voiceOutputEnabled) speakText(restartMsg);
    };

    const handleSave = async () => {
        if (!draftProfile) return;
        stopSpeaking();
        stopListening();
        setPhase('saving');
        try {
            const res = await api.ai.saveGuruProfile(draftProfile, draftTraits);
            toast.success('✨ AI Guru Compatibility Profile saved! Matches will now rank using your values.');
            onSaved?.({
                guruCompatibility: res?.guruCompatibility || draftProfile,
                traits: res?.traits || draftTraits,
                aboutMe: res?.aboutMe,
            });
            onClose();
        } catch (err: any) {
            toast.error(err?.message || 'Failed to save your compatibility profile.');
            setPhase('review');
        }
    };

    const latestGuruIdx = messages.reduce((acc, m, idx) => (m.role === 'guru' ? idx : acc), -1);

    return createPortal(
        <div
            className="fixed inset-0 z-[100020] bg-black/70 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200"
            onClick={() => {
                stopSpeaking();
                stopListening();
                onClose();
            }}
        >
            {/* Persistent audio element unlocked on user tap (avoid display:none for WebView compatibility) */}
            <audio
                ref={audioRef}
                playsInline
                preload="auto"
                aria-hidden="true"
                style={{ position: 'absolute', width: 0, height: 0, opacity: 0, pointerEvents: 'none' }}
            />

            <div
                role="dialog"
                aria-modal="true"
                aria-label="Build Compatibility Profile with AI Guru"
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-xl bg-white dark:bg-gray-900 rounded-3xl border border-indigo-200/70 dark:border-indigo-800/60 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
            >
                {/* Header */}
                <div className="shrink-0 px-4 sm:px-5 py-3.5 bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 text-white">
                    <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                            <button
                                type="button"
                                onClick={() => {
                                    if (isSpeaking) stopSpeaking();
                                    else if (messages[latestGuruIdx]?.text) {
                                        setVoiceOutputEnabled(true);
                                        speakText(messages[latestGuruIdx].text);
                                    }
                                }}
                                title={isSpeaking ? 'Tap to interrupt Guru' : 'Tap to hear Guru'}
                                className={`w-9 h-9 rounded-2xl bg-white/20 flex items-center justify-center shrink-0 cursor-pointer transition-all ${isSpeaking ? 'ring-2 ring-white/80 hover:bg-white/30' : 'hover:bg-white/30'}`}
                            >
                                {isSpeaking ? (
                                    <div className="flex items-end gap-0.5 h-4">
                                        <span className="w-1 bg-white rounded-full animate-bounce h-2.5" style={{ animationDelay: '0ms' }} />
                                        <span className="w-1 bg-white rounded-full animate-bounce h-4" style={{ animationDelay: '120ms' }} />
                                        <span className="w-1 bg-white rounded-full animate-bounce h-3" style={{ animationDelay: '240ms' }} />
                                        <span className="w-1 bg-white rounded-full animate-bounce h-2" style={{ animationDelay: '360ms' }} />
                                    </div>
                                ) : isLoadingVoice ? (
                                    <Loader2 size={17} className="animate-spin" />
                                ) : (
                                    <Sparkles size={18} />
                                )}
                            </button>
                            <div className="min-w-0">
                                <h2 className="font-extrabold text-sm sm:text-base leading-tight truncate">
                                    AI Guru Compatibility Interview
                                </h2>
                                <p className="text-[11px] text-white/85 truncate">
                                    {isSpeaking
                                        ? (voiceEngine === 'gemini'
                                            ? `Studio HD (${selectedVoice})... tap to stop`
                                            : `Device Voice (${selectedVoice})...`)
                                        : isLoadingVoice
                                            ? 'Preparing Guru voice...'
                                            : isListening
                                                ? (autoListen ? 'Listening — pause to send...' : 'Listening to you...')
                                                : phase === 'review' || phase === 'saving'
                                                    ? 'Review & save your structured values profile'
                                                    : `Question ${Math.min(stepIndex + 1, questions.length)} of ${questions.length} • Studio AI Voice`}
                                </p>
                            </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                            <button
                                type="button"
                                onClick={() => {
                                    if (voiceOutputEnabled) {
                                        stopSpeaking();
                                        setVoiceOutputEnabled(false);
                                    } else {
                                        setVoiceOutputEnabled(true);
                                        const textToSpeak = pendingSpeakTextRef.current || messages[latestGuruIdx]?.text;
                                        if (textToSpeak) speakText(textToSpeak);
                                    }
                                }}
                                aria-label={voiceOutputEnabled ? 'Mute AI Guru voice' : 'Unmute AI Guru voice'}
                                title={voiceOutputEnabled ? (isSpeaking ? 'Speaking — tap to mute' : 'Guru Voice ON') : 'Guru Voice Muted'}
                                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                                    isSpeaking ? 'bg-white/30' : 'hover:bg-white/20'
                                }`}
                            >
                                {voiceOutputEnabled ? <Volume2 size={18} /> : <VolumeX size={18} className="opacity-70" />}
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    stopSpeaking();
                                    stopListening();
                                    onClose();
                                }}
                                aria-label="Close AI Guru interview"
                                className="p-2 rounded-xl hover:bg-white/20 transition-colors cursor-pointer shrink-0"
                            >
                                <X size={18} />
                            </button>
                        </div>
                    </div>

                    {/* Voice & Hands-Free Controls Bar */}
                    {(phase === 'chat' || phase === 'replying') && (
                        <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-white/15">
                            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
                                {VOICE_OPTIONS.map((v) => (
                                    <button
                                        key={v.id}
                                        type="button"
                                        onClick={() => {
                                            setSelectedVoice(v.id);
                                            setVoiceOutputEnabled(true);
                                            const txt = pendingSpeakTextRef.current || messages[latestGuruIdx]?.text;
                                            if (txt) speakText(txt, v.id);
                                        }}
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                                            selectedVoice === v.id
                                                ? 'bg-white text-indigo-700 shadow-sm'
                                                : 'bg-white/15 text-white/90 hover:bg-white/25'
                                        }`}
                                    >
                                        {v.label}
                                    </button>
                                ))}
                            </div>
                            <button
                                type="button"
                                onClick={() => setAutoListen((prev) => !prev)}
                                title="Hands-free: auto-open mic after Guru speaks and auto-send when you pause"
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                                    autoListen
                                        ? 'bg-emerald-400 text-slate-950 shadow-sm'
                                        : 'bg-white/15 text-white/90 hover:bg-white/25'
                                }`}
                            >
                                <Headphones size={10} />
                                <span>{autoListen ? 'Hands-Free ON' : 'Hands-Free'}</span>
                            </button>
                        </div>
                    )}

                    {/* Step Progress Dots */}
                    <div className="flex items-center gap-1.5 mt-2.5">
                        {questions.map((q, i) => {
                            const done = i < stepIndex || phase === 'review' || phase === 'saving';
                            const active = i === stepIndex && (phase === 'chat' || phase === 'replying');
                            return (
                                <div
                                    key={q.id}
                                    title={q.shortLabel}
                                    className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                                        done
                                            ? 'bg-emerald-300'
                                            : active
                                                ? 'bg-white'
                                                : 'bg-white/25'
                                    }`}
                                />
                            );
                        })}
                        <span className="sr-only">{progressPct}%</span>
                    </div>
                </div>

                {/* Autoplay Unlock Banner */}
                {autoplayBlocked && voiceOutputEnabled && phase === 'chat' && (
                    <button
                        type="button"
                        onClick={() => {
                            setAutoplayBlocked(false);
                            const txt = pendingSpeakTextRef.current || messages[latestGuruIdx]?.text;
                            if (txt) speakText(txt);
                        }}
                        className="shrink-0 w-full px-4 py-2 bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200 border-b border-amber-200 dark:border-amber-800/60 text-xs font-extrabold flex items-center justify-center gap-2 hover:bg-amber-200/80 transition-colors cursor-pointer"
                    >
                        <Play size={13} fill="currentColor" />
                        <span>Tap here to enable AI Guru Voice</span>
                    </button>
                )}

                {/* Body */}
                {(phase === 'chat' || phase === 'replying' || phase === 'extracting') && (
                    <>
                        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3 bg-slate-50/70 dark:bg-gray-950/50">
                            {messages.map((m, i) => (
                                <div key={i} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                                    <div
                                        className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm ${
                                            m.role === 'user'
                                                ? 'bg-indigo-600 text-white rounded-br-sm'
                                                : 'bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 border border-gray-200/80 dark:border-gray-700 rounded-bl-sm'
                                        }`}
                                    >
                                        {m.text}
                                    </div>
                                    {m.role === 'guru' && i === latestGuruIdx && (
                                        <div className="mt-1 ml-1 flex items-center gap-2.5">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    if (isSpeaking) {
                                                        stopSpeaking();
                                                    } else {
                                                        setVoiceOutputEnabled(true);
                                                        speakText(m.text);
                                                    }
                                                }}
                                                className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                            >
                                                {isSpeaking ? <Square size={9} fill="currentColor" /> : <Volume2 size={11} />}
                                                <span>{isSpeaking ? 'Stop' : 'Play voice'}</span>
                                            </button>
                                            {voiceEngine === 'browser' && (
                                                <span className="text-[9px] text-amber-600 dark:text-amber-400 font-semibold">
                                                    (fallback)
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </div>
                            ))}
                            {phase === 'replying' && (
                                <div className="flex items-center gap-2 text-xs font-semibold text-purple-600 dark:text-purple-400 px-2 py-1">
                                    <Loader2 size={14} className="animate-spin" />
                                    <span>Guru is reflecting on your answer...</span>
                                </div>
                            )}
                            {phase === 'extracting' && (
                                <div className="flex items-center gap-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 px-2 py-2">
                                    <Loader2 size={15} className="animate-spin" />
                                    <span>Converting your answers into a structured compatibility profile...</span>
                                </div>
                            )}
                            <div ref={endRef} />
                        </div>

                        {phase === 'chat' && currentQ && (
                            <div className="shrink-0 p-3.5 sm:p-4 bg-white dark:bg-gray-900 border-t border-gray-200/80 dark:border-gray-800 space-y-2.5">
                                <div className="flex flex-wrap gap-1.5">
                                    {currentQ.quickReplies.map((chip) => (
                                        <button
                                            key={chip}
                                            type="button"
                                            onClick={() => submitAnswer(chip)}
                                            className="text-left text-[11px] font-semibold px-2.5 py-1.5 rounded-full bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60 transition-colors cursor-pointer"
                                        >
                                            {chip}
                                        </button>
                                    ))}
                                </div>

                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        submitAnswer(input);
                                    }}
                                    className="flex items-center gap-2"
                                >
                                    <input
                                        type="text"
                                        value={input}
                                        onChange={(e) => setInput(e.target.value)}
                                        placeholder={isListening ? 'Listening... speak now' : currentQ.placeholder}
                                        className={`flex-1 min-w-0 px-3.5 py-2.5 rounded-xl text-sm bg-gray-50 dark:bg-gray-800 text-gray-900 dark:text-white border focus:outline-none focus:ring-2 ${
                                            isListening
                                                ? 'border-rose-400 focus:ring-rose-400'
                                                : 'border-gray-200 dark:border-gray-700 focus:ring-indigo-500'
                                        }`}
                                    />
                                    <button
                                        type="button"
                                        onClick={toggleMic}
                                        aria-label={isListening ? 'Stop listening' : 'Speak your answer'}
                                        title={isListening ? 'Listening... tap to stop' : 'Tap to speak your answer'}
                                        className={`p-2.5 rounded-xl transition-all cursor-pointer shrink-0 ${
                                            isListening
                                                ? 'bg-rose-500 text-white animate-pulse ring-2 ring-rose-300'
                                                : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/70 border border-indigo-200/70 dark:border-indigo-800/60'
                                        }`}
                                    >
                                        {isListening ? <MicOff size={17} /> : <Mic size={17} />}
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={!input.trim()}
                                        aria-label="Send answer"
                                        className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white transition-colors cursor-pointer shrink-0"
                                    >
                                        <Send size={17} />
                                    </button>
                                </form>

                                <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                        <span className="truncate">{currentQ.shortLabel}</span>
                                        <div className="flex items-center gap-0.5 bg-gray-100 dark:bg-gray-800 rounded-full p-0.5 shrink-0">
                                            {MIC_LANGS.map((l) => (
                                                <button
                                                    key={l.code}
                                                    type="button"
                                                    onClick={() => setMicLang(l.code)}
                                                    title={`Mic language: ${l.code}`}
                                                    className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold transition-colors cursor-pointer ${
                                                        micLang === l.code
                                                            ? 'bg-white dark:bg-gray-900 text-indigo-600 dark:text-indigo-300 shadow-sm'
                                                            : 'text-gray-500 dark:text-gray-400'
                                                    }`}
                                                >
                                                    {l.label}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-3 shrink-0">
                                        {answers.length > 0 && stepIndex < questions.length - 1 && (
                                            <button
                                                type="button"
                                                onClick={() => finalizeInterview(answers)}
                                                className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                                            >
                                                Finish early
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={handleSkip}
                                            className="hover:text-gray-800 dark:hover:text-gray-200 cursor-pointer"
                                        >
                                            Skip →
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}
                    </>
                )}

                {(phase === 'review' || phase === 'saving') && draftProfile && (
                    <>
                        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3 bg-slate-50/70 dark:bg-gray-950/50">
                            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                                <CheckCircle2 size={15} className="shrink-0" />
                                <span>
                                    Ready! Edit anything below before saving to your profile ({extractSource === 'ai' ? 'AI-structured' : 'Smart-structured'}).
                                </span>
                            </div>

                            <EditableGuruField
                                label="Profile Summary (shown in Matches)"
                                value={draftProfile.summary || ''}
                                multiline
                                onChange={(v) => setDraftProfile({ ...draftProfile, summary: v })}
                            />
                            <EditableGuruField
                                label="What Marriage Means"
                                value={draftProfile.marriageView || ''}
                                onChange={(v) => setDraftProfile({ ...draftProfile, marriageView: v })}
                            />
                            <EditableGuruField
                                label="How You Handle Disagreements"
                                value={draftProfile.conflictStyle || ''}
                                onChange={(v) => setDraftProfile({ ...draftProfile, conflictStyle: v })}
                            />
                            <EditableGuruField
                                label="Career & Family Priorities"
                                value={draftProfile.careerFamilyBalance || ''}
                                onChange={(v) => setDraftProfile({ ...draftProfile, careerFamilyBalance: v })}
                            />
                            <EditableGuruField
                                label="Expected Everyday Lifestyle"
                                value={draftProfile.lifestyle || ''}
                                onChange={(v) => setDraftProfile({ ...draftProfile, lifestyle: v })}
                            />
                            <EditableGuruField
                                label="Communication & Care Style"
                                value={draftProfile.communicationStyle || ''}
                                onChange={(v) => setDraftProfile({ ...draftProfile, communicationStyle: v })}
                            />

                            {Array.isArray(draftProfile.topValues) && draftProfile.topValues.length > 0 && (
                                <div className="bg-white dark:bg-gray-900 rounded-2xl p-3 border border-gray-200 dark:border-gray-800">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">Core Values</p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {draftProfile.topValues.map((v: string, i: number) => (
                                            <span key={i} className="px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60">
                                                {v}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {Array.isArray(draftProfile.dealbreakers) && draftProfile.dealbreakers.length > 0 && (
                                <div className="bg-white dark:bg-gray-900 rounded-2xl p-3 border border-gray-200 dark:border-gray-800">
                                    <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2">Dealbreakers</p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {draftProfile.dealbreakers.map((d: string, i: number) => (
                                            <span key={i} className="px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/60">
                                                {d}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="shrink-0 p-4 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-800 flex items-center justify-between gap-2.5">
                            <button
                                type="button"
                                onClick={handleRestart}
                                disabled={phase === 'saving'}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 text-xs font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer disabled:opacity-50"
                            >
                                <RotateCcw size={14} /> Redo
                            </button>
                            <button
                                type="button"
                                onClick={handleSave}
                                disabled={phase === 'saving'}
                                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 hover:opacity-95 text-white text-sm font-extrabold shadow-lg cursor-pointer disabled:opacity-50"
                            >
                                {phase === 'saving' ? (
                                    <><Loader2 size={16} className="animate-spin" /> Saving...</>
                                ) : (
                                    <><ShieldCheck size={16} /> Save Compatibility Profile <ArrowRight size={15} /></>
                                )}
                            </button>
                        </div>
                    </>
                )}
            </div>
        </div>,
        document.body
    );
}

function EditableGuruField({
    label,
    value,
    onChange,
    multiline = false,
}: {
    label: string;
    value: string;
    onChange: (val: string) => void;
    multiline?: boolean;
}) {
    return (
        <div className="bg-white dark:bg-gray-900 rounded-2xl p-3 border border-gray-200 dark:border-gray-800">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1">
                {label}
            </label>
            {multiline ? (
                <textarea
                    rows={2}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    className="w-full text-sm text-gray-800 dark:text-gray-100 bg-transparent focus:outline-none resize-none"
                />
            ) : (
                <input
                    type="text"
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    className="w-full text-sm text-gray-800 dark:text-gray-100 bg-transparent focus:outline-none"
                />
            )}
        </div>
    );
}

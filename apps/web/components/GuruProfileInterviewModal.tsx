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

export type GuruLangCode = 'en-IN' | 'hi-IN' | 'te-IN';

export interface GuruQuestionItem {
    id: string;
    shortLabel: string;
    question: string;
    placeholder: string;
    quickReplies: string[];
}

interface GuruLocalizedPack {
    opening: string;
    wrapUp: string;
    instantReactions: string[];
    questions: GuruQuestionItem[];
}

const VOICE_OPTIONS = [
    { id: 'Aoede', label: 'Aoede' },
    { id: 'Kore', label: 'Kore' },
    { id: 'Charon', label: 'Charon' },
] as const;

const MIC_LANGS: Array<{ code: GuruLangCode; label: string; name: string }> = [
    { code: 'en-IN', label: 'EN', name: 'English' },
    { code: 'hi-IN', label: 'हि', name: 'Hindi' },
    { code: 'te-IN', label: 'తె', name: 'Telugu' },
];

const LOCAL_PACKS: Record<GuruLangCode, GuruLocalizedPack> = {
    'en-IN': {
        opening: "Namaste! Instead of filling long profile forms, just talk with me for 90 seconds. I'll turn your answers into a structured Compatibility Profile so better matches can find you.",
        wrapUp: 'Thank you for sharing so openly! Creating your structured Compatibility Profile now.',
        instantReactions: [
            'That is genuinely thoughtful.',
            'I love how clear and grounded that is.',
            'Such a warm perspective.',
        ],
        questions: [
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
        ],
    },
    'hi-IN': {
        opening: 'नमस्ते! लंबे फॉर्म भरने की ज़रूरत नहीं — बस मुझसे 90 सेकंड बात करें। मैं आपके जवाबों से एक सुंदर कम्पैटिबिलिटी प्रोफ़ाइल बना दूँगा ताकि सही जीवनसाथी आपको आसानी से मिल सके।',
        wrapUp: 'दिल से साझा करने के लिए धन्यवाद! अब मैं आपकी कम्पैटिबिलिटी प्रोफ़ाइल तैयार कर रहा हूँ।',
        instantReactions: [
            'बहुत ही प्यारी और समझदारी भरी सोच है।',
            'आपकी यह स्पष्टता वाकई सराहनीय है।',
            'यह बहुत अच्छा नज़रिया है।',
        ],
        questions: [
            {
                id: 'marriage_meaning',
                shortLabel: 'विवाह का अर्थ',
                question: 'सबसे पहले, आपके लिए विवाह का असली मतलब क्या है?',
                placeholder: 'जैसे: भरोसे, सम्मान और दोस्ती पर आधारित जीवन भर का साथ...',
                quickReplies: [
                    'सबसे अच्छे दोस्त और बराबर के जीवनसाथी',
                    'प्यार, संस्कार और स्थिर परिवार बनाना',
                    'एक-दूसरे के साथ व्यक्तिगत व भावनात्मक विकास',
                    'हर सुख-दुख में वफादार साथ निभाना',
                ],
            },
            {
                id: 'conflict_style',
                shortLabel: 'मतभेद',
                question: 'हर जोड़े में कभी-कभी मतभेद होते हैं — आप इन्हें कैसे संभालते हैं?',
                placeholder: 'जैसे: शांत रहकर, सम्मान से बातचीत करके समाधान निकालना...',
                quickReplies: [
                    'शांत रहकर तुरंत बात करके सुलझाना',
                    'थोड़ा समय लेकर फिर प्यार से चर्चा करना',
                    'पहले सुनना और आपसी समझौता ढूँढना',
                    'साफ़ और ईमानदार बात करना, मन में न रखना',
                ],
            },
            {
                id: 'career_family',
                shortLabel: 'करियर और परिवार',
                question: 'अगले 5 वर्षों में आपकी करियर और परिवार से जुड़ी प्राथमिकताएँ क्या हैं?',
                placeholder: 'जैसे: दोनों के करियर को बराबर समर्थन और परिवार के साथ समय...',
                quickReplies: [
                    'दोनों के करियर को समर्थन और परिवार को प्राथमिकता',
                    'परिवार पहले और संतुलित कार्य-जीवन',
                    'करियर में तरक्की और आपसी प्रोत्साहन',
                    'माता-पिता से जुड़ाव और स्वस्थ सीमाएँ',
                ],
            },
            {
                id: 'lifestyle',
                shortLabel: 'जीवनशैली',
                question: 'आप अपने जीवनसाथी के साथ कैसी रोज़मर्रा की जीवनशैली चाहते हैं?',
                placeholder: 'जैसे: शांत शामें, घर का खाना, फिटनेस और वीकेंड ट्रिप...',
                quickReplies: [
                    'शांत घर, साथ खाना बनाना और सुकून भरी शामें',
                    'फिटनेस, अच्छी दिनचर्या और वीकेंड घूमना',
                    'परिवार, दोस्तों और मिलनसार सामाजिक जीवन',
                    'नई जगहें घूमना और नए अनुभव लेना',
                ],
            },
            {
                id: 'communication',
                shortLabel: 'संवाद',
                question: 'रिश्ते में आप अपना प्यार और अपनापन कैसे जताते हैं?',
                placeholder: 'जैसे: रोज़ बात करना, गहरी बातचीत और साथ समय बिताना...',
                quickReplies: [
                    'साथ समय बिताना और दिल से बातचीत',
                    'रोज़ हालचाल पूछना और हँसी-मज़ाक',
                    'छोटी-छोटी मदद और हमेशा साथ रहना',
                    'खुलकर स्नेह और एक-दूसरे की तारीफ़ करना',
                ],
            },
            {
                id: 'dealbreakers',
                shortLabel: 'मूल्य व शर्तें',
                question: 'आखिरी सवाल! आपके लिए सबसे ज़रूरी मूल्य क्या हैं — और क्या बिल्कुल स्वीकार नहीं?',
                placeholder: 'जैसे: ईमानदारी, सम्मान और दयालुता। झूठ या गुस्सा स्वीकार नहीं...',
                quickReplies: [
                    'ईमानदारी और सम्मान — झूठ या गुस्सा मंजूर नहीं',
                    'वफादारी और संवेदनशीलता — धूम्रपान मंजूर नहीं',
                    'बराबरी और खुली सोच — रोक-टोक मंजूर नहीं',
                    'परिवार का सम्मान और आर्थिक समझदारी',
                ],
            },
        ],
    },
    'te-IN': {
        opening: 'నమస్కారం! పెద్ద ఫారమ్‌లు నింపాల్సిన అవసరం లేదు — నాతో 90 సెకన్లు మాట్లాడండి. మీ సమాధానాలతో మీ కోసం అందమైన కంపాటిబిలిటీ ప్రొఫైల్ సిద్ధం చేస్తాను.',
        wrapUp: 'ఇంత మనసు విప్పి పంచుకున్నందుకు ధన్యవాదాలు! ఇప్పుడు మీ కంపాటిబిలిటీ ప్రొఫైల్ తయారు చేస్తున్నాను.',
        instantReactions: [
            'చాలా మంచి, పరిణతి గల ఆలోచన.',
            'మీ స్పష్టత నిజంగా అభినందనీయం.',
            'అది ఎంతో అందమైన దృక్పథం.',
        ],
        questions: [
            {
                id: 'marriage_meaning',
                shortLabel: 'వివాహ భావన',
                question: 'ముందుగా, మీ దృష్టిలో వివాహం అంటే నిజమైన అర్థం ఏమిటి?',
                placeholder: 'ఉదా: నమ్మకం, గౌరవం మరియు స్నేహంతో కూడిన జీవితకాల ప్రయాణం...',
                quickReplies: [
                    'మంచి స్నేహితులుగా, సమాన భాగస్వాములుగా కలిసి సాగడం',
                    'ప్రేమ, సంప్రదాయాలతో స్థిరమైన కుటుంబాన్ని నిర్మించుకోవడం',
                    'ఒకరికొకరు తోడుగా ఎదగడం',
                    'ప్రతి కష్టసుఖాల్లో నమ్మకంగా తోడుండడం',
                ],
            },
            {
                id: 'conflict_style',
                shortLabel: 'అభిప్రాయ భేదాలు',
                question: 'ఏ జంటకైనా చిన్న చిన్న అభిప్రాయ భేదాలు వస్తాయి — మీరు వాటిని ఎలా పరిష్కరిస్తారు?',
                placeholder: 'ఉదా: ప్రశాంతంగా ఉండి, పరస్పర గౌరవంతో మాట్లాడుకోవడం...',
                quickReplies: [
                    'ప్రశాంతంగా ఉండి వెంటనే మాట్లాడుకుంటాను',
                    'కొంచెం విరామం తీసుకుని శాంతంగా చర్చిస్తాను',
                    'ముందు విని ఇద్దరికీ అనుకూల పరిష్కారం చూస్తాను',
                    'నేరుగా నిజాయితీగా మాట్లాడతాను, మనసులో పెట్టుకోను',
                ],
            },
            {
                id: 'career_family',
                shortLabel: 'కెరీర్ & కుటుంబం',
                question: 'రాబోయే 5 ఏళ్లలో మీ కెరీర్ మరియు కుటుంబ ప్రాధాన్యతలు ఏమిటి?',
                placeholder: 'ఉదా: ఇద్దరి కెరీర్‌లకు మద్దతు, కుటుంబంతో నాణ్యమైన సమయం...',
                quickReplies: [
                    'ఇద్దరి కెరీర్‌లకు సమాన మద్దతు, కుటుంబానికి ప్రాధాన్యత',
                    'కుటుంబానికి మొదటి ప్రాధాన్యత, ప్రశాంతమైన వర్క్-లైఫ్ బ్యాలెన్స్',
                    'కెరీర్ ఎదుగుదలతో పరస్పర ప్రోత్సాహం',
                    'తల్లిదండ్రులతో మంచి అనుబంధం, ఆరోగ్యకరమైన సమతుల్యత',
                ],
            },
            {
                id: 'lifestyle',
                shortLabel: 'జీవనశైలి',
                question: 'మీ జీవిత భాగస్వామితో ఎలాంటి రోజువారీ జీవనశైలిని ఆశిస్తున్నారు?',
                placeholder: 'ఉదా: ప్రశాంతమైన సాయంత్రాలు, కలిసి వంట చేయడం, ఫిట్‌నెస్, ట్రావెల్...',
                quickReplies: [
                    'ప్రశాంతమైన ఇల్లు, కలిసి వంట చేయడం, హాయిగా గడపడం',
                    'ఫిట్‌నెస్, ఆరోగ్యకరమైన అలవాట్లు, వీకెండ్ ప్రయాణాలు',
                    'కుటుంబం, స్నేహితులతో ఉల్లాసమైన సామాజిక జీవితం',
                    'కొత్త ప్రదేశాలు చూడడం, కొత్త అనుభవాలు పంచుకోవడం',
                ],
            },
            {
                id: 'communication',
                shortLabel: 'కమ్యూనికేషన్',
                question: 'సంబంధంలో మీ ప్రేమను, శ్రద్ధను మీరు ఎలా వ్యక్తం చేస్తారు?',
                placeholder: 'ఉదా: రోజూ మాట్లాడుకోవడం, లోతైన సంభాషణలు, కలిసి సమయం గడపడం...',
                quickReplies: [
                    'నాణ్యమైన సమయం మరియు నిజాయితీగల సంభాషణలు',
                    'రోజూ పలకరించడం, సరదాగా మాట్లాడుకోవడం',
                    'చిన్న చిన్న సహాయాలు చేస్తూ ఎప్పుడూ తోడుండడం',
                    'ఓపెన్‌గా ప్రేమ చూపిస్తూ ప్రోత్సహించడం',
                ],
            },
            {
                id: 'dealbreakers',
                shortLabel: 'విలువలు & హద్దులు',
                question: 'చివరి ప్రశ్న! మీకు అత్యంత ముఖ్యమైన విలువలు ఏవి — ఏవి అస్సలు అంగీకరించరు?',
                placeholder: 'ఉదా: నిజాయితీ, గౌరవం, దయ. అబద్ధాలు లేదా కోపం అంగీకరించను...',
                quickReplies: [
                    'నిజాయితీ, గౌరవం — అబద్ధాలు లేదా కోపం వద్దు',
                    'నమ్మకం, దయ — ధూమపానం లేదా మద్యపానం వద్దు',
                    'సమాన గౌరవం, ఓపెన్ మైండ్ — నియంత్రణ వద్దు',
                    'కుటుంబ గౌరవం, ఆర్థిక క్రమశిక్షణ',
                ],
            },
        ],
    },
};

interface ChatBubble {
    id: number;
    role: 'guru' | 'user';
    text: string;
}

interface GuruProfileInterviewModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSaved?: (data: { guruCompatibility: any; traits?: any; aboutMe?: string }) => void;
}

export default function GuruProfileInterviewModal({
    isOpen,
    onClose,
    onSaved,
}: GuruProfileInterviewModalProps) {
    const toast = useToast();
    const [mounted, setMounted] = useState(false);
    const [lang, setLang] = useState<GuruLangCode>('en-IN');
    const [packs, setPacks] = useState<Record<GuruLangCode, GuruLocalizedPack>>(LOCAL_PACKS);
    const [stepIndex, setStepIndex] = useState(0);
    const [answers, setAnswers] = useState<Array<{ questionId: string; question: string; answer: string }>>([]);
    const [messages, setMessages] = useState<ChatBubble[]>([]);
    const [input, setInput] = useState('');
    const [phase, setPhase] = useState<'chat' | 'extracting' | 'review' | 'saving'>('chat');
    const [draftProfile, setDraftProfile] = useState<any | null>(null);
    const [draftTraits, setDraftTraits] = useState<any | null>(null);
    const [extractSource, setExtractSource] = useState<'ai' | 'fallback'>('ai');

    // Voice & Realism States
    const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
    const [selectedVoice, setSelectedVoice] = useState<string>('Aoede');
    const [autoListen, setAutoListen] = useState(false);
    const [isListening, setIsListening] = useState(false);
    const [isSpeaking, setIsSpeaking] = useState(false);
    const [isLoadingVoice, setIsLoadingVoice] = useState(false);
    const [autoplayBlocked, setAutoplayBlocked] = useState(false);
    const [voiceEngine, setVoiceEngine] = useState<'studio' | 'browser' | null>(null);

    const msgIdRef = useRef(1);
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const audioCacheRef = useRef<Map<string, string>>(new Map());
    const staticManifestRef = useRef<Record<string, string>>({});
    const manifestPromiseRef = useRef<Promise<Record<string, string>> | null>(null);
    const reactionIdxRef = useRef(0);
    const pendingSpeakTextRef = useRef<string>('');
    const speakSeqRef = useRef(0);
    const recognitionRef = useRef<any>(null);
    const transcriptRef = useRef<string>('');
    const autoSendTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const submitAnswerRef = useRef<(rawText: string) => void>(() => {});
    const autoListenRef = useRef(false);
    const phaseRef = useRef(phase);
    const langRef = useRef(lang);
    const endRef = useRef<HTMLDivElement>(null);

    autoListenRef.current = autoListen;
    phaseRef.current = phase;
    langRef.current = lang;

    const currentPack = packs[lang] || LOCAL_PACKS['en-IN'];
    const questions = currentPack.questions;

    useEffect(() => {
        setMounted(true);
        // Load pre-generated CDN MP3 manifest ($0 cost, <50ms playback, zero 429 rate limits!)
        if (!manifestPromiseRef.current) {
            manifestPromiseRef.current = fetch('/audio/guru/manifest.json')
                .then((r) => (r.ok ? r.json() : {}))
                .then((m: unknown) => {
                    if (m && typeof m === 'object' && !Array.isArray(m)) {
                        const typed = m as Record<string, string>;
                        staticManifestRef.current = typed;
                        return typed;
                    }
                    return {} as Record<string, string>;
                })
                .catch(() => ({} as Record<string, string>));
        }
        return () => {
            if (autoSendTimerRef.current) clearTimeout(autoSendTimerRef.current);
            audioCacheRef.current.forEach((url) => {
                try {
                    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
                } catch {}
            });
            audioCacheRef.current.clear();
        };
    }, []);

    const stopListening = useCallback(() => {
        if (autoSendTimerRef.current) {
            clearTimeout(autoSendTimerRef.current);
            autoSendTimerRef.current = null;
        }
        const rec = recognitionRef.current;
        if (rec) {
            try {
                rec.onresult = null;
                rec.onend = null;
                rec.onerror = null;
                rec.abort?.();
            } catch {}
            recognitionRef.current = null;
        }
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
            recognition.lang = langRef.current;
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
                const spoken = transcriptRef.current.trim();
                if (autoListenRef.current && phaseRef.current === 'chat' && spoken.split(/\s+/).length >= 2) {
                    autoSendTimerRef.current = setTimeout(() => {
                        if (phaseRef.current === 'chat' && transcriptRef.current.trim()) {
                            submitAnswerRef.current(transcriptRef.current.trim());
                            transcriptRef.current = '';
                        }
                    }, 450);
                }
            };
            recognitionRef.current = recognition;
            recognition.start();
        } catch {
            setIsListening(false);
            toast.error('Could not start microphone.');
        }
    }, [stopSpeaking, toast]);

    const toggleMic = () => {
        if (isListening) stopListening();
        else startMic();
    };

    const fetchAudioUrl = useCallback(async (text: string, voice: string, targetLang: GuruLangCode): Promise<string | null> => {
        const cleanText = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').replace(/\s+/g, ' ').trim();
        if (!cleanText) return null;
        const key = `${voice}::${targetLang}::${cleanText.toLowerCase()}`;
        if (Object.keys(staticManifestRef.current).length === 0 && manifestPromiseRef.current) {
            await manifestPromiseRef.current.catch(() => ({}));
        }
        const staticUrl = staticManifestRef.current[key];
        if (staticUrl) return staticUrl;
        const existing = audioCacheRef.current.get(key);
        if (existing) return existing;
        const blob = await api.ai.synthesizeGuruVoice(cleanText, voice, targetLang);
        if (!blob || blob.size < 200) return null;
        const url = URL.createObjectURL(blob);
        audioCacheRef.current.set(key, url);
        return url;
    }, []);

    const getCachedAudioUrl = useCallback((text: string, voice: string, targetLang: GuruLangCode): string | null => {
        const cleanText = text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').replace(/\s+/g, ' ').trim();
        if (!cleanText) return null;
        const key = `${voice}::${targetLang}::${cleanText.toLowerCase()}`;
        return staticManifestRef.current[key] || audioCacheRef.current.get(key) || null;
    }, []);

    const speakWithBrowserFallback = useCallback((text: string, seq: number, targetLang: GuruLangCode) => {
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
                voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
                voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2).toLowerCase())) ||
                voices.find((v) => /en-IN|en-US|en-GB/i.test(v.lang));
            if (preferred) utterance.voice = preferred;
            utterance.lang = targetLang;
            utterance.rate = 0.98;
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
                    setVoiceEngine('studio');
                    setIsSpeaking(true);
                    setAutoplayBlocked(false);
                }
            };
            audio.onended = () => resolve(speakSeqRef.current === seq ? 'ended' : 'aborted');
            audio.onerror = () => resolve(speakSeqRef.current === seq ? 'error' : 'aborted');
            audio.play().catch(() => resolve(speakSeqRef.current === seq ? 'blocked' : 'aborted'));
        });
    }, []);

    const playQueue = useCallback(async (texts: string[], voice: string, targetLang: GuruLangCode) => {
        if (!voiceOutputEnabled) return;
        stopSpeaking();
        const seq = speakSeqRef.current;
        setAutoplayBlocked(false);
        const fullText = texts.filter(Boolean).join(' ').trim();
        if (fullText) pendingSpeakTextRef.current = fullText;

        for (let i = 0; i < texts.length; i += 1) {
            if (speakSeqRef.current !== seq) return;
            const text = texts[i];
            if (!text) continue;
            let url = getCachedAudioUrl(text, voice, targetLang);
            if (!url) {
                setIsLoadingVoice(true);
                url = await fetchAudioUrl(text, voice, targetLang);
                if (speakSeqRef.current !== seq) return;
                setIsLoadingVoice(false);
            }
            if (!url) {
                speakWithBrowserFallback(text, seq, targetLang);
                return;
            }
            const result = await playSingleUrl(url, seq);
            if (result === 'aborted') return;
            if (result === 'blocked') {
                setIsSpeaking(false);
                setAutoplayBlocked(true);
                return;
            }
            if (result === 'error') {
                speakWithBrowserFallback(text, seq, targetLang);
                return;
            }
        }

        if (speakSeqRef.current === seq) {
            setIsSpeaking(false);
            if (autoListenRef.current && phaseRef.current === 'chat') {
                startMic();
            }
        }
    }, [voiceOutputEnabled, stopSpeaking, getCachedAudioUrl, fetchAudioUrl, playSingleUrl, speakWithBrowserFallback, startMic]);

    const speakText = useCallback(async (text: string, voiceOverride?: string, langOverride?: GuruLangCode) => {
        await playQueue([text], voiceOverride || selectedVoice, langOverride || langRef.current);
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
        const initPack = packs[lang] || LOCAL_PACKS['en-IN'];
        setStepIndex(0);
        setAnswers([]);
        setInput('');
        setPhase('chat');
        setDraftProfile(null);
        setDraftTraits(null);
        setAutoplayBlocked(false);

        setMessages([
            { id: msgIdRef.current++, role: 'guru', text: initPack.opening },
            { id: msgIdRef.current++, role: 'guru', text: initPack.questions[0].question },
        ]);

        // Speak Q1 immediately using real Gemini Studio HD voice
        setTimeout(() => {
            if (!cancelled) {
                playQueue([initPack.questions[0].question], selectedVoice, lang);
            }
        }, 60);

        api.ai.getGuruQuestions(lang)
            .then((res: any) => {
                if (!cancelled && res?.packs) {
                    setPacks(res.packs);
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

    // Prefetch ONLY the single next question to keep latency low without hitting TTS rate limits
    useEffect(() => {
        if (!isOpen || !voiceOutputEnabled) return;
        const pack = packs[lang] || LOCAL_PACKS['en-IN'];
        const q1 = pack.questions[stepIndex + 1];
        if (!q1?.question) return;
        const t = setTimeout(() => {
            fetchAudioUrl(q1.question, selectedVoice, lang).catch(() => {});
        }, 1200);
        return () => clearTimeout(t);
    }, [isOpen, stepIndex, lang, selectedVoice, voiceOutputEnabled, packs, fetchAudioUrl]);

    useEffect(() => {
        endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, phase]);

    const handleLanguageChange = (nextLang: GuruLangCode) => {
        if (nextLang === lang) return;
        stopListening();
        stopSpeaking();
        setLang(nextLang);
        const nextPack = packs[nextLang] || LOCAL_PACKS[nextLang];
        const q = nextPack.questions[stepIndex];
        if (q && phase === 'chat') {
            setMessages((prev) => [
                ...prev,
                { id: msgIdRef.current++, role: 'guru', text: q.question },
            ]);
            if (voiceOutputEnabled) {
                playQueue([q.question], selectedVoice, nextLang);
            }
        }
    };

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
        if (voiceOutputEnabled) {
            playQueue([currentPack.wrapUp], selectedVoice, lang);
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

        const activeLang = lang;
        const activePack = packs[activeLang] || LOCAL_PACKS[activeLang];
        const nextAnswers = [
            ...answers,
            { questionId: currentQ.id, question: currentQ.question, answer: text },
        ];
        setAnswers(nextAnswers);
        setInput('');

        const nextIdx = stepIndex + 1;
        if (nextIdx < activePack.questions.length) {
            const nextQuestion = activePack.questions[nextIdx].question;
            const instantAck = activePack.instantReactions[reactionIdxRef.current % activePack.instantReactions.length];
            reactionIdxRef.current += 1;

            const guruBubbleId = msgIdRef.current++;
            setMessages((prev) => [
                ...prev,
                { id: msgIdRef.current++, role: 'user', text },
                { id: guruBubbleId, role: 'guru', text: `${instantAck} ${nextQuestion}` },
            ]);
            setStepIndex(nextIdx);

            // ZERO-WAIT (<150ms!) voice playback: play instant ack only if cached, then 0ms prefetched Q(n+1) WAV (saves TTS quota!)
            if (voiceOutputEnabled) {
                const cachedAck = getCachedAudioUrl(instantAck, selectedVoice, activeLang);
                playQueue(cachedAck ? [instantAck, nextQuestion] : [nextQuestion], selectedVoice, activeLang);
            }

            // In parallel (non-blocking!): personalize the visible text bubble with a zero-thinking Gemini reply
            api.ai.getGuruWarmReply(currentQ.question, text, { lang: activeLang, includeAudio: false })
                .then((ackRes: any) => {
                    const smartAck = typeof ackRes?.ack === 'string' ? ackRes.ack.trim() : '';
                    if (smartAck) {
                        setMessages((prev) =>
                            prev.map((m) => (m.id === guruBubbleId ? { ...m, text: `${smartAck} ${nextQuestion}` } : m))
                        );
                    }
                })
                .catch(() => {});
        } else {
            setMessages((prev) => [
                ...prev,
                { id: msgIdRef.current++, role: 'user', text },
                { id: msgIdRef.current++, role: 'guru', text: activePack.wrapUp },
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
            const nextQ = questions[nextIdx].question;
            setMessages((prev) => [...prev, { id: msgIdRef.current++, role: 'guru', text: nextQ }]);
            setStepIndex(nextIdx);
            if (voiceOutputEnabled) {
                playQueue([nextQ], selectedVoice, lang);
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
        const q0 = currentPack.questions[0].question;
        setMessages([
            { id: msgIdRef.current++, role: 'guru', text: currentPack.opening },
            { id: msgIdRef.current++, role: 'guru', text: q0 },
        ]);
        if (voiceOutputEnabled) playQueue([q0], selectedVoice, lang);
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
                                        ? (voiceEngine === 'studio'
                                            ? `Neural HD (${selectedVoice})... tap to stop`
                                            : `Device Voice (${selectedVoice})...`)
                                        : isLoadingVoice
                                            ? 'Preparing Guru voice...'
                                            : isListening
                                                ? (autoListen ? 'Listening — pause to send...' : 'Listening to you...')
                                                : phase === 'review' || phase === 'saving'
                                                    ? 'Review & save your structured values profile'
                                                    : `Question ${Math.min(stepIndex + 1, questions.length)} of ${questions.length} • Fast AI Voice`}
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

                    {/* Voice, Language & Hands-Free Controls Bar */}
                    {phase === 'chat' && (
                        <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-white/15">
                            <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
                                {VOICE_OPTIONS.map((v) => (
                                    <button
                                        key={v.id}
                                        type="button"
                                        onClick={() => {
                                            setSelectedVoice(v.id);
                                            setVoiceOutputEnabled(true);
                                            const txt = currentQ?.question || messages[latestGuruIdx]?.text;
                                            if (txt) speakText(txt, v.id, lang);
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

                            <div className="flex items-center gap-1.5 shrink-0">
                                <div className="flex items-center gap-0.5 bg-white/15 rounded-full p-0.5" role="group" aria-label="Interview language">
                                    {MIC_LANGS.map((l) => (
                                        <button
                                            key={l.code}
                                            type="button"
                                            onClick={() => handleLanguageChange(l.code)}
                                            aria-label={`Switch interview language to ${l.name}`}
                                            aria-pressed={lang === l.code}
                                            title={`Language: ${l.name}`}
                                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
                                                lang === l.code
                                                    ? 'bg-white text-indigo-700 shadow-sm'
                                                    : 'text-white/90 hover:bg-white/20'
                                            }`}
                                        >
                                            {l.label}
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
                                    <span>{autoListen ? 'ON' : 'Auto'}</span>
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Step Progress Dots */}
                    <div className="flex items-center gap-1.5 mt-2.5">
                        {questions.map((q, i) => {
                            const done = i < stepIndex || phase === 'review' || phase === 'saving';
                            const active = i === stepIndex && phase === 'chat';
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
                {(phase === 'chat' || phase === 'extracting') && (
                    <>
                        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3 bg-slate-50/70 dark:bg-gray-950/50">
                            {messages.map((m, i) => (
                                <div key={m.id} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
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
                                        title={isListening ? 'Listening... tap to stop' : `Speak in ${lang}`}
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
                                    <span className="truncate">{currentQ.shortLabel}</span>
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

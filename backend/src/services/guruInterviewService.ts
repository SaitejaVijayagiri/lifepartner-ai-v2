import { callGeminiGenerate, isGeminiConfigured } from '../utils/geminiClient';

export interface GuruQuestion {
    id: 'marriage_meaning' | 'conflict_style' | 'career_family' | 'lifestyle' | 'communication' | 'dealbreakers';
    shortLabel: string;
    question: string;
    placeholder: string;
    quickReplies: string[];
}

export interface GuruInterviewAnswer {
    questionId: string;
    question?: string;
    answer: string;
}

export interface GuruCompatibilityProfile {
    marriageView: string;
    conflictStyle: string;
    careerFamilyBalance: string;
    lifestyle: string;
    communicationStyle: string;
    topValues: string[];
    dealbreakers: string[];
    summary: string;
    tags: {
        marriageTag: 'partnership' | 'family_first' | 'growth' | 'companionship';
        conflictTag: 'calm_talk' | 'cool_down' | 'compromise' | 'direct_honest';
        careerFamilyTag: 'dual_career' | 'family_centered' | 'balanced';
        lifestyleTag: 'homebody' | 'active_social' | 'travel_explore' | 'balanced';
    };
    completedAt: string;
}

export interface GuruTraits {
    openness: number;
    conscientiousness: number;
    extraversion: number;
    agreeableness: number;
    emotionalStability: number;
}

export const GURU_INTERVIEW_QUESTIONS: GuruQuestion[] = [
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

export type GuruLangCode = 'en-IN' | 'hi-IN' | 'te-IN';

export interface GuruLocalizedPack {
    opening: string;
    wrapUp: string;
    instantReactions: string[];
    questions: GuruQuestion[];
}

export const GURU_LOCALIZED_PACKS: Record<GuruLangCode, GuruLocalizedPack> = {
    'en-IN': {
        opening: "Namaste! Instead of filling long profile forms, just talk with me for 90 seconds. I'll turn your answers into a structured Compatibility Profile so better matches can find you.",
        wrapUp: 'Thank you for sharing so openly! Creating your structured Compatibility Profile now.',
        instantReactions: [
            'That is genuinely thoughtful.',
            'I love how clear and grounded that is.',
            'Such a warm perspective.',
        ],
        questions: GURU_INTERVIEW_QUESTIONS,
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

export function sanitizeGuruLang(raw?: unknown): GuruLangCode {
    if (raw === 'hi-IN' || raw === 'te-IN' || raw === 'en-IN') return raw;
    return 'en-IN';
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
    if (typeof val !== 'string') return fallback;
    const cleaned = val.replace(/\s+/g, ' ').trim();
    return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function clampList(val: unknown, maxItems: number, maxItemLen: number): string[] {
    if (!Array.isArray(val)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of val) {
        const cleaned = clampStr(item, maxItemLen);
        const key = cleaned.toLowerCase();
        if (cleaned && !seen.has(key)) {
            seen.add(key);
            out.push(cleaned);
        }
        if (out.length >= maxItems) break;
    }
    return out;
}

function clampScore(val: unknown, fallback: number): number {
    const num = Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.round(Math.max(0.2, Math.min(1.0, num)) * 100) / 100;
}

function inferMarriageTag(text: string): GuruCompatibilityProfile['tags']['marriageTag'] {
    const t = text.toLowerCase();
    if (/tradition|family|home|roots|parents|children/.test(t)) return 'family_first';
    if (/grow|evolve|ambiti|spiritual|learn|better version/.test(t)) return 'growth';
    if (/companion|high and low|side by side|loyal|peace/.test(t)) return 'companionship';
    return 'partnership';
}

function inferConflictTag(text: string): GuruCompatibilityProfile['tags']['conflictTag'] {
    const t = text.toLowerCase();
    if (/breather|space|cool|pause|later|calm down/.test(t)) return 'cool_down';
    if (/compromis|middle|meet halfway|listen first|understand/.test(t)) return 'compromise';
    if (/direct|honest|clear|straight|grudge/.test(t)) return 'direct_honest';
    return 'calm_talk';
}

function inferCareerFamilyTag(text: string): GuruCompatibilityProfile['tags']['careerFamilyTag'] {
    const t = text.toLowerCase();
    if (/dual|both career|equal career|support both|ambiti/.test(t)) return 'dual_career';
    if (/family first|home|parents first|traditional role/.test(t)) return 'family_centered';
    return 'balanced';
}

function inferLifestyleTag(text: string): GuruCompatibilityProfile['tags']['lifestyleTag'] {
    const t = text.toLowerCase();
    if (/travel|explor|adventure|trip|culture/.test(t)) return 'travel_explore';
    if (/social|party|friends|cafe|outgoing|gather/.test(t)) return 'active_social';
    if (/home|cozy|peaceful|cook|quiet|book|movie/.test(t)) return 'homebody';
    return 'balanced';
}

function extractValuesFromText(text: string): string[] {
    const lower = text.toLowerCase();
    const candidates: Array<[RegExp, string]> = [
        [/trust|honest|transparen/, 'Honesty & Trust'],
        [/respect/, 'Mutual Respect'],
        [/family|parent/, 'Family Values'],
        [/kind|compassion|empath|caring/, 'Kindness & Empathy'],
        [/loyal|commit|faithful/, 'Loyalty'],
        [/communicat|listen|open talk/, 'Open Communication'],
        [/career|ambiti|growth|goal/, 'Shared Growth'],
        [/equal|team|partner/, 'Equal Partnership'],
        [/financ|sav|stabil/, 'Financial Stability'],
        [/humou?r|laugh|fun/, 'Warmth & Humor'],
        [/health|fit|wellness/, 'Healthy Living'],
        [/spiritual|faith|peace/, 'Inner Peace'],
    ];
    const found: string[] = [];
    for (const [re, label] of candidates) {
        if (re.test(lower)) found.push(label);
        if (found.length >= 5) break;
    }
    return found.length >= 2 ? found : ['Mutual Respect', 'Honesty & Trust', 'Emotional Support'];
}

function extractDealbreakersFromText(text: string): string[] {
    const lower = text.toLowerCase();
    const candidates: Array<[RegExp, string]> = [
        [/dishonest|lie|lying|cheat|unfaith/, 'Dishonesty'],
        [/smok/, 'Smoking'],
        [/drink|alcohol/, 'Heavy Drinking'],
        [/anger|temper|aggress|abus|violent/, 'Anger Issues'],
        [/disrespect|rude|ego|arrogant/, 'Disrespect'],
        [/control|possess|jealous/, 'Controlling Behavior'],
        [/poor comm|silent treatment|ghost|avoid/, 'Poor Communication'],
        [/financ|spend|debt|gambl/, 'Financial Irresponsibility'],
    ];
    const found: string[] = [];
    for (const [re, label] of candidates) {
        if (re.test(lower)) found.push(label);
        if (found.length >= 4) break;
    }
    return found;
}

export function sanitizeGuruCompatibilityProfile(raw: any): GuruCompatibilityProfile {
    const marriageView = clampStr(raw?.marriageView, 220, 'Lifelong partnership built on trust, respect, and shared growth.');
    const conflictStyle = clampStr(raw?.conflictStyle, 220, 'Calm, honest conversation focused on understanding.');
    const careerFamilyBalance = clampStr(raw?.careerFamilyBalance, 220, 'Balancing personal ambition with supportive family life.');
    const lifestyle = clampStr(raw?.lifestyle, 220, 'Balanced, peaceful everyday routine with quality time together.');
    const communicationStyle = clampStr(raw?.communicationStyle, 220, 'Warm, open communication and consistent presence.');

    const topValues = clampList(raw?.topValues, 6, 40);
    const dealbreakers = clampList(raw?.dealbreakers, 5, 40);

    const summary = clampStr(
        raw?.summary,
        360,
        `Views marriage as ${marriageView.charAt(0).toLowerCase()}${marriageView.slice(1).replace(/\.$/, '')}. Handles disagreements through ${conflictStyle.charAt(0).toLowerCase()}${conflictStyle.slice(1).replace(/\.$/, '')}.`
    );

    const validMarriageTags = new Set(['partnership', 'family_first', 'growth', 'companionship']);
    const validConflictTags = new Set(['calm_talk', 'cool_down', 'compromise', 'direct_honest']);
    const validCareerTags = new Set(['dual_career', 'family_centered', 'balanced']);
    const validLifestyleTags = new Set(['homebody', 'active_social', 'travel_explore', 'balanced']);

    const rawTags = raw?.tags || {};
    return {
        marriageView,
        conflictStyle,
        careerFamilyBalance,
        lifestyle,
        communicationStyle,
        topValues: topValues.length > 0 ? topValues : extractValuesFromText(`${marriageView} ${careerFamilyBalance}`),
        dealbreakers,
        summary,
        tags: {
            marriageTag: validMarriageTags.has(rawTags.marriageTag) ? rawTags.marriageTag : inferMarriageTag(marriageView),
            conflictTag: validConflictTags.has(rawTags.conflictTag) ? rawTags.conflictTag : inferConflictTag(conflictStyle),
            careerFamilyTag: validCareerTags.has(rawTags.careerFamilyTag) ? rawTags.careerFamilyTag : inferCareerFamilyTag(careerFamilyBalance),
            lifestyleTag: validLifestyleTags.has(rawTags.lifestyleTag) ? rawTags.lifestyleTag : inferLifestyleTag(lifestyle),
        },
        completedAt: typeof raw?.completedAt === 'string' ? raw.completedAt : new Date().toISOString(),
    };
}

export function sanitizeGuruTraits(raw: any): GuruTraits {
    return {
        openness: clampScore(raw?.openness, 0.7),
        conscientiousness: clampScore(raw?.conscientiousness, 0.7),
        extraversion: clampScore(raw?.extraversion, 0.6),
        agreeableness: clampScore(raw?.agreeableness, 0.75),
        emotionalStability: clampScore(raw?.emotionalStability, 0.72),
    };
}

export function buildDeterministicGuruProfile(answers: GuruInterviewAnswer[]): {
    profile: GuruCompatibilityProfile;
    traits: GuruTraits;
    source: 'fallback';
} {
    const byId = new Map<string, string>();
    for (const a of answers) {
        if (a?.questionId && typeof a.answer === 'string' && a.answer.trim()) {
            byId.set(a.questionId, a.answer.trim());
        }
    }
    const allText = Array.from(byId.values()).join(' ');
    const lower = allText.toLowerCase();

    const marriage = byId.get('marriage_meaning') || 'An equal partnership rooted in trust and respect';
    const conflict = byId.get('conflict_style') || 'Staying calm and talking things through respectfully';
    const careerFamily = byId.get('career_family') || 'Balancing meaningful career growth with close family life';
    const lifestyle = byId.get('lifestyle') || 'A peaceful, balanced lifestyle with quality time together';
    const comm = byId.get('communication') || 'Open daily communication, warmth, and emotional presence';
    const dealText = byId.get('dealbreakers') || '';

    const values = extractValuesFromText(allText);
    const dealbreakers = extractDealbreakersFromText(dealText || allText);

    const summary = `Sees marriage as ${marriage.charAt(0).toLowerCase()}${marriage.slice(1).replace(/\.$/, '')}. Prioritizes ${values.slice(0, 3).join(', ').toLowerCase()}, and handles disagreements through ${conflict.charAt(0).toLowerCase()}${conflict.slice(1).replace(/\.$/, '')}.`;

    const profile = sanitizeGuruCompatibilityProfile({
        marriageView: marriage,
        conflictStyle: conflict,
        careerFamilyBalance: careerFamily,
        lifestyle,
        communicationStyle: comm,
        topValues: values,
        dealbreakers,
        summary,
        completedAt: new Date().toISOString(),
    });

    const traits = sanitizeGuruTraits({
        openness: /travel|explor|grow|culture|art|learn|new/.test(lower) ? 0.84 : 0.65,
        conscientiousness: /career|goal|plan|disciplin|financ|stabil|ambiti/.test(lower) ? 0.85 : 0.68,
        extraversion: /social|friends|party|outgoing|cafe|fun/.test(lower) ? 0.78 : /home|quiet|peace|cozy/.test(lower) ? 0.45 : 0.6,
        agreeableness: /kind|empath|listen|compromis|respect|support|family|warm/.test(lower) ? 0.88 : 0.7,
        emotionalStability: /calm|peace|patient|talk it out|breather|balanced/.test(lower) ? 0.86 : 0.68,
    });

    return { profile, traits, source: 'fallback' };
}

export async function extractGuruCompatibilityProfile(answers: GuruInterviewAnswer[]): Promise<{
    profile: GuruCompatibilityProfile;
    traits: GuruTraits;
    source: 'ai' | 'fallback';
}> {
    const cleanAnswers = answers
        .filter(a => a && typeof a.answer === 'string' && a.answer.trim().length > 0)
        .slice(0, 8)
        .map(a => {
            const q = GURU_INTERVIEW_QUESTIONS.find(item => item.id === a.questionId);
            return {
                questionId: a.questionId,
                question: q?.question || a.question || a.questionId,
                answer: a.answer.trim().slice(0, 600),
            };
        });

    if (cleanAnswers.length === 0) {
        return buildDeterministicGuruProfile([]);
    }

    if (isGeminiConfigured()) {
        const transcript = cleanAnswers
            .map((a, i) => `${i + 1}. Q: ${a.question}\n   A: ${a.answer}`)
            .join('\n');

        const prompt = `You are a warm, perceptive matrimony & relationship psychologist for LifePartner AI.
Convert this member's conversation answers into a crisp, flattering, realistic structured Compatibility Profile (in third person without pronouns like "he/she", e.g., "Seeks an equal partnership...").

Conversation:
${transcript}

Return STRICT JSON ONLY (no markdown fences) with these exact keys:
{
  "marriageView": "1 concise sentence (max 180 chars)",
  "conflictStyle": "1 concise sentence (max 180 chars)",
  "careerFamilyBalance": "1 concise sentence (max 180 chars)",
  "lifestyle": "1 concise sentence (max 180 chars)",
  "communicationStyle": "1 concise sentence (max 180 chars)",
  "topValues": ["3 to 5 short 2-3 word labels"],
  "dealbreakers": ["0 to 4 short 1-3 word labels extracted only if stated"],
  "summary": "2 warm sentences (max 300 chars) suitable for showing on their matchmaking profile",
  "tags": {
    "marriageTag": "partnership | family_first | growth | companionship",
    "conflictTag": "calm_talk | cool_down | compromise | direct_honest",
    "careerFamilyTag": "dual_career | family_centered | balanced",
    "lifestyleTag": "homebody | active_social | travel_explore | balanced"
  },
  "traits": {
    "openness": 0.2_to_1.0,
    "conscientiousness": 0.2_to_1.0,
    "extraversion": 0.2_to_1.0,
    "agreeableness": 0.2_to_1.0,
    "emotionalStability": 0.2_to_1.0
  }
}`;

        try {
            const res = await callGeminiGenerate({
                prompt,
                temperature: 0.4,
                maxOutputTokens: 1000,
                responseMimeType: 'application/json',
                timeoutMs: 12000,
                models: [process.env.GEMINI_MODEL || 'gemini-2.5-flash', 'gemini-2.5-flash'],
            });
            if (res.text) {
                const cleaned = res.text.replace(/```json/gi, '').replace(/```/g, '').trim();
                const parsed = JSON.parse(cleaned);
                return {
                    profile: sanitizeGuruCompatibilityProfile(parsed),
                    traits: sanitizeGuruTraits(parsed?.traits),
                    source: 'ai',
                };
            }
        } catch (err: any) {
            console.warn('[GuruInterview] AI extraction fell back to deterministic parser:', err?.message || err);
        }
    }

    return buildDeterministicGuruProfile(cleanAnswers);
}

/**
 * Computes explainable pairwise compatibility adjustments from two users' structured
 * AI Guru Compatibility Profiles (used by AIMatchEngine).
 */
export function computeGuruCompatibilityBoost(
    guruA?: GuruCompatibilityProfile | null,
    guruB?: GuruCompatibilityProfile | null
): {
    valuesBonus: number;
    personalityBonus: number;
    lifestyleBonus: number;
    reasons: string[];
    strengths: string[];
} {
    const reasons: string[] = [];
    const strengths: string[] = [];
    let valuesBonus = 0;
    let personalityBonus = 0;
    let lifestyleBonus = 0;

    if (!guruA || !guruB || !guruA.tags || !guruB.tags) {
        return { valuesBonus, personalityBonus, lifestyleBonus, reasons, strengths };
    }

    // 1. Marriage View Alignment
    if (guruA.tags.marriageTag && guruA.tags.marriageTag === guruB.tags.marriageTag) {
        valuesBonus += 8;
        reasons.push('💍 Shared Marriage Vision');
        strengths.push('Aligned on what marriage and lifelong commitment mean');
    } else {
        valuesBonus += 2;
    }

    // 2. Conflict Resolution Style Synergy
    const cA = guruA.tags.conflictTag;
    const cB = guruB.tags.conflictTag;
    if (cA && cB) {
        if (cA === cB) {
            personalityBonus += 8;
            reasons.push('🕊️ Matching Conflict Style');
            strengths.push(
                cA === 'cool_down'
                    ? 'Both respect taking a calm breather before discussing disagreements'
                    : 'Both prefer resolving disagreements calmly and constructively'
            );
        } else if (
            (cA === 'calm_talk' && cB === 'compromise') ||
            (cA === 'compromise' && cB === 'calm_talk') ||
            (cA === 'calm_talk' && cB === 'direct_honest') ||
            (cA === 'direct_honest' && cB === 'calm_talk')
        ) {
            personalityBonus += 5;
            strengths.push('Complementary, healthy communication during disagreements');
        }
    }

    // 3. Career & Family Balance Alignment
    if (guruA.tags.careerFamilyTag && guruA.tags.careerFamilyTag === guruB.tags.careerFamilyTag) {
        valuesBonus += 7;
        reasons.push('⚖️ Aligned Career & Family Goals');
        strengths.push(
            guruA.tags.careerFamilyTag === 'dual_career'
                ? 'Both strongly support dual-career growth alongside family'
                : 'Shared priorities between family warmth and career stability'
        );
    }

    // 4. Lifestyle Alignment
    if (guruA.tags.lifestyleTag && guruA.tags.lifestyleTag === guruB.tags.lifestyleTag) {
        lifestyleBonus += 8;
        reasons.push('🏡 Compatible Everyday Lifestyle');
        strengths.push('Natural fit in day-to-day pace, routines, and downtime');
    }

    // 5. Shared Top Values
    const valsA = Array.isArray(guruA.topValues) ? guruA.topValues.map(v => v.toLowerCase().trim()) : [];
    const valsBSet = new Set(Array.isArray(guruB.topValues) ? guruB.topValues.map(v => v.toLowerCase().trim()) : []);
    const sharedVals = valsA.filter(v => valsBSet.has(v));
    if (sharedVals.length > 0) {
        valuesBonus += Math.min(9, sharedVals.length * 4);
        const pretty = sharedVals.slice(0, 2).map(v => v.replace(/\b\w/g, c => c.toUpperCase()));
        strengths.push(`Shared core values: ${pretty.join(' & ')}`);
    }

    return { valuesBonus, personalityBonus, lifestyleBonus, reasons, strengths };
}

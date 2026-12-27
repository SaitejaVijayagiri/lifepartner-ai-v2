import express from 'express';
import rateLimit from 'express-rate-limit';
import { prisma } from '../prisma';
import { createRedisRateLimitStore } from '../services/redisClient';
import { authenticateToken } from '../middleware/auth';
import { getIO } from '../socket';
import axios from 'axios';
import { guruResponse, FALLBACK_RESPONSES, personalize, pickRandom } from '../services/guruEngine';
import { AIMatchEngine } from '../services/aiMatchEngine';
import { callGeminiGenerate, isGeminiConfigured } from '../utils/geminiClient';
import { trackFeatureActivity } from '../services/featureAnalytics';
import {
    GURU_INTERVIEW_QUESTIONS,
    GURU_LOCALIZED_PACKS,
    sanitizeGuruLang,
    extractGuruCompatibilityProfile,
    sanitizeGuruCompatibilityProfile,
    sanitizeGuruTraits,
} from '../services/guruInterviewService';
import {
    synthesizeGuruSpeech,
    generateWarmGuruAck,
} from '../services/guruTtsService';

const router = express.Router();

const aiChatLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    keyGenerator: (req: any) => req.user?.userId || req.ip || 'anon',
    store: createRedisRateLimitStore('lp:rl:ai:'),
    passOnStoreError: true,
    standardHeaders: true,
    legacyHeaders: false,
    validate: false,
    message: { error: 'Too many AI requests. Please wait a minute and try again.' },
});

const guruTtsLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    keyGenerator: (req: any) => req.user?.userId || req.ip || 'anon',
    store: createRedisRateLimitStore('lp:rl:guru-tts:'),
    passOnStoreError: true,
    standardHeaders: true,
    legacyHeaders: false,
    validate: false,
    message: { error: 'Voice requests briefly throttled. Please try again in a few seconds.' },
});

// Curated Icebreaker Library (Simulating AI for Reliability/Speed)
const ICEBREAKERS = {
    travel: [
        "I see you like traveling! What's the one place you'd love to go back to?",
        "If you could teleport anywhere right now, where would you go?",
        "Beach vacation or Mountain trek? The debate ends today."
    ],
    food: [
        "I noticed you're a foodie. What's the best dish you've ever had?",
        "If you had to eat one cuisine for the rest of your life, what would it be?",
        "Pineapple on pizza: Yes or Illegal?"
    ],
    movies: [
        "What's a movie you can watch a hundred times without getting bored?",
        "If they made a movie about your life, who would play you?",
        "Netflix and chill or Cinema popcorn?"
    ],
    music: [
        "What's the last song you listened to on repeat?",
        "What's your go-to playlist for a long drive or a chill evening?",
        "Concerts or Headphones?"
    ],
    default: [
        "Hi! Your profile vibe is awesome. How's your week going?",
        "I'm bad at starting conversations, but I really wanted to say hi.",
        "Quick question: What's the highlight of your day so far?",
        "I bet you have a great story behind that profile picture."
    ]
};

// POST /ai/icebreaker
router.post('/icebreaker', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const { targetUserId } = req.body;

        if (!targetUserId) {
            return res.status(400).json({ error: "Missing targetUserId" });
        }

        // Check block status before disclosing profile context in icebreakers
        const block = await prisma.blocks.findFirst({
            where: {
                OR: [
                    { blocker_id: userId, blocked_id: targetUserId },
                    { blocker_id: targetUserId, blocked_id: userId }
                ]
            }
        });
        if (block) {
            return res.status(403).json({ error: "Cannot generate icebreaker for this user" });
        }

        // 1. Fetch Target User's Profile & Caller Info
        const [target, caller] = await Promise.all([
            prisma.users.findUnique({
                where: { id: targetUserId },
                select: {
                    full_name: true,
                    city: true,
                    state: true,
                    location_name: true,
                    age: true,
                    gender: true,
                    is_banned: true,
                    is_deactivated: true,
                    deactivated_until: true,
                    profiles: {
                        select: { metadata: true }
                    }
                }
            }),
            prisma.users.findUnique({
                where: { id: userId },
                select: {
                    full_name: true,
                    profiles: {
                        select: { metadata: true }
                    }
                }
            })
        ]);

        const isDeactivatedActive = target?.is_deactivated && (!target.deactivated_until || new Date(target.deactivated_until) > new Date());
        if (!target || target.is_banned || isDeactivatedActive) {
            return res.status(404).json({ error: "User not found" });
        }

        const targetName = target.full_name || 'there';
        const firstName = targetName.trim().split(' ')[0];
        const meta = (target.profiles?.metadata as any) || {};
        const interests = (meta.interests || meta.hobbies || []) as string[];
        const profession = meta.career?.profession || '';
        const city = meta.location?.city || target.city || target.location_name || '';
        const diet = meta.lifestyle?.diet || '';
        const motherTongue = meta.motherTongue || '';

        // Generate high-converting personalized suggestions
        const candidates: string[] = [];

        // 1. Location / City Hook
        if (city && city !== 'Unknown' && city !== 'null' && city !== 'India') {
            candidates.push(`I see you're based in ${city}! What's your absolute favorite place to hang out there? 🌆`);
        }

        // 2. Career Hook
        if (profession && profession !== 'Member' && profession !== 'Other') {
            candidates.push(`Being a ${profession} sounds fascinating! What got you inspired to take up this field? 💼`);
        }

        // 3. Hobbies & Interests Hook
        if (interests.length > 0) {
            const h = interests[0];
            candidates.push(`I noticed you enjoy ${h.toLowerCase()}! How do you like to spend your free weekends? ✨`);
        }

        // 4. Cultural / Diet Hook
        if (diet && (diet.toLowerCase().includes('veg') || diet.toLowerCase().includes('food'))) {
            candidates.push(`Fellow foodie! What is your go-to comfort food on a cozy Sunday? 🍲`);
        }

        // 5. Lighthearted & Fun Starters
        candidates.push(`Hi ${firstName}! Loved your profile vibe. What's the highlight of your week so far? 😊`);
        candidates.push(`Quick question ${firstName}: What's one passion or hobby not listed on your profile that you love talking about? 🌸`);
        candidates.push(`Hey ${firstName}! Great to connect. Are you more of a spontaneous weekend explorer or chill coffee person? ☕`);

        // Try AI-generated respectful personalized icebreakers first (outside test runner)
        let finalSuggestions: string[] | null = null;
        if (isGeminiConfigured() && !process.env.JEST_WORKER_ID) {
            try {
                const callerMeta = (caller?.profiles?.metadata as any) || {};
                const aiRes = await callGeminiGenerate({
                    systemInstruction: 'You write warm, respectful, thoughtful first messages for a serious matrimony & relationship platform. Never sound cheesy, creepy, or invasive.',
                    prompt: `Write 3 short, specific conversation starters for ${caller?.full_name?.split(' ')[0] || 'me'} to message ${firstName}.
Target context: city=${city || 'unknown'}, profession=${profession || 'unknown'}, interests=${interests.join(', ') || 'none listed'}, diet=${diet || 'unknown'}.
Caller interests: ${(callerMeta.interests || []).join(', ') || 'none listed'}.
Return JSON ONLY: { "suggestions": ["msg1", "msg2", "msg3"] }`,
                    temperature: 0.8,
                    maxOutputTokens: 320,
                    responseMimeType: 'application/json',
                    responseSchema: {
                        type: 'OBJECT',
                        properties: {
                            suggestions: { type: 'ARRAY', items: { type: 'STRING' } }
                        },
                        required: ['suggestions']
                    },
                    timeoutMs: 4500
                });
                if (aiRes.text) {
                    const parsed = JSON.parse(aiRes.text);
                    if (Array.isArray(parsed?.suggestions) && parsed.suggestions.length > 0) {
                        finalSuggestions = parsed.suggestions.slice(0, 3).map((s: any) => String(s));
                    }
                }
            } catch {}
        }

        if (!finalSuggestions) {
            // Shuffle and pick top 3 curated fallbacks
            const shuffled = candidates.sort(() => 0.5 - Math.random());
            finalSuggestions = shuffled.slice(0, 3);
        }

        trackFeatureActivity('love_guru', { userId, req, action: 'icebreaker', throttleMs: 10_000 }).catch(() => {});
        res.json({
            suggestions: finalSuggestions,
            targetName: firstName,
            context: `Personalized for ${firstName}`
        });

    } catch (error) {
        console.error("AI Icebreaker Error:", error);
        res.status(500).json({ error: "Failed to generate magic" });
    }
});

// POST /ai/chat — The Love Guru Chatbot (Tier 1: Expert System → Tier 2: Gemini AI)
router.post('/chat', authenticateToken, aiChatLimiter, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const { message: rawMessage, history: rawHistory } = req.body;

        if (!rawMessage || typeof rawMessage !== 'string' || !rawMessage.trim()) {
            return res.status(400).json({ error: "Message is required" });
        }
        const message = rawMessage.trim().slice(0, 2000);
        const history = Array.isArray(rawHistory)
            ? rawHistory.slice(-12).map((h: any) => ({
                role: h?.role === 'user' ? 'user' : 'model',
                content: String(h?.content || '').slice(0, 1000),
            }))
            : [];

        // Fetch user data for personalization
        const user = await prisma.users.findUnique({
            where: { id: userId },
            select: { full_name: true, age: true, gender: true }
        });

        const name = user?.full_name?.split(' ')[0] || 'friend';
        console.log(`[AI Guru] Message: "${message.substring(0, 40)}..." for user: ${name}`);

        // TIER 1: Expert system — handles relationship/matrimony queries instantly (free, no API)
        let reply = guruResponse(message, name, history || []);

        // TIER 2: Gemini AI — fires only when the expert system doesn't match
        if (!reply && isGeminiConfigured()) {
            try {
                const systemPrompt = `You are "Guru", a warm and wise relationship and matrimony coach on the LifePartner AI platform. Your role is to help Indian users navigate dating, marriage, and relationships with cultural sensitivity. The user's name is ${name}. Keep responses concise (2-3 sentences), conversational, and encouraging. Never give medical/legal advice.`;

                // Build conversation history for Gemini
                const geminiHistory = (history || []).slice(-6).map((h: any) => ({
                    role: (h.role === 'user' ? 'user' : 'model') as 'user' | 'model',
                    parts: [{ text: h.content }]
                }));

                const geminiRes = await callGeminiGenerate({
                    systemInstruction: systemPrompt,
                    contents: [
                        ...geminiHistory,
                        { role: 'user', parts: [{ text: message }] }
                    ],
                    maxOutputTokens: 1500,
                    temperature: 0.8,
                    timeoutMs: 8000
                });

                if (geminiRes.text) {
                    reply = geminiRes.text;
                    console.log(`[AI Guru] Answered via Gemini (${geminiRes.modelUsed}).`);
                }
            } catch (geminiErr: any) {
                console.warn(`[AI Guru] Gemini fallback failed: ${geminiErr.message}`);
            }
        }

        // TIER 3: Hard-coded fallback (always works, no API needed)
        if (!reply) {
            console.log(`[AI Guru] Answered via absolute fallback.`);
            reply = personalize(pickRandom(FALLBACK_RESPONSES), name);
        }

        trackFeatureActivity('love_guru', { userId, req, action: 'love_guru_chat', throttleMs: 10_000 }).catch(() => {});
        res.json({ reply });

    } catch (error: any) {
        console.error("AI Guru Error:", error?.message || error);
        res.status(500).json({
            error: "Guru is meditating. Please try again in a moment.",
        });
    }
});

// POST /ai/profile-roast — The Love Guru Roast & Polish
router.post('/profile-roast', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;

        // Fetch entire profile
        const user = await prisma.users.findUnique({
            where: { id: userId },
            include: { profiles: true }
        });

        if (!user || !user.profiles) {
            return res.status(404).json({ error: "Profile not found" });
        }

        const meta = (user.profiles.metadata as any) || {};

        // Extract key elements for Gemini to roast
        const analysisData = {
            name: user.full_name,
            age: user.age,
            gender: user.gender,
            bio: user.profiles.raw_prompt || meta.bio,
            expectations: meta.expectations || meta.partnerPreferences,
            photos_count: (meta.photos || []).length,
            career: meta.career,
            hobbies: meta.interests || []
        };

        if (!process.env.GEMINI_API_KEY && !process.env.NVIDIA_API_KEY) {
            return res.status(500).json({ error: "Guru's crystal ball (AI) is currently unplugged." });
        }

        const systemPrompt = `You are the "Love Guru" on a matrimonial/dating app. Your job is to analyze the user's profile JSON and provide a humorous, slightly sassy, but highly constructive "Roast and Polish".
Tone: Funny, sharp, but ultimately helpful and culturally sensitive for Indian users.
Output strict JSON with EXACTLY these keys and types — no deviations:
{
  "roast": "string — A 2-3 sentence humorous critique of their profile (e.g. lack of photos, boring bio, contradictory expectations).",
  "score": 7,
  "tips": [
    "string — Tip 1 (Actionable, e.g. Add a picture of you smiling, not just with sunglasses.)",
    "string — Tip 2",
    "string — Tip 3"
  ]
}

IMPORTANT: 'score' MUST be a plain integer (e.g. 6), NOT a string. Do NOT wrap in quotes.
DO NOT use markdown wrappers like \`\`\`json around the output. Only return raw JSON.`;

        // ─── TIER 1: Try Gemini (gemini-4-hydrogen -> gemini-2.5-flash) ─────
        let roastText: string | null = null;

        if (isGeminiConfigured()) {
            try {
                const geminiRes = await callGeminiGenerate({
                    systemInstruction: systemPrompt,
                    prompt: JSON.stringify(analysisData),
                    maxOutputTokens: 2000,
                    temperature: 0.9,
                    timeoutMs: 12000
                });

                if (geminiRes.text) {
                    roastText = geminiRes.text;
                    console.log(`[profile-roast] Answered via Gemini (${geminiRes.modelUsed}) ✅`);
                } else {
                    console.warn('[profile-roast] Gemini unavailable — falling back to NVIDIA Gemma');
                }
            } catch (geminiErr: any) {
                console.warn(`[profile-roast] Gemini failed: ${geminiErr.message} — falling back to NVIDIA Gemma`);
            }
        }

        // ─── TIER 2: NVIDIA Gemma-4-31B Fallback ─────────────────────────────
        let nvidiaDebugInfo = '';
        if (!roastText && process.env.NVIDIA_API_KEY) {
            try {
                console.log('[profile-roast] Trying NVIDIA Gemma-4-31B fallback via Axios...');
                const nvidiaResponse = await axios.post(
                    'https://integrate.api.nvidia.com/v1/chat/completions',
                    {
                        model: 'google/gemma-4-31b-it',
                        messages: [
                            { role: 'system', content: systemPrompt },
                            { role: 'user', content: JSON.stringify(analysisData) }
                        ],
                        max_tokens: 600,
                        temperature: 0.9,
                        stream: false
                    },
                    {
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${process.env.NVIDIA_API_KEY}`
                        },
                        timeout: 20000 // 20 seconds timeout
                    }
                );

                const text = nvidiaResponse.data?.choices?.[0]?.message?.content;
                if (text) {
                    roastText = text;
                    console.log('[profile-roast] Answered via NVIDIA Gemma-4 ✅');
                } else {
                    nvidiaDebugInfo = 'NVIDIA API returned OK but no text in choices';
                    console.error('[profile-roast]', nvidiaDebugInfo);
                }
            } catch (nvidiaErr: any) {
                if (nvidiaErr.response) {
                    nvidiaDebugInfo = `NVIDIA API returned ${nvidiaErr.response.status}: ${JSON.stringify(nvidiaErr.response.data).substring(0, 100)}`;
                } else {
                    nvidiaDebugInfo = `NVIDIA Network Error (Axios): ${nvidiaErr.message}`;
                }
                console.error('[profile-roast]', nvidiaDebugInfo);
            }
        } else if (!roastText && !process.env.NVIDIA_API_KEY) {
             nvidiaDebugInfo = 'NVIDIA_API_KEY is missing from environment variables';
        }

        if (!roastText) {
            return res.status(503).json({ error: 'AI service is temporarily unavailable. Please try again shortly.' });
        }

        // Parse and normalize the result from whichever AI responded
        const cleanedText = roastText.replace(/```json/g, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(cleanedText);

        // Normalize: ensure score is always a number, never a string
        const result = {
            ...parsed,
            score: typeof parsed.score === 'string' ? parseInt(parsed.score, 10) || 5 : (parsed.score || 5)
        };

        trackFeatureActivity('love_guru', { userId, req, action: 'profile_roast', throttleMs: 10_000 }).catch(() => {});
        res.json(result);

    } catch (error: any) {
        console.error("AI Roast Error:", error?.message || error);
        res.status(500).json({ error: "Guru is meditating. Please try again later." });
    }
});

// POST /ai/compatibility — Cosmic Compatibility Report
router.post('/compatibility', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const { targetUserId } = req.body;

        if (!targetUserId) {
            return res.status(400).json({ error: "Missing targetUserId" });
        }

        // Security: respect blocks before generating compatibility report
        const isBlocked = await prisma.blocks.findFirst({
            where: {
                OR: [
                    { blocker_id: userId, blocked_id: targetUserId },
                    { blocker_id: targetUserId, blocked_id: userId },
                ],
            },
            select: { blocker_id: true },
        });
        if (isBlocked) {
            return res.status(403).json({ error: "Cannot generate compatibility report for this user" });
        }

        // Fetch both users
        const [userA, userB] = await Promise.all([
            prisma.users.findUnique({ where: { id: userId }, include: { profiles: true } }),
            prisma.users.findUnique({ where: { id: targetUserId }, include: { profiles: true } })
        ]);

        if (!userA || !userB || userB.is_banned || userB.is_deactivated || !userA.profiles || !userB.profiles) {
            return res.status(404).json({ error: "User or profile not found" });
        }

        const metaA = (userA.profiles.metadata as any) || {};
        const metaB = (userB.profiles.metadata as any) || {};

        const dataA = {
            name: userA.full_name,
            gender: userA.gender,
            zodiac: metaA.horoscope?.zodiacSign || 'Unknown',
            nakshatra: metaA.horoscope?.nakshatra || 'Unknown',
            hobbies: metaA.interests || []
        };

        const dataB = {
            name: userB.full_name,
            gender: userB.gender,
            zodiac: metaB.horoscope?.zodiacSign || 'Unknown',
            nakshatra: metaB.horoscope?.nakshatra || 'Unknown',
            hobbies: metaB.interests || []
        };

        const systemPrompt = `You are a premium Vedic Astrologer and Matchmaker on LifePartner AI.
Analyze the compatibility between these two people based on their Zodiac signs, Nakshatras, and hobbies.
If Zodiac is unknown, focus heavily on their shared or opposing hobbies/traits.
Output STRICT JSON exactly like this:
{
  "score": 85,
  "strengths": ["string - A cosmic or personality strength", "string - Another strength"],
  "challenges": ["string - A potential friction point", "string - How they can overcome it"],
  "verdict": "string - A fun, engaging 2-sentence summary of their potential as a couple."
}
IMPORTANT: 'score' MUST be an integer between 0 and 100. DO NOT use markdown wrappers like \`\`\`json.`;

        let compatibilityText: string | null = null;

        // ─── TIER 1: Gemini ────────────────────────────────────────
        if (isGeminiConfigured()) {
            try {
                const geminiRes = await callGeminiGenerate({
                    systemInstruction: systemPrompt,
                    prompt: JSON.stringify({ Person1: dataA, Person2: dataB }),
                    maxOutputTokens: 2000,
                    temperature: 0.8,
                    timeoutMs: 10000
                });
                if (geminiRes.text) {
                    compatibilityText = geminiRes.text;
                    console.log(`[compatibility] Answered via Gemini (${geminiRes.modelUsed}) ✅`);
                }
            } catch (err: any) {
                console.warn(`[compatibility] Gemini failed: ${err.message}`);
            }
        }

        // ─── TIER 2: NVIDIA Gemma Fallback ─────────────────────────────
        if (!compatibilityText && process.env.NVIDIA_API_KEY) {
            try {
                const nvidiaResponse = await axios.post(
                    'https://integrate.api.nvidia.com/v1/chat/completions',
                    {
                        model: 'google/gemma-4-31b-it',
                        messages: [
                            { role: 'system', content: systemPrompt },
                            { role: 'user', content: JSON.stringify({ Person1: dataA, Person2: dataB }) }
                        ],
                        max_tokens: 600,
                        temperature: 0.8,
                        stream: false
                    },
                    { headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${process.env.NVIDIA_API_KEY}` }, timeout: 15000 }
                );
                const text = nvidiaResponse.data?.choices?.[0]?.message?.content;
                if (text) {
                    compatibilityText = text;
                    console.log('[compatibility] Answered via NVIDIA ✅');
                }
            } catch (err: any) {
                console.warn(`[compatibility] NVIDIA failed: ${err.message}`);
            }
        }

        // Compute grounded multi-dimensional AI match metrics
        const engineAnalysis = AIMatchEngine.computeMatch(userA, userB);

        if (!compatibilityText) {
             trackFeatureActivity('ai_spotlight', { userId, req, action: 'compatibility_analysis', throttleMs: 30_000 }).catch(() => {});
             return res.json({
                 score: engineAnalysis.score,
                 dimensions: engineAnalysis.dimensions,
                 strengths: engineAnalysis.strengths,
                 challenges: [
                     engineAnalysis.growthTip,
                     "Align on communication styles and daily routines as you get to know each other."
                 ],
                 verdict: `You and ${(userB.full_name || 'your match').split(' ')[0]} share a ${engineAnalysis.score}% overall alignment with exceptional ${engineAnalysis.reasons[0] || 'harmony'}.`,
                 icebreaker: engineAnalysis.icebreaker
             });
        }

        const cleanedText = compatibilityText.replace(/```json/g, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(cleanedText);
        
        trackFeatureActivity('ai_spotlight', { userId, req, action: 'compatibility_analysis', throttleMs: 30_000 }).catch(() => {});
        res.json({
            ...parsed,
            score: typeof parsed.score === 'string' ? parseInt(parsed.score, 10) || engineAnalysis.score : (parsed.score || engineAnalysis.score),
            dimensions: engineAnalysis.dimensions,
            icebreaker: engineAnalysis.icebreaker,
            strengths: Array.isArray(parsed.strengths) && parsed.strengths.length > 0 ? parsed.strengths : engineAnalysis.strengths,
            challenges: Array.isArray(parsed.challenges) && parsed.challenges.length > 0 ? parsed.challenges : [engineAnalysis.growthTip]
        });

    } catch (error: any) {
        console.error("AI Compatibility Error:", error);
        res.status(500).json({ error: "Stars are currently misaligned. Try again later." });
    }
});

// POST /ai/report - Flag an AI Guru response for moderation review
router.post('/report', authenticateToken, async (req: any, res) => {
    try {
        const reporterId = req.user.userId;
        const { content, reason, details } = req.body || {};

        if (!content && !reason) {
            return res.status(400).json({ error: "Report content or reason is required" });
        }

        const sanitizedContent = typeof content === 'string' ? content.slice(0, 1500) : '';
        const reportDetails = details
            ? `${details}${sanitizedContent ? ` | AI Output: ${sanitizedContent}` : ''}`
            : sanitizedContent;

        const report = await prisma.reports.create({
            data: {
                reporter_id: reporterId,
                reported_id: null,
                reason: reason || 'Inappropriate AI Content',
                details: reportDetails
            }
        });

        try {
            const io = getIO();
            io.to('admins').emit('admin:newReport', {
                id: report.id,
                reason: report.reason,
                reporterId,
                created_at: new Date()
            });
        } catch (_) {}

        res.status(201).json({
            message: "AI response flagged for safety review",
            reportId: report.id
        });
    } catch (error: any) {
        console.error("AI Report Error:", error);
        res.status(500).json({ error: "Failed to submit AI content report" });
    }
});

// ── AI Guru Conversational Compatibility Interview ──────────────────────────
// GET /ai/guru-interview/questions?lang=en-IN|hi-IN|te-IN
router.get('/guru-interview/questions', authenticateToken, (req, res) => {
    const lang = sanitizeGuruLang(req.query?.lang);
    const pack = GURU_LOCALIZED_PACKS[lang];
    res.json({
        lang,
        opening: pack.opening,
        wrapUp: pack.wrapUp,
        instantReactions: pack.instantReactions,
        questions: pack.questions,
        packs: GURU_LOCALIZED_PACKS,
    });
});

// POST /ai/guru-interview/reply — warm, human 1-sentence acknowledgment in chosen language (+ optional inline WAV)
router.post('/guru-interview/reply', authenticateToken, aiChatLimiter, async (req: any, res) => {
    try {
        const question = typeof req.body?.question === 'string' ? req.body.question : '';
        const answer = typeof req.body?.answer === 'string' ? req.body.answer : '';
        const lang = sanitizeGuruLang(req.body?.lang);
        const includeAudio = Boolean(req.body?.includeAudio);
        const voice = req.body?.voice;

        const ack = await generateWarmGuruAck(question, answer, lang);

        let audioBase64: string | null = null;
        let audioMimeType: string = 'audio/mpeg';
        let usedVoice: string | null = null;
        let usedEngine: string | null = null;
        if (includeAudio && ack) {
            const synth = await synthesizeGuruSpeech(ack, voice, lang).catch(() => null);
            if (synth?.audio) {
                audioBase64 = synth.audio.toString('base64');
                audioMimeType = synth.mimeType;
                usedVoice = synth.voice;
                usedEngine = synth.engine;
            }
        }

        res.json({
            ack,
            lang,
            ...(audioBase64 ? { audioBase64, mimeType: audioMimeType, voice: usedVoice, engine: usedEngine } : {}),
        });
    } catch (error: any) {
        console.error('AI Guru Ack Error:', error);
        res.json({ ack: 'That is genuinely thoughtful — thank you for sharing that.' });
    }
});

// POST /ai/guru-tts — free, unlimited Indian neural voice synthesis (audio/mpeg via Edge Neural, Gemini fallback)
router.post('/guru-tts', authenticateToken, guruTtsLimiter, async (req: any, res) => {
    try {
        const text = typeof req.body?.text === 'string' ? req.body.text : '';
        const voice = req.body?.voice;
        const lang = sanitizeGuruLang(req.body?.lang);
        if (!text.trim()) {
            return res.status(400).json({ error: 'Text is required for speech synthesis.' });
        }

        const synth = await synthesizeGuruSpeech(text, voice, lang);
        if (!synth) {
            return res.status(503).json({ error: 'Voice synthesis unavailable.' });
        }
        res.set('Content-Type', synth.mimeType);
        res.set('Cache-Control', 'private, max-age=86400');
        res.set('X-Guru-Voice', synth.voice);
        res.set('X-Guru-Engine', synth.engine);
        res.set('X-Guru-TTS-Cache', synth.cached ? 'HIT' : 'MISS');
        res.send(synth.audio);
    } catch (error: any) {
        console.error('AI Guru TTS Error:', error);
        res.status(503).json({ error: 'Voice synthesis failed.' });
    }
});

// POST /ai/guru-interview/extract
router.post('/guru-interview/extract', authenticateToken, aiChatLimiter, async (req: any, res) => {
    try {
        const rawAnswers = req.body?.answers;
        if (!Array.isArray(rawAnswers) || rawAnswers.length === 0) {
            return res.status(400).json({ error: 'Please answer at least one question before generating your profile.' });
        }
        const result = await extractGuruCompatibilityProfile(rawAnswers);
        res.json(result);
    } catch (error: any) {
        console.error('AI Guru Interview Extract Error:', error);
        res.status(500).json({ error: 'Could not generate compatibility profile right now.' });
    }
});

// POST /ai/guru-interview/save
router.post('/guru-interview/save', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const rawProfile = req.body?.profile;
        if (!rawProfile || typeof rawProfile !== 'object') {
            return res.status(400).json({ error: 'Structured compatibility profile is required.' });
        }

        const profile = sanitizeGuruCompatibilityProfile(rawProfile);
        const traits = sanitizeGuruTraits(req.body?.traits);

        const existing = await prisma.profiles.findUnique({
            where: { user_id: userId },
            select: { metadata: true, raw_prompt: true },
        });
        const existingMeta = (existing?.metadata && typeof existing.metadata === 'object' && !Array.isArray(existing.metadata))
            ? (existing.metadata as Record<string, any>)
            : {};

        const updatedMeta: Record<string, any> = {
            ...existingMeta,
            guruCompatibility: profile,
        };
        if (!existingMeta.aboutMe || String(existingMeta.aboutMe).trim().length < 15) {
            updatedMeta.aboutMe = profile.summary;
        }
        if (!existingMeta.bio || String(existingMeta.bio).trim().length < 15) {
            updatedMeta.bio = profile.summary;
        }

        const rawPromptNext =
            !existing?.raw_prompt || String(existing.raw_prompt).trim().length < 15
                ? profile.summary
                : existing.raw_prompt;

        await prisma.profiles.upsert({
            where: { user_id: userId },
            create: {
                user_id: userId,
                raw_prompt: profile.summary,
                traits: traits as any,
                values: profile.topValues as any,
                dealbreakers: profile.dealbreakers as any,
                metadata: updatedMeta as any,
                updated_at: new Date(),
            },
            update: {
                raw_prompt: rawPromptNext,
                traits: traits as any,
                values: profile.topValues as any,
                dealbreakers: profile.dealbreakers as any,
                metadata: updatedMeta as any,
                updated_at: new Date(),
            },
        });

        trackFeatureActivity('ai_spotlight', {
            userId,
            req,
            action: 'guru_interview_saved',
            throttleMs: 5_000,
        }).catch(() => {});

        res.json({
            success: true,
            guruCompatibility: profile,
            traits,
            aboutMe: updatedMeta.aboutMe,
        });
    } catch (error: any) {
        console.error('AI Guru Interview Save Error:', error);
        res.status(500).json({ error: 'Failed to save your compatibility profile.' });
    }
});

export default router;

import { isGeminiConfigured, callGeminiGenerate } from '../utils/geminiClient';

export const ALLOWED_GURU_VOICES = ['Aoede', 'Kore', 'Charon', 'Puck', 'Leda', 'Zephyr'] as const;
export type GuruVoiceName = (typeof ALLOWED_GURU_VOICES)[number];

interface CacheEntry {
    wav: Buffer;
    createdAt: number;
}

const MAX_CACHE_ENTRIES = 100;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const ttsCache = new Map<string, CacheEntry>();
const modelCooldownUntil = new Map<string, number>();
const warmedVoices = new Set<GuruVoiceName>();

/**
 * Wraps raw 16-bit signed little-endian mono PCM into a standard RIFF/WAVE Buffer
 * so it plays natively inside HTML5 <audio> across desktop, iOS, Android & WebView.
 */
export function pcm16ToWav(pcmBuffer: Buffer, sampleRate = 24000, channels = 1, bitDepth = 16): Buffer {
    const byteRate = (sampleRate * channels * bitDepth) / 8;
    const blockAlign = (channels * bitDepth) / 8;
    const header = Buffer.alloc(44);

    header.write('RIFF', 0);
    header.writeUInt32LE(36 + pcmBuffer.length, 4);
    header.write('WAVE', 8);
    header.write('fmt ', 12);
    header.writeUInt32LE(16, 16); // PCM chunk size
    header.writeUInt16LE(1, 20);  // Audio format 1 = PCM
    header.writeUInt16LE(channels, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(byteRate, 28);
    header.writeUInt16LE(blockAlign, 32);
    header.writeUInt16LE(bitDepth, 34);
    header.write('data', 36);
    header.writeUInt32LE(pcmBuffer.length, 40);

    return Buffer.concat([header, pcmBuffer]);
}

function parseSampleRate(mimeType?: string): number {
    if (!mimeType) return 24000;
    const m = mimeType.match(/rate=(\d+)/i);
    const rate = m ? parseInt(m[1], 10) : 24000;
    return Number.isFinite(rate) && rate >= 8000 && rate <= 48000 ? rate : 24000;
}

export function sanitizeVoiceName(raw?: unknown): GuruVoiceName {
    const name = typeof raw === 'string' ? raw.trim() : '';
    return (ALLOWED_GURU_VOICES as readonly string[]).includes(name)
        ? (name as GuruVoiceName)
        : 'Aoede';
}

function getCachedWav(cacheKey: string): Buffer | null {
    const entry = ttsCache.get(cacheKey);
    if (!entry) return null;
    if (Date.now() - entry.createdAt > CACHE_TTL_MS) {
        ttsCache.delete(cacheKey);
        return null;
    }
    return entry.wav;
}

function setCachedWav(cacheKey: string, wav: Buffer): void {
    if (ttsCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = ttsCache.keys().next().value;
        if (oldestKey) ttsCache.delete(oldestKey);
    }
    ttsCache.set(cacheKey, { wav, createdAt: Date.now() });
}

/**
 * Synthesizes natural, warm human speech for AI Guru using Gemini Native TTS
 * (`gemini-2.5-flash-preview-tts`), reusing the existing GEMINI_API_KEY.
 */
export async function synthesizeGuruSpeech(
    rawText: string,
    voiceInput?: unknown
): Promise<{ wav: Buffer; cached: boolean; voice: GuruVoiceName } | null> {
    if (!isGeminiConfigured()) return null;
    const text = String(rawText || '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 420);
    if (!text) return null;

    const voice = sanitizeVoiceName(voiceInput);
    const cacheKey = `${voice}::${text.toLowerCase()}`;
    const cached = getCachedWav(cacheKey);
    if (cached) {
        return { wav: cached, cached: true, voice };
    }

    const apiKey = process.env.GEMINI_API_KEY!;
    const primaryModel = process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts';
    const candidateModels = Array.from(new Set([primaryModel, 'gemini-2.5-flash-preview-tts']));

    for (const model of candidateModels) {
        const cooledUntil = modelCooldownUntil.get(model) || 0;
        if (cooledUntil > Date.now()) continue;
        try {
            const resp = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [
                            {
                                parts: [
                                    {
                                        text: model.includes('2.5')
                                            ? `Say warmly, naturally, and gently like a caring matchmaking coach:\n${text}`
                                            : text,
                                    },
                                ],
                            },
                        ],
                        generationConfig: {
                            responseModalities: ['AUDIO'],
                            speechConfig: {
                                voiceConfig: {
                                    prebuiltVoiceConfig: { voiceName: voice },
                                },
                            },
                        },
                    }),
                    signal: AbortSignal.timeout(10000),
                }
            );

            if (!resp.ok) {
                if (resp.status === 429) {
                    modelCooldownUntil.set(model, Date.now() + 60_000);
                }
                const errBody = await resp.text().catch(() => '');
                console.warn(`[GuruTTS:${model}] HTTP ${resp.status}: ${errBody.slice(0, 140)}`);
                continue;
            }

            const data: any = await resp.json();
            const inline = data?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
            if (!inline?.data) {
                continue;
            }

            const rawBytes = Buffer.from(inline.data, 'base64');
            const mime = String(inline.mimeType || '');
            const wav = /wav/i.test(mime) ? rawBytes : pcm16ToWav(rawBytes, parseSampleRate(mime));

            setCachedWav(cacheKey, wav);
            return { wav, cached: false, voice };
        } catch (err: any) {
            console.warn(`[GuruTTS:${model}] error:`, err?.message || err);
        }
    }

    return null;
}

/**
 * Lazily pre-warms TTS cache for standard interview questions so users get instant <50ms audio.
 * Runs sequentially with low concurrency to avoid bursting Gemini rate limits.
 */
export function warmGuruQuestionCache(voiceInput: unknown, phrases: string[]): void {
    if (!isGeminiConfigured()) return;
    const voice = sanitizeVoiceName(voiceInput);
    if (warmedVoices.has(voice)) return;
    warmedVoices.add(voice);

    (async () => {
        for (const phrase of phrases.slice(0, 8)) {
            try {
                await synthesizeGuruSpeech(phrase, voice);
            } catch {
                // Best-effort warmup; ignore errors
            }
        }
    })().catch(() => {});
}

const FALLBACK_WARM_REPLIES_BY_LANG: Record<'en-IN' | 'hi-IN' | 'te-IN', string[]> = {
    'en-IN': [
        'That is genuinely thoughtful — thank you for sharing that openly.',
        'I really appreciate your clarity on that; it tells me a lot about your heart.',
        'That makes complete sense — values like that build strong, lasting partnerships.',
        'So grounded and honest. That will help me match you with someone truly aligned.',
        'Wonderful perspective — emotional clarity like that is rare and attractive.',
    ],
    'hi-IN': [
        'यह वाकई बहुत प्यारी और समझदारी भरी सोच है — खुलकर बताने के लिए धन्यवाद।',
        'आपकी यह स्पष्टता बहुत अच्छी लगी, इससे आपके व्यक्तित्व की खूबसूरती झलकती है।',
        'ऐसे मूल्य एक मज़बूत और खुशहाल रिश्ते की सबसे अच्छी नींव होते हैं।',
    ],
    'te-IN': [
        'ఇది నిజంగా ఎంతో ఆలోచనాత్మకమైన దృక్పథం — మనసు విప్పి చెప్పినందుకు ధన్యవాదాలు.',
        'మీ స్పష్టత చాలా బాగుంది, ఇది మీ వ్యక్తిత్వాన్ని అందంగా చూపిస్తుంది.',
        'ఇలాంటి విలువలపైనే బలమైన, సంతోషకరమైన దాంపత్యం నిర్మించబడుతుంది.',
    ],
};

/**
 * Generates a short, warm, human-sounding 1-sentence acknowledgment of the user's
 * answer in the selected language (`en-IN`, `hi-IN`, or `te-IN`) with zero thinking overhead.
 */
export async function generateWarmGuruAck(
    question: string,
    answer: string,
    lang: 'en-IN' | 'hi-IN' | 'te-IN' = 'en-IN'
): Promise<string> {
    const cleanAnswer = String(answer || '').trim().slice(0, 400);
    const list = FALLBACK_WARM_REPLIES_BY_LANG[lang] || FALLBACK_WARM_REPLIES_BY_LANG['en-IN'];
    const fallback = list[Math.floor(Math.random() * list.length)];
    if (!cleanAnswer || !isGeminiConfigured()) return fallback;

    const langInstruction =
        lang === 'hi-IN'
            ? 'Reply naturally in warm Hindi (Devanagari script).'
            : lang === 'te-IN'
                ? 'Reply naturally in warm Telugu (Telugu script).'
                : 'Reply naturally in warm Indian English.';

    try {
        const res = await callGeminiGenerate({
            prompt: `You are a warm, empathetic Indian matchmaking Guru.
${langInstruction}
Question: "${String(question || '').slice(0, 200)}"
User answered: "${cleanAnswer}"

Reply with ONE short, warm sentence (max 16 words) that genuinely reflects what they said. Do NOT ask a question, do NOT use emojis or markdown.`,
            temperature: 0.7,
            maxOutputTokens: 60,
            thinkingBudget: 0,
            timeoutMs: 4500,
            models: ['gemini-2.5-flash'],
        });
        const text = (res.text || '').replace(/^["']|["']$/g, '').replace(/\s+/g, ' ').trim();
        if (text && text.length >= 8 && text.length <= 180) {
            return text;
        }
    } catch {
        // Use warm deterministic fallback below
    }
    return fallback;
}

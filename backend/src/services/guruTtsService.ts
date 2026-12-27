import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { isGeminiConfigured, callGeminiGenerate } from '../utils/geminiClient';

export const ALLOWED_GURU_VOICES = ['Aoede', 'Kore', 'Charon', 'Puck', 'Leda', 'Zephyr'] as const;
export type GuruVoiceName = (typeof ALLOWED_GURU_VOICES)[number];
export type GuruTtsLang = 'en-IN' | 'hi-IN' | 'te-IN';

interface CacheEntry {
    audio: Buffer;
    mimeType: 'audio/mpeg' | 'audio/wav';
    engine: 'edge-neural' | 'gemini-tts';
    createdAt: number;
}

const MAX_CACHE_ENTRIES = 250;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const ttsCache = new Map<string, CacheEntry>();
const modelCooldownUntil = new Map<string, number>();
const warmedVoices = new Set<string>();

const EDGE_VOICE_MAP: Record<GuruVoiceName, Record<GuruTtsLang, { voice: string; rate: string }>> = {
    Aoede: {
        'en-IN': { voice: 'en-IN-NeerjaExpressiveNeural', rate: '+0%' },
        'hi-IN': { voice: 'hi-IN-SwaraNeural', rate: '+2%' },
        'te-IN': { voice: 'te-IN-ShrutiNeural', rate: '+2%' },
    },
    Kore: {
        'en-IN': { voice: 'en-IN-NeerjaNeural', rate: '-6%' },
        'hi-IN': { voice: 'hi-IN-SwaraNeural', rate: '-6%' },
        'te-IN': { voice: 'te-IN-ShrutiNeural', rate: '-6%' },
    },
    Charon: {
        'en-IN': { voice: 'en-IN-PrabhatNeural', rate: '-2%' },
        'hi-IN': { voice: 'hi-IN-MadhurNeural', rate: '+0%' },
        'te-IN': { voice: 'te-IN-MohanNeural', rate: '+0%' },
    },
    Leda: {
        'en-IN': { voice: 'en-IN-NeerjaExpressiveNeural', rate: '+4%' },
        'hi-IN': { voice: 'hi-IN-SwaraNeural', rate: '+4%' },
        'te-IN': { voice: 'te-IN-ShrutiNeural', rate: '+4%' },
    },
    Puck: {
        'en-IN': { voice: 'en-IN-PrabhatNeural', rate: '+4%' },
        'hi-IN': { voice: 'hi-IN-MadhurNeural', rate: '+4%' },
        'te-IN': { voice: 'te-IN-MohanNeural', rate: '+4%' },
    },
    Zephyr: {
        'en-IN': { voice: 'en-IN-NeerjaNeural', rate: '+0%' },
        'hi-IN': { voice: 'hi-IN-SwaraNeural', rate: '+0%' },
        'te-IN': { voice: 'te-IN-ShrutiNeural', rate: '+0%' },
    },
};

function sanitizeTtsLang(raw?: unknown): GuruTtsLang {
    if (raw === 'hi-IN' || raw === 'te-IN' || raw === 'en-IN') return raw;
    return 'en-IN';
}

function escapeXml(str: string): string {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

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

function getCachedAudio(cacheKey: string): CacheEntry | null {
    const entry = ttsCache.get(cacheKey);
    if (!entry) return null;
    if (Date.now() - entry.createdAt > CACHE_TTL_MS) {
        ttsCache.delete(cacheKey);
        return null;
    }
    return entry;
}

function setCachedAudio(cacheKey: string, audio: Buffer, mimeType: 'audio/mpeg' | 'audio/wav', engine: 'edge-neural' | 'gemini-tts'): void {
    if (ttsCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = ttsCache.keys().next().value;
        if (oldestKey) ttsCache.delete(oldestKey);
    }
    ttsCache.set(cacheKey, { audio, mimeType, engine, createdAt: Date.now() });
}

/**
 * Free, unlimited, natural Indian neural TTS via Microsoft Edge Read-Aloud (`msedge-tts`).
 * Pure Node.js WebSocket — works in Cloud Run/Docker with zero Python or API key requirements.
 */
async function synthesizeWithEdgeTts(
    text: string,
    voice: GuruVoiceName,
    lang: GuruTtsLang
): Promise<Buffer | null> {
    const cfg = EDGE_VOICE_MAP[voice]?.[lang] || EDGE_VOICE_MAP.Aoede['en-IN'];
    const tts = new MsEdgeTTS({ connectionTimeoutMs: 6000, synthesisTimeoutMs: 8000 });
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
        await tts.setMetadata(cfg.voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, {
            voiceLocale: lang,
        });
        const { audioStream } = tts.toStream(escapeXml(text), { rate: cfg.rate });

        const audio = await new Promise<Buffer>((resolve, reject) => {
            const chunks: Buffer[] = [];
            timer = setTimeout(() => reject(new Error('EdgeTTS timeout')), 8500);
            audioStream.on('data', (chunk: Buffer | Uint8Array) => {
                chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            });
            audioStream.on('end', () => resolve(Buffer.concat(chunks)));
            audioStream.on('error', (err: any) => reject(err));
        });

        return audio.length >= 400 ? audio : null;
    } catch (err: any) {
        console.warn(`[GuruTTS:edge-neural:${cfg.voice}] error:`, err?.message || err);
        return null;
    } finally {
        if (timer) clearTimeout(timer);
        try {
            tts.close();
        } catch {}
    }
}

export interface GuruSpeechResult {
    audio: Buffer;
    wav: Buffer;
    mimeType: 'audio/mpeg' | 'audio/wav';
    cached: boolean;
    voice: GuruVoiceName;
    engine: 'edge-neural' | 'gemini-tts';
}

/**
 * Synthesizes natural, warm human speech for AI Guru:
 *  1. 0ms in-memory LRU cache
 *  2. Free, unlimited Microsoft Edge Indian Neural TTS (audio/mpeg, zero API quota)
 *  3. Optional Gemini Native TTS fallback (audio/wav) if Edge TTS is unreachable
 */
export async function synthesizeGuruSpeech(
    rawText: string,
    voiceInput?: unknown,
    langInput?: unknown
): Promise<GuruSpeechResult | null> {
    const text = String(rawText || '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 420);
    if (!text) return null;

    const voice = sanitizeVoiceName(voiceInput);
    const lang = sanitizeTtsLang(langInput);
    const cacheKey = `${voice}::${lang}::${text.toLowerCase()}`;
    const cached = getCachedAudio(cacheKey);
    if (cached) {
        return {
            audio: cached.audio,
            wav: cached.audio,
            mimeType: cached.mimeType,
            cached: true,
            voice,
            engine: cached.engine,
        };
    }

    // 1. Primary: Free, unlimited, fast Indian neural MP3 via msedge-tts
    const edgeMp3 = await synthesizeWithEdgeTts(text, voice, lang);
    if (edgeMp3) {
        setCachedAudio(cacheKey, edgeMp3, 'audio/mpeg', 'edge-neural');
        return {
            audio: edgeMp3,
            wav: edgeMp3,
            mimeType: 'audio/mpeg',
            cached: false,
            voice,
            engine: 'edge-neural',
        };
    }

    // 2. Fallback: Gemini Native TTS (only if configured)
    if (!isGeminiConfigured()) return null;

    const apiKey = process.env.GEMINI_API_KEY!;
    const primaryModel = process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts';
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
                if (resp.status === 429 || resp.status === 404) {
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

            setCachedAudio(cacheKey, wav, 'audio/wav', 'gemini-tts');
            return { audio: wav, wav, mimeType: 'audio/wav', cached: false, voice, engine: 'gemini-tts' };
        } catch (err: any) {
            console.warn(`[GuruTTS:${model}] error:`, err?.message || err);
        }
    }

    return null;
}

/**
 * Lazily pre-warms TTS cache for standard interview questions so users get instant <50ms audio.
 */
export function warmGuruQuestionCache(voiceInput: unknown, phrases: string[], langInput: unknown = 'en-IN'): void {
    const voice = sanitizeVoiceName(voiceInput);
    const lang = sanitizeTtsLang(langInput);
    const warmKey = `${voice}::${lang}`;
    if (warmedVoices.has(warmKey)) return;
    warmedVoices.add(warmKey);

    (async () => {
        for (const phrase of phrases.slice(0, 8)) {
            try {
                await synthesizeGuruSpeech(phrase, voice, lang);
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
            timeoutMs: 3000,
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

import axios from 'axios';
import { prisma } from '../prisma';
import { callGeminiGenerate, isGeminiConfigured } from '../utils/geminiClient';

export interface SeoTopicItem {
    topic: string;
    category: 'women-first' | 'indian-metros' | 'nri' | 'astrology' | 'safety' | 'general';
    keywords: string[];
}

export const HIGH_VALUE_SEO_TOPICS: SeoTopicItem[] = [
    // 🌸 High-Priority Women-First, Privacy & Female Reach Topics
    {
        topic: "Safe Matrimony for Working Women in India: Privacy, Autonomy & Equality",
        category: "women-first",
        keywords: ["safe matrimony for women", "career women marriage", "privacy in matrimony apps", "women first matrimony"]
    },
    {
        topic: "How Women Can Spot Online Matrimonial Catfish and Scammers Before Meeting",
        category: "women-first",
        keywords: ["matrimonial fraud prevention", "safe online matchmaking for women", "catfish detection matrimony"]
    },
    {
        topic: "Why Career-Oriented Women Prefer Modern AI Matchmaking Over Traditional Family Brokers",
        category: "women-first",
        keywords: ["working women matrimony", "arranged marriage alternatives", "modern brides india"]
    },
    {
        topic: "The Ultimate First Date Safety Checklist for Indian Women Meeting Online Matches",
        category: "women-first",
        keywords: ["first date safety tips", "meeting safely in india", "women safety checklist"]
    },
    {
        topic: "Setting Financial Boundaries Before Marriage: What Every Indian Bride Should Ask",
        category: "women-first",
        keywords: ["financial compatibility marriage", "pre marriage questions", "indian women financial independence"]
    },
    {
        topic: "How to Find a Respectful Life Partner Without Exposing Your Phone Number Online",
        category: "women-first",
        keywords: ["matrimony without phone number leak", "masked contact matrimony", "private matrimony for women"]
    },
    {
        topic: "Photo Privacy in Matrimony: Why Blur-Until-Accept Protects Women from Misuse",
        category: "women-first",
        keywords: ["blur photo matrimony app", "screenshot proof matrimony", "safe photo sharing matrimony"]
    },
    {
        topic: "No More Telemarketer Spam: Why Women Are Leaving Legacy Matrimony Sites",
        category: "women-first",
        keywords: ["matrimony without spam calls", "shaadi alternative for women", "respectful matrimony app"]
    },
    {
        topic: "Green Flags vs Red Flags in Early Matrimony Chats: A Practical Guide for Women",
        category: "women-first",
        keywords: ["matrimony red flags", "green flags in arranged marriage", "how to judge a match online"]
    },
    {
        topic: "Independent Women & Marriage in 2026: Balancing Ambition, Relocation & Family",
        category: "women-first",
        keywords: ["independent women matrimony", "relocation after marriage discussion", "modern indian bride guide"]
    },
    {
        topic: "Safe Video Calls Before Meeting: Questions Every Woman Should Ask a Potential Partner",
        category: "safety",
        keywords: ["video call questions before marriage", "safe matrimony video call", "pre marriage compatibility questions"]
    },
    {
        topic: "How Parent-Managed vs Self-Managed Profiles Affect Modern Women's Matchmaking",
        category: "women-first",
        keywords: ["self managed matrimony", "involving parents in matrimony safely", "modern arranged marriage india"]
    },
    {
        topic: "Protecting Your Emotional Peace While Searching for a Life Partner Online",
        category: "women-first",
        keywords: ["matrimony burnout women", "mindful matchmaking", "healthy boundaries in matchmaking"]
    },
    {
        topic: "Second Marriage & Divorced Women Matrimony in India: Finding Dignity and Respect",
        category: "women-first",
        keywords: ["second marriage matrimony for women", "divorced women matrimony india", "respectful remarriage platform"]
    },

    // 🇮🇳 Indian Metro & Regional Matrimony Hubs (Women-Focused)
    {
        topic: "Tech Singles in Bengaluru: Finding a Respectful Life Partner Amid Startup Hours",
        category: "indian-metros",
        keywords: ["Bangalore matrimony", "tech women matrimony bangalore", "software engineer matrimony india"]
    },
    {
        topic: "Hyderabad Matrimony Guide for Women: Blending Heritage with Modern Compatibility",
        category: "indian-metros",
        keywords: ["Hyderabad matrimony", "Telugu matrimony for women", "IT professionals marriage hyderabad"]
    },
    {
        topic: "Mumbai Matrimony Guide: Fast-Paced Careers and Meaningful Lifelong Commitments",
        category: "indian-metros",
        keywords: ["Mumbai matrimony", "working women marriage mumbai", "safe matrimony mumbai"]
    },
    {
        topic: "Delhi NCR Matchmaking: Navigating Modern Expectations with Real Verification",
        category: "indian-metros",
        keywords: ["Delhi matrimony", "NCR verified matrimony", "Gurgaon marriage singles"]
    },
    {
        topic: "Chennai & Tamil Matrimony: Preserving Values while Embracing Progressive Compatibility",
        category: "indian-metros",
        keywords: ["Tamil matrimony", "Chennai matrimony for women", "tamil brides and grooms"]
    },
    {
        topic: "Pune Singles Matrimony: Where Cultural Roots Meet Cosmopolitan Ambitions",
        category: "indian-metros",
        keywords: ["Pune matrimony", "Marathi matrimony safe", "pune working professionals matrimony"]
    },
    {
        topic: "Kolkata & Bengali Matrimony: Intellectual Conversations and Lifelong Partnerships",
        category: "indian-metros",
        keywords: ["Bengali matrimony", "Kolkata matrimony", "intellectual matchmaking india"]
    },

    // ✈️ NRI & International Diaspora Matrimony
    {
        topic: "NRI Matrimony in the USA for Indian Women: Navigating Visas, Values & Distance",
        category: "nri",
        keywords: ["NRI matrimony USA", "Indian women USA matrimony", "verified NRI grooms"]
    },
    {
        topic: "Indian Women in the UK: Finding a Verified Life Partner Across London and Beyond",
        category: "nri",
        keywords: ["NRI matrimony UK", "British Indian matrimony", "London Indian brides and grooms"]
    },
    {
        topic: "Canada NRI Matchmaking: Connecting Verified Indian Singles in Toronto and Vancouver",
        category: "nri",
        keywords: ["NRI matrimony Canada", "Toronto Indian matrimony", "verified Indian singles Canada"]
    },
    {
        topic: "Dubai & UAE NRI Matrimony: Finding a Trusted Spouse in the Gulf",
        category: "nri",
        keywords: ["Dubai Indian matrimony", "UAE matrimony", "Gulf NRI matchmaking"]
    },
    {
        topic: "Australia NRI Matrimony: Safe Matchmaking in Sydney, Melbourne & Brisbane",
        category: "nri",
        keywords: ["NRI matrimony Australia", "Indian singles Sydney", "Melbourne Indian matchmaking"]
    },
    {
        topic: "Singapore Indian Matrimony: High-Achieving Professionals Finding Lasting Love",
        category: "nri",
        keywords: ["Singapore Indian matrimony", "NRI singles Singapore", "verified matrimony singapore"]
    },

    // 🔮 Astrology, Kundali & Modern Compatibility
    {
        topic: "Understanding Ashtakoot Guna Milan: 36 Points of Kundli Matching Explained Clearly",
        category: "astrology",
        keywords: ["36 gun milan", "kundli matching for marriage", "guna milan points explained"]
    },
    {
        topic: "Manglik Dosha in Modern Times: Myths, Facts and Real Relationship Impact",
        category: "astrology",
        keywords: ["manglik dosha marriage", "manglik compatibility", "vedic astrology marriage"]
    },
    {
        topic: "When Kundali Matches but Personalities Don't: Why Emotional Compatibility Matters Most",
        category: "astrology",
        keywords: ["kundli vs personality", "modern arranged marriage", "psychological compatibility"]
    },

    // 💡 Trust, Verification & Safe Matchmaking Insights
    {
        topic: "Why Women Should Never Pay Just to Reply to a Mutual Matrimony Match",
        category: "general",
        keywords: ["free matrimony for women", "free shaadi alternative", "free jeevansathi alternative"]
    },
    {
        topic: "How In-App Encrypted Chat & HD Video Calls Eliminate Matrimony Middlemen",
        category: "general",
        keywords: ["direct chat matrimony", "safe video call matrimony", "private matrimony messaging"]
    },
    {
        topic: "Matrimony Tips for Introverted Women: Forming Deep Connections Without Burnout",
        category: "general",
        keywords: ["matrimony for introverts", "deep compatibility questions", "authentic matchmaking"]
    },
    {
        topic: "How Identity & Photo Verification Stops Fake Matrimony Profiles Before They Reach You",
        category: "safety",
        keywords: ["selfie verified matrimony", "verified matrimony profiles india", "anti catfish matrimony"]
    }
];

const EVERGREEN_LOCATIONS = [
    "Bengaluru", "Hyderabad", "Mumbai", "Pune", "Chennai", "Delhi NCR", "Kolkata", "Ahmedabad",
    "Kochi", "Chandigarh", "Jaipur", "Indore", "Nagpur", "Surat", "Lucknow", "Coimbatore",
    "Thiruvananthapuram", "Bhubaneswar", "Visakhapatnam", "London", "Manchester", "New York",
    "San Francisco Bay Area", "Seattle", "Houston", "Chicago", "Toronto", "Vancouver",
    "Dubai", "Abu Dhabi", "Singapore", "Sydney", "Melbourne", "Auckland"
];

const EVERGREEN_ANGLES: Array<{
    titleTemplate: (loc: string) => string;
    category: SeoTopicItem['category'];
    keywords: (loc: string) => string[];
}> = [
    {
        titleTemplate: (loc) => `Safe & Privacy-First Matrimony for Working Women in ${loc}`,
        category: "women-first",
        keywords: (loc) => [`safe matrimony ${loc}`, `working women matrimony ${loc}`, "privacy first matrimony", "LifePartner AI"]
    },
    {
        titleTemplate: (loc) => `How Women in ${loc} Can Verify Genuine Matches & Avoid Scams`,
        category: "safety",
        keywords: (loc) => [`verified matrimony ${loc}`, `matrimony safety tips ${loc}`, "selfie verified profiles", "LifePartner AI"]
    },
    {
        titleTemplate: (loc) => `Values-First AI Matchmaking for Serious Singles in ${loc}`,
        category: "indian-metros",
        keywords: (loc) => [`AI matrimony ${loc}`, `serious matchmaking ${loc}`, "compatibility matching", "LifePartner AI"]
    },
    {
        titleTemplate: (loc) => `Pre-Marriage Compatibility Checklist for Couples in ${loc}`,
        category: "women-first",
        keywords: (loc) => [`compatibility checklist ${loc}`, `pre marriage questions ${loc}`, "modern matrimony guide", "LifePartner AI"]
    },
    {
        titleTemplate: (loc) => `Free VIP Matchmaking Without Matrimony Middlemen in ${loc}`,
        category: "women-first",
        keywords: (loc) => [`free matrimony for women ${loc}`, `no middleman matrimony ${loc}`, "LifePartner AI"]
    },
    {
        titleTemplate: (loc) => `Safe First Coffee & Video Date Rules for Singles in ${loc}`,
        category: "safety",
        keywords: (loc) => [`first meetup safety ${loc}`, `video call matrimony ${loc}`, "safe dating india", "LifePartner AI"]
    },
    {
        titleTemplate: (loc) => `Finding a Career-Supportive Life Partner in ${loc}`,
        category: "women-first",
        keywords: (loc) => [`career supportive partner ${loc}`, `modern arranged marriage ${loc}`, "LifePartner AI"]
    },
    {
        titleTemplate: (loc) => `Blur-Until-Accept Photo Privacy: How Women in ${loc} Stay Control-First`,
        category: "safety",
        keywords: (loc) => [`photo privacy matrimony ${loc}`, `blur photo matrimony ${loc}`, "LifePartner AI"]
    },
    {
        titleTemplate: (loc) => `How Families & Professionals Connect Transparently in ${loc}`,
        category: "indian-metros",
        keywords: (loc) => [`verified biodata ${loc}`, `modern matrimony ${loc}`, "LifePartner AI"]
    },
    {
        titleTemplate: (loc) => `Questions to Discuss Before Saying Yes to a Match in ${loc}`,
        category: "general",
        keywords: (loc) => [`marriage questions ${loc}`, `partner compatibility ${loc}`, "LifePartner AI"]
    }
];

export function buildSlug(text: string): string {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '')
        .slice(0, 120);
}

export function generateDynamicWomenSeoTopic(existingSlugs: Set<string>): SeoTopicItem | null {
    for (const angle of EVERGREEN_ANGLES) {
        for (const loc of EVERGREEN_LOCATIONS) {
            const topic = angle.titleTemplate(loc);
            const slug = buildSlug(topic);
            if (!existingSlugs.has(slug)) {
                return {
                    topic,
                    category: angle.category,
                    keywords: angle.keywords(loc)
                };
            }
        }
    }
    return null;
}

async function generateArticleWithAI(
    topic: string,
    category: SeoTopicItem['category'],
    keywords: string[]
): Promise<{ title: string; excerpt: string; meta_title: string; meta_description: string; content: string } | null> {
    const prompt = `Write a helpful, culturally grounded, high-trust SEO article for Indian & NRI women and serious singles on LifePartner AI.
Topic: "${topic}"
Category: "${category}"
Target keywords: ${keywords.join(', ')}

Requirements:
- Tone: Warm, respectful, empowering for women, practical, trustworthy (no clickbait, no slang).
- Output STRICT JSON ONLY (no markdown fences) with keys:
  - "title": engaging SEO title under 85 characters
  - "meta_title": under 65 characters ending with "| LifePartner AI"
  - "excerpt": 1-2 crisp sentences (max 180 chars)
  - "meta_description": compelling 140-158 char search description
  - "content": rich 650-900 word HTML body using <h2>, <h3>, <p>, <ul>/<li>, <ol>/<li>, <strong>, including 3 actionable takeaways, a brief 2-question FAQ, and natural internal links to https://www.lifepartnerai.in/for-women, https://www.lifepartnerai.in/safety, and https://www.lifepartnerai.in/register?gender=Female. Do NOT include <html>, <head>, <body>, or <script> tags.`;

    const parseJsonResult = (raw: string) => {
        const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
        const parsed = JSON.parse(cleaned);
        if (!parsed?.title || !parsed?.content || String(parsed.content).length < 1500) {
            return null;
        }
        return {
            title: String(parsed.title).slice(0, 250),
            excerpt: String(parsed.excerpt || `Practical guide on ${topic}.`).slice(0, 500),
            meta_title: String(parsed.meta_title || parsed.title).slice(0, 250),
            meta_description: String(parsed.meta_description || parsed.excerpt || topic).slice(0, 320),
            content: String(parsed.content)
        };
    };

    if (isGeminiConfigured()) {
        const preferred = process.env.GEMINI_BLOG_MODEL || process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
        try {
            const geminiRes = await callGeminiGenerate({
                prompt,
                temperature: 0.7,
                maxOutputTokens: 2400,
                responseMimeType: 'application/json',
                timeoutMs: 15000,
                models: [preferred, 'gemini-2.5-flash']
            });
            if (geminiRes.text) {
                const parsed = parseJsonResult(geminiRes.text);
                if (parsed) return parsed;
            }
        } catch (err: any) {
            console.warn(`[BlogGenerator] Gemini AI generation skipped: ${err?.message || err}`);
        }
    }

    const nvidiaKey = process.env.NVIDIA_API_KEY;
    if (nvidiaKey && nvidiaKey.length > 10) {
        try {
            const response = await axios.post(
                'https://integrate.api.nvidia.com/v1/chat/completions',
                {
                    model: 'google/gemma-4-31b-it',
                    messages: [{ role: 'user', content: prompt }],
                    max_tokens: 1800,
                    temperature: 0.7,
                    stream: false
                },
                {
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${nvidiaKey}`
                    },
                    timeout: 20000
                }
            );
            const text = response.data?.choices?.[0]?.message?.content;
            if (text) {
                const parsed = parseJsonResult(text);
                if (parsed) return parsed;
            }
        } catch (err: any) {
            console.warn(`[BlogGenerator] NVIDIA fallback generation skipped: ${err?.message || err}`);
        }
    }

    return null;
}

export async function generateBlogPost(topicInput?: string): Promise<boolean> {
    try {
        let selectedTopicObj = HIGH_VALUE_SEO_TOPICS.find(t => t.topic === topicInput);

        const existingPosts = await prisma.blog_posts.findMany({
            select: { slug: true, title: true }
        });
        const existingSlugs = new Set(existingPosts.map(p => p.slug));
        const normalizeTitle = (t: string) =>
            String(t || '')
                .replace(/\s*\|\s*LifePartner AI$/i, '')
                .replace(/[^a-z0-9]+/gi, ' ')
                .trim()
                .toLowerCase();
        const existingTitles = new Set(existingPosts.map(p => normalizeTitle(p.title)));

        if (!selectedTopicObj && !topicInput) {
            for (const item of HIGH_VALUE_SEO_TOPICS) {
                const slugCandidate = buildSlug(item.topic);
                const titleCandidate = normalizeTitle(item.topic);
                if (!existingSlugs.has(slugCandidate) && !existingTitles.has(titleCandidate)) {
                    selectedTopicObj = item;
                    break;
                }
            }
        }

        if (!selectedTopicObj && !topicInput) {
            console.log('ℹ️ All curated HIGH_VALUE_SEO_TOPICS are already published; skipping programmatic city-swap generation to protect content quality.');
            return false;
        }

        const topic = selectedTopicObj
            ? selectedTopicObj.topic
            : (topicInput as string);
        const category: SeoTopicItem['category'] = selectedTopicObj ? selectedTopicObj.category : 'women-first';
        const keywords = selectedTopicObj
            ? selectedTopicObj.keywords
            : [topic, 'safe matrimony for women', 'verified matchmaking', 'LifePartner AI'];

        let slug = buildSlug(topic);
        if (existingSlugs.has(slug)) {
            console.log(`ℹ️ Skipping duplicate SEO topic/slug: ${slug}`);
            return false;
        }

        console.log(`\n🤖 Generating SEO Blog Post for: "${topic}" (Slug: ${slug})...`);

        const rawArticleData = await generateArticleWithAI(topic, category, keywords);
        if (!rawArticleData || !rawArticleData.content) {
            console.warn(`ℹ️ Skipping blog publish for "${topic}" (AI generation unavailable; avoiding thin fallback content).`);
            return false;
        }

        const plainWordCount = rawArticleData.content.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
        const headingCount = (rawArticleData.content.match(/<h[23]\b/gi) || []).length;
        if (plainWordCount < 600 || headingCount < 3) {
            console.warn(`ℹ️ Skipping blog publish for "${topic}" (below quality bar: ${plainWordCount} words, ${headingCount} headings).`);
            return false;
        }

        // Deterministically ensure a UTM-tagged Women-First CTA banner is always present
        const registerHref = `https://www.lifepartnerai.in/register?new=true&gender=Female&utm_source=blog&utm_medium=seo&utm_campaign=${encodeURIComponent(slug)}`;
        const hasRegisterCta = rawArticleData.content.includes('/register');
        const articleData = hasRegisterCta
            ? rawArticleData
            : {
                ...rawArticleData,
                content: `${rawArticleData.content}\n<h3>Experience Women-First Verified Matchmaking</h3>\n<p>Verified women receive 100% free Queen VIP access with photo-blur protection and zero sales calls. <a href="${registerHref}">Create your free verified profile</a> or review our <a href="https://www.lifepartnerai.in/for-women">Women-First Safety Standard</a>.</p>`
            };

        await prisma.blog_posts.create({
            data: {
                title: articleData.title,
                slug,
                excerpt: articleData.excerpt,
                meta_title: articleData.meta_title,
                meta_description: articleData.meta_description,
                keywords,
                content: articleData.content
            }
        });

        console.log(`✅ Successfully generated and saved SEO Blog Post: ${articleData.title}`);
        return true;
    } catch (error) {
        console.error('❌ Failed to generate blog post:', error);
        return false;
    }
}

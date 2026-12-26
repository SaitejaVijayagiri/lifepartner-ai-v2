import {
    GURU_INTERVIEW_QUESTIONS,
    GURU_LOCALIZED_PACKS,
    sanitizeGuruLang,
    buildDeterministicGuruProfile,
    sanitizeGuruCompatibilityProfile,
    computeGuruCompatibilityBoost,
} from '../src/services/guruInterviewService';
import { AIMatchEngine } from '../src/services/aiMatchEngine';
import { pcm16ToWav, sanitizeVoiceName } from '../src/services/guruTtsService';

describe('AI Guru Conversational Compatibility Interview', () => {
    it('exposes 6 structured interview questions with quick replies', () => {
        expect(GURU_INTERVIEW_QUESTIONS.length).toBe(6);
        for (const q of GURU_INTERVIEW_QUESTIONS) {
            expect(q.id).toBeTruthy();
            expect(q.question.length).toBeGreaterThan(10);
            expect(q.quickReplies.length).toBeGreaterThanOrEqual(3);
        }
    });

    it('builds a complete structured profile deterministically when AI is unavailable', () => {
        const result = buildDeterministicGuruProfile([
            { questionId: 'marriage_meaning', answer: 'Best friends & equal partners supporting each other' },
            { questionId: 'conflict_style', answer: 'Stay calm and talk it out right away' },
            { questionId: 'career_family', answer: 'Support both careers equally while prioritizing family' },
            { questionId: 'lifestyle', answer: 'Peaceful home life, cooking together & cozy evenings' },
            { questionId: 'communication', answer: 'Quality time & deep honest conversations' },
            { questionId: 'dealbreakers', answer: 'Honesty and respect. No dishonesty or smoking.' },
        ]);

        expect(result.source).toBe('fallback');
        expect(result.profile.tags.marriageTag).toBe('partnership');
        expect(result.profile.tags.conflictTag).toBe('calm_talk');
        expect(result.profile.tags.careerFamilyTag).toBe('dual_career');
        expect(result.profile.tags.lifestyleTag).toBe('homebody');
        expect(result.profile.dealbreakers).toEqual(expect.arrayContaining(['Dishonesty', 'Smoking']));
        expect(result.profile.topValues.length).toBeGreaterThanOrEqual(2);
        expect(result.traits.agreeableness).toBeGreaterThanOrEqual(0.7);
    });

    it('sanitizes malformed/oversized inputs safely', () => {
        const clean = sanitizeGuruCompatibilityProfile({
            marriageView: 'x'.repeat(500),
            topValues: ['Trust', 'trust', 'Respect', 'A', 'B', 'C', 'D', 'E'],
            tags: { marriageTag: 'INVALID_TAG' },
        });
        expect(clean.marriageView.length).toBeLessThanOrEqual(220);
        expect(clean.topValues.length).toBeLessThanOrEqual(6);
        expect(clean.topValues.filter((v) => v.toLowerCase() === 'trust').length).toBe(1);
        expect(['partnership', 'family_first', 'growth', 'companionship']).toContain(clean.tags.marriageTag);
    });

    it('rewards aligned Guru compatibility profiles in computeGuruCompatibilityBoost & AIMatchEngine', () => {
        const guruA = buildDeterministicGuruProfile([
            { questionId: 'marriage_meaning', answer: 'Best friends and equal partners' },
            { questionId: 'conflict_style', answer: 'Stay calm and talk it out right away' },
            { questionId: 'career_family', answer: 'Support both careers equally' },
            { questionId: 'lifestyle', answer: 'Travel and exploring new cultures' },
        ]).profile;

        const guruB = buildDeterministicGuruProfile([
            { questionId: 'marriage_meaning', answer: 'Equal partners and lifelong friends' },
            { questionId: 'conflict_style', answer: 'Stay calm and talk it out peacefully' },
            { questionId: 'career_family', answer: 'Dual career support and mutual growth' },
            { questionId: 'lifestyle', answer: 'Weekend trips, travel and exploring' },
        ]).profile;

        const boost = computeGuruCompatibilityBoost(guruA, guruB);
        expect(boost.valuesBonus).toBeGreaterThanOrEqual(15);
        expect(boost.personalityBonus).toBe(8);
        expect(boost.lifestyleBonus).toBe(8);
        expect(boost.reasons).toEqual(
            expect.arrayContaining([
                '💍 Shared Marriage Vision',
                '🕊️ Matching Conflict Style',
                '⚖️ Aligned Career & Family Goals',
                '🏡 Compatible Everyday Lifestyle',
            ])
        );

        const baseUserA = { id: 'a', full_name: 'A', age: 27, city: 'Hyderabad', profiles: { metadata: {} } };
        const baseUserB = { id: 'b', full_name: 'B', age: 26, city: 'Hyderabad', profiles: { metadata: {} } };
        const withoutGuru = AIMatchEngine.computeMatch(baseUserA, baseUserB);

        const withGuru = AIMatchEngine.computeMatch(
            { ...baseUserA, profiles: { metadata: { guruCompatibility: guruA } } },
            { ...baseUserB, profiles: { metadata: { guruCompatibility: guruB } } }
        );
        expect(withGuru.score).toBeGreaterThan(withoutGuru.score);
        expect(withGuru.reasons).toContain('💍 Shared Marriage Vision');
    });

    it('wraps raw PCM16 audio into valid RIFF/WAVE and whitelists Guru voice names', () => {
        const pcm = Buffer.alloc(4800);
        const wav = pcm16ToWav(pcm, 24000, 1, 16);
        expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
        expect(wav.toString('ascii', 8, 12)).toBe('WAVE');
        expect(wav.readUInt32LE(24)).toBe(24000);
        expect(wav.readUInt32LE(40)).toBe(4800);
        expect(wav.length).toBe(4844);

        expect(sanitizeVoiceName('Charon')).toBe('Charon');
        expect(sanitizeVoiceName('Aoede')).toBe('Aoede');
        expect(sanitizeVoiceName('HACKED_VOICE')).toBe('Aoede');
    });

    it('provides complete localized Guru packs for en-IN, hi-IN, and te-IN', () => {
        for (const code of ['en-IN', 'hi-IN', 'te-IN'] as const) {
            const pack = GURU_LOCALIZED_PACKS[code];
            expect(pack.opening.length).toBeGreaterThan(15);
            expect(pack.wrapUp.length).toBeGreaterThan(10);
            expect(pack.instantReactions.length).toBeGreaterThanOrEqual(3);
            expect(pack.questions.length).toBe(6);
            for (const q of pack.questions) {
                expect(q.question.length).toBeGreaterThan(8);
                expect(q.quickReplies.length).toBeGreaterThanOrEqual(3);
            }
        }
        expect(sanitizeGuruLang('hi-IN')).toBe('hi-IN');
        expect(sanitizeGuruLang('te-IN')).toBe('te-IN');
        expect(sanitizeGuruLang('fr-FR')).toBe('en-IN');
    });
});

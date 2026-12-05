import { AIService } from '../src/services/ai';

describe('AIService.parseSearchQuery', () => {
    const ai = new AIService();

    it('detects location and gender without false substring profession matches like "ca" in Canada', async () => {
        const canadaGirl = await ai.parseSearchQuery('girl in canada');
        expect(canadaGirl.location).toBe('Canada');
        expect(canadaGirl.targetGender).toBe('Female');
        expect(canadaGirl.profession).toBeUndefined();
        expect(canadaGirl.exactName).toBeUndefined();
    });

    it('detects profession, age range, verification, diet, and education accurately', async () => {
        const detailed = await ai.parseSearchQuery('caring doctor age 24-28 verified vegetarian masters');
        expect(detailed.profession).toBe('Doctor');
        expect(detailed.minAge).toBe(24);
        expect(detailed.maxAge).toBe(28);
        expect(detailed.verifiedOnly).toBe(true);
        expect(detailed.diet).toBe('Vegetarian');
        expect(detailed.education).toBe("Master's");
        expect(detailed.exactName).toBeUndefined();
    });
});

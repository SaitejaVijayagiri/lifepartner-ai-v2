import axios from 'axios';

export class LocationService {
    // Basic in-memory cache to prevent hitting rate limits for common cities
    private static readonly MAX_CACHE_ENTRIES = 2000;
    private static cache: Map<string, { lat: number, lng: number }> = new Map();

    static async geocodeCity(cityStr: string): Promise<{ lat: number, lng: number } | null> {
        if (!cityStr || cityStr.trim() === '') return null;

        const cleanCity = cityStr.trim().toLowerCase();

        if (this.cache.has(cleanCity)) {
            const hit = this.cache.get(cleanCity)!;
            this.cache.delete(cleanCity);
            this.cache.set(cleanCity, hit);
            return hit;
        }

        try {
            // Use OpenStreetMap's free Nominatim API.
            // Requires a User-Agent string per their terms of use for free access.
            const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(cleanCity)}&format=json&limit=1`;

            const response = await axios.get(url, {
                headers: {
                    'User-Agent': 'LifePartnerAI-MatchingService/1.0',
                    'Accept': 'application/json'
                },
                timeout: 3000 // Ensure we don't hang requests
            });

            if (response.data && response.data.length > 0) {
                const result = {
                    lat: parseFloat(response.data[0].lat),
                    lng: parseFloat(response.data[0].lon) // Note: Nominatim uses 'lon', we standardize to 'lng'
                };

                // Bounded LRU cache to prevent unbounded memory growth
                if (this.cache.size >= this.MAX_CACHE_ENTRIES) {
                    const oldestKey = this.cache.keys().next().value;
                    if (oldestKey !== undefined) this.cache.delete(oldestKey);
                }
                this.cache.set(cleanCity, result);
                return result;
            }
        } catch (error) {
            console.error(`Geocoding failed for city: ${cleanCity}`, error);
        }

        return null; // Return null if not found or errored
    }
}

export interface SeoDirectoryItem {
  slug: string;
  label: string;
}

export const MATRIMONY_FEATURED_LOCATIONS: SeoDirectoryItem[] = [
  { slug: 'bangalore', label: 'Bangalore' },
  { slug: 'hyderabad', label: 'Hyderabad' },
  { slug: 'mumbai', label: 'Mumbai' },
  { slug: 'chennai', label: 'Chennai' },
  { slug: 'delhi', label: 'Delhi NCR' },
  { slug: 'pune', label: 'Pune' },
  { slug: 'kolkata', label: 'Kolkata' },
  { slug: 'ahmedabad', label: 'Ahmedabad' },
  { slug: 'kochi', label: 'Kochi' },
  { slug: 'chandigarh', label: 'Chandigarh' },
  { slug: 'jaipur', label: 'Jaipur' },
  { slug: 'visakhapatnam', label: 'Visakhapatnam' },
  { slug: 'london', label: 'London' },
  { slug: 'new-york', label: 'New York' },
  { slug: 'san-francisco', label: 'San Francisco' },
  { slug: 'seattle', label: 'Seattle' },
  { slug: 'chicago', label: 'Chicago' },
  { slug: 'houston', label: 'Houston' },
  { slug: 'dallas', label: 'Dallas' },
  { slug: 'toronto', label: 'Toronto' },
  { slug: 'vancouver', label: 'Vancouver' },
  { slug: 'dubai', label: 'Dubai' },
  { slug: 'singapore', label: 'Singapore' },
  { slug: 'sydney', label: 'Sydney' },
  { slug: 'melbourne', label: 'Melbourne' },
];

export const DATING_FEATURED_LOCATIONS: SeoDirectoryItem[] = [
  { slug: 'bangalore', label: 'Bangalore' },
  { slug: 'hyderabad', label: 'Hyderabad' },
  { slug: 'mumbai', label: 'Mumbai' },
  { slug: 'delhi', label: 'Delhi NCR' },
  { slug: 'pune', label: 'Pune' },
  { slug: 'chennai', label: 'Chennai' },
  { slug: 'london', label: 'London' },
  { slug: 'new-york', label: 'New York' },
  { slug: 'san-francisco', label: 'San Francisco' },
  { slug: 'toronto', label: 'Toronto' },
  { slug: 'dubai', label: 'Dubai' },
  { slug: 'singapore', label: 'Singapore' },
  { slug: 'sydney', label: 'Sydney' },
  { slug: 'tokyo', label: 'Tokyo' },
  { slug: 'seoul', label: 'Seoul' },
  { slug: 'berlin', label: 'Berlin' },
  { slug: 'paris', label: 'Paris' },
];

export const FEATURED_COMMUNITIES: SeoDirectoryItem[] = [
  { slug: 'brahmin', label: 'Brahmin' },
  { slug: 'iyer', label: 'Iyer' },
  { slug: 'iyengar', label: 'Iyengar' },
  { slug: 'reddy', label: 'Reddy' },
  { slug: 'kamma', label: 'Kamma' },
  { slug: 'kapu', label: 'Kapu' },
  { slug: 'nair', label: 'Nair' },
  { slug: 'ezhava', label: 'Ezhava' },
  { slug: 'muslim-sunni', label: 'Sunni Muslim' },
  { slug: 'christian-roman-catholic', label: 'Christian' },
  { slug: 'sikh-jat', label: 'Sikh Jat' },
  { slug: 'aggarwal', label: 'Aggarwal' },
  { slug: 'maratha', label: 'Maratha' },
  { slug: 'rajput', label: 'Rajput' },
  { slug: 'jain-shwetambar', label: 'Jain' },
];

export const FEATURED_PROFESSIONS: SeoDirectoryItem[] = [
  { slug: 'software-engineer', label: 'Software Engineer' },
  { slug: 'doctor', label: 'Doctor' },
  { slug: 'chartered-accountant', label: 'Chartered Accountant' },
  { slug: 'ias-ips', label: 'IAS / IPS Officer' },
  { slug: 'business-owner', label: 'Business Owner & Entrepreneur' },
  { slug: 'lawyer', label: 'Lawyer' },
  { slug: 'architect', label: 'Architect' },
  { slug: 'professor', label: 'Professor & Academic' },
];

export const MATRIMONY_FEATURED_INTENTS: SeoDirectoryItem[] = [
  { slug: 'safe-matrimony-for-women', label: 'Safe Matrimony for Women' },
  { slug: 'matrimony-for-working-women', label: 'Matrimony for Working Women' },
  { slug: 'privacy-first-matrimony-india', label: 'Privacy-First Matrimony in India' },
  { slug: 'selfie-verified-matrimony-profiles', label: 'Selfie-Verified Matrimony Profiles' },
  { slug: 'free-matrimony-chat-without-payment', label: 'Free Mutual-Match Matrimony Chat' },
  { slug: 'nri-matrimony-chat', label: 'NRI Matrimony Worldwide' },
  { slug: 'free-kundali-matching-online', label: 'Free 36-Guna Kundali Matching' },
  { slug: 'telugu-matrimony-free-chat', label: 'Telugu Matrimony' },
  { slug: 'tamil-matrimony-free-chat', label: 'Tamil Matrimony' },
  { slug: 'hindi-matrimony-free-chat', label: 'Hindi Matrimony' },
  { slug: 'kerala-matrimony-free-chat', label: 'Kerala Matrimony' },
  { slug: 'marathi-matrimony-free-chat', label: 'Marathi Matrimony' },
];

export const DATING_FEATURED_INTENTS: SeoDirectoryItem[] = [
  { slug: 'safe-dating-app-for-women', label: 'Safe Serious Matchmaking for Women' },
  { slug: 'women-first-dating-app', label: 'Women-First Intentional Dating' },
  { slug: 'anti-harassment-dating-app', label: 'Anti-Harassment Relationship App' },
  { slug: 'global-chat-with-verified-singles', label: 'Global Chat with Verified Singles' },
];

export const VALID_SEO_CATEGORIES = ['location', 'community', 'profession', 'intent'] as const;

export function getDirectoryItemsForCategory(
  mode: 'matrimony' | 'dating',
  category: string
): SeoDirectoryItem[] {
  const cat = category.toLowerCase();
  if (cat === 'location') {
    return mode === 'matrimony' ? MATRIMONY_FEATURED_LOCATIONS : DATING_FEATURED_LOCATIONS;
  }
  if (cat === 'community') {
    return mode === 'matrimony' ? FEATURED_COMMUNITIES : [];
  }
  if (cat === 'profession') {
    return mode === 'matrimony' ? FEATURED_PROFESSIONS : FEATURED_PROFESSIONS.slice(0, 4);
  }
  if (cat === 'intent') {
    return mode === 'matrimony' ? MATRIMONY_FEATURED_INTENTS : DATING_FEATURED_INTENTS;
  }
  return [];
}

export function isCuratedIndexableSlug(
  mode: 'matrimony' | 'dating',
  category: string,
  slug: string
): boolean {
  const normalizedSlug = slug.trim().toLowerCase();
  return getDirectoryItemsForCategory(mode, category).some((item) => item.slug === normalizedSlug);
}

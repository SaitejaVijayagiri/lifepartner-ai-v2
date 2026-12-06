export interface HomeFaqItem {
  question: string;
  answer: string;
}

export const HOME_FAQS: HomeFaqItem[] = [
  {
    question: 'Does LifePartner AI allow free chat for matrimony without forced paywalls?',
    answer:
      'Yes. Mutual matches can message and call inside the app for free without paying subscription unlock fees or exposing their private phone numbers.',
  },
  {
    question: 'How is LifePartner AI different from traditional matrimony websites?',
    answer:
      'We never sell user phone numbers to telemarketer call centers, clearly separate basic email confirmation from live selfie verification, let women keep photos blurred until accepted, and offer read-only family biodata links.',
  },
  {
    question: "How does LifePartner AI protect women's privacy and block scams?",
    answer:
      'Every profile has masked contact info, optional blurred photos, an AI Anti-Creep & Anti-Scam Shield that flags and masks harassment or financial requests, repeat-reporter auto-quarantine, and live selfie verification requirements for unlimited Women VIP messaging.',
  },
  {
    question: 'Can NRI singles in the USA, UK, Canada, UAE, and Australia use LifePartner AI?',
    answer:
      'Yes. LifePartner AI supports NRI and global matchmaking across 190+ countries including USA, UK, Canada, Australia, UAE, and Singapore with natural-language partner search.',
  },
  {
    question: 'How does AI Compatibility and Vedic Kundali matching work?',
    answer:
      'Our AI evaluates shared values, lifestyle, profession, education, and optional 36-Guna Vedic compatibility to highlight serious long-term matches.',
  },
  {
    question: 'Does LifePartner AI support Indian and global languages?',
    answer:
      'Yes. The interface supports Hindi, Telugu, Tamil, English, and major international languages for families and global NRI users.',
  },
];

export const MATRIMONY_COMPARISON_ROWS = [
  {
    feature: 'Registration, Match Discovery & Mutual-Match Chat',
    lifepartner: '₹0 Free Forever (No Paywall)',
    traditional: '₹4,000 – ₹12,000+ Pay-to-Reply',
  },
  {
    feature: 'Women Benefits & Safety Access',
    lifepartner: 'Free Lifetime Queen VIP + Privacy Lock',
    traditional: 'Limited Trial & Upsell Calls',
  },
  {
    feature: 'Telemarketer & Sales Call Protection',
    lifepartner: 'Zero Telemarketer Calls Guarantee',
    traditional: 'Daily Sales & Renewal Calls',
  },
  {
    feature: 'Photo & Contact Privacy Controls',
    lifepartner: 'Blur Photos Until Accepted + Masked Phone',
    traditional: 'Phone Numbers Sold or Exposed',
  },
  {
    feature: 'Vedic Kundali Milan (36 Gunas) + AI Compatibility',
    lifepartner: 'Free Instant 36-Guna + Values Match',
    traditional: 'Paid Horoscope Add-on Pack',
  },
  {
    feature: 'Family Involvement Without Leaking Chats',
    lifepartner: '1-Click Read-Only Family Biodata Link',
    traditional: 'Shared Passwords or PDF Exports',
  },
];

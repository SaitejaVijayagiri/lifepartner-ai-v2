import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Download LifePartner AI App (Android APK & PWA) | #1 Free Matrimony',
  description:
    'Install LifePartner AI as a fast Mobile Web App (iOS & Android PWA) or download the signed Android APK. Access #1 free matrimony chat, Women VIP safety shield, and AI compatibility anywhere.',
  alternates: {
    canonical: 'https://www.lifepartnerai.in/download',
  },
  openGraph: {
    title: 'Download LifePartner AI Free Matrimony App (Android & PWA)',
    description:
      'Instant installable web app & signed Android APK for privacy-first free matrimony and verified matchmaking.',
    url: 'https://www.lifepartnerai.in/download',
    siteName: 'LifePartner AI',
    type: 'website',
    images: ['https://www.lifepartnerai.in/opengraph-image'],
  },
};

export default function DownloadLayout({ children }: { children: React.ReactNode }) {
  return children;
}

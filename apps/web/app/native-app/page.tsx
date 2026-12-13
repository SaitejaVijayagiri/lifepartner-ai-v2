import type { Metadata } from 'next';
import NativeAppGate from '@/components/NativeAppGate';

export const metadata: Metadata = {
    title: 'LifePartner AI',
    robots: {
        index: false,
        follow: false,
    },
};

export default function NativeAppPage() {
    return <NativeAppGate />;
}

import { Metadata } from 'next';
import Link from 'next/link';
import StaticPageLayout from '@/components/StaticPageLayout';
import { CheckCircle, Coins, Crown, Shield, Sparkles, Zap } from 'lucide-react';

export const metadata: Metadata = {
    title: 'Pricing & Plans | LifePartner AI',
    description: 'Transparent INR pricing for LifePartner AI matchmaking plans, VIP Premium membership, LifePartner Coins, and Profile Boost. Instant digital fulfillment via authorized payment gateways.',
    keywords: ['lifepartner ai pricing', 'matrimony plans india', 'vip membership price', 'lifepartner coins'],
    alternates: {
        canonical: 'https://www.lifepartnerai.in/pricing',
    },
};

const COIN_BUNDLES = [
    {
        name: 'Starter Pack',
        coins: '100 Coins',
        price: '₹99',
        approx: 'One-time payment',
        description: 'Ideal for trying virtual gifts, direct icebreakers, or a profile boost.',
        features: ['100 LifePartner Coins', 'Instant wallet credit', 'Never expires while account is active'],
        highlight: false,
    },
    {
        name: 'Popular Pack',
        coins: '500 Coins',
        price: '₹399',
        approx: 'One-time payment',
        description: 'Best balance of value for active matchmaking and connecting faster.',
        features: ['500 LifePartner Coins', 'Instant wallet credit', 'Use across boosts, gifts & direct messages'],
        highlight: true,
    },
    {
        name: 'Pro Pack',
        coins: '1,000 Coins',
        price: '₹699',
        approx: 'One-time payment',
        description: 'Designed for members who want maximum visibility and direct outreach.',
        features: ['1,000 LifePartner Coins', 'Instant wallet credit', 'Lowest effective price per coin'],
        highlight: false,
    },
];

export default function PricingPage() {
    return (
        <StaticPageLayout>
            <div className="max-w-6xl mx-auto px-4 py-12 md:py-16 space-y-14 hide-in-native-app">
                {/* Header */}
                <div className="text-center max-w-3xl mx-auto space-y-4">
                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                        <Shield size={14} />
                        <span>Transparent INR Pricing &bull; Instant Digital Fulfillment</span>
                    </div>
                    <h1 className="text-3xl md:text-5xl font-extrabold text-gray-900 dark:text-white tracking-tight">
                        Simple, Honest Pricing
                    </h1>
                    <p className="text-gray-600 dark:text-gray-300 text-base md:text-lg leading-relaxed">
                        LifePartner AI is a serious AI-assisted matrimony and matchmaking platform for adults (18+). Core matchmaking is free to start, with optional one-time digital upgrades. No hidden auto-debits.
                    </p>
                </div>

                {/* Membership Plans */}
                <section className="space-y-6">
                    <div className="text-center">
                        <h2 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">Membership Plans</h2>
                        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">All prices are listed in Indian Rupees (INR), inclusive of applicable taxes.</p>
                    </div>

                    <div className="grid md:grid-cols-3 gap-6">
                        {/* Free Plan */}
                        <div className="bg-white dark:bg-gray-950 rounded-3xl p-7 border border-gray-200 dark:border-gray-800 flex flex-col justify-between shadow-sm">
                            <div className="space-y-4">
                                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-gray-800 text-slate-700 dark:text-gray-200 flex items-center justify-center">
                                    <Sparkles size={24} />
                                </div>
                                <div>
                                    <h3 className="text-xl font-bold text-gray-900 dark:text-white">Free Member</h3>
                                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Get started with AI-matched profiles.</p>
                                </div>
                                <div className="pt-2">
                                    <span className="text-4xl font-extrabold text-gray-900 dark:text-white">₹0</span>
                                    <span className="text-sm text-gray-500 dark:text-gray-400 ml-1">forever</span>
                                </div>
                                <ul className="space-y-2.5 text-sm text-gray-700 dark:text-gray-300 pt-2">
                                    <li className="flex items-start gap-2"><CheckCircle size={16} className="text-emerald-500 mt-0.5 shrink-0" />Create verified profile &amp; preferences</li>
                                    <li className="flex items-start gap-2"><CheckCircle size={16} className="text-emerald-500 mt-0.5 shrink-0" />AI compatibility &amp; Kundali matching</li>
                                    <li className="flex items-start gap-2"><CheckCircle size={16} className="text-emerald-500 mt-0.5 shrink-0" />Chat with mutual matches</li>
                                    <li className="flex items-start gap-2"><CheckCircle size={16} className="text-emerald-500 mt-0.5 shrink-0" />Earn free Coins via daily activities &amp; referrals</li>
                                </ul>
                            </div>
                            <Link
                                href="/register"
                                className="mt-8 block text-center w-full py-3 rounded-xl font-semibold border border-gray-300 dark:border-gray-700 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-900 transition-colors"
                            >
                                Sign Up Free
                            </Link>
                        </div>

                        {/* VIP Premium */}
                        <div className="bg-gradient-to-br from-indigo-600 via-purple-600 to-indigo-700 text-white rounded-3xl p-7 border border-indigo-400/40 flex flex-col justify-between shadow-xl relative overflow-hidden">
                            <div className="absolute top-4 right-4 bg-amber-400 text-slate-950 text-[11px] font-extrabold px-3 py-1 rounded-full">
                                BEST VALUE
                            </div>
                            <div className="space-y-4">
                                <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center">
                                    <Crown size={24} className="text-amber-300" />
                                </div>
                                <div>
                                    <h3 className="text-xl font-bold">VIP Premium Membership</h3>
                                    <p className="text-sm text-indigo-100 mt-1">1-year one-time pass &mdash; no auto-renewal.</p>
                                </div>
                                <div className="pt-2">
                                    <span className="text-4xl font-extrabold">₹499</span>
                                    <span className="text-sm text-indigo-100 ml-1">/ year (one-time)</span>
                                </div>
                                <ul className="space-y-2.5 text-sm text-indigo-50 pt-2">
                                    <li className="flex items-start gap-2"><CheckCircle size={16} className="text-amber-300 mt-0.5 shrink-0" />Unlimited profile views</li>
                                    <li className="flex items-start gap-2"><CheckCircle size={16} className="text-amber-300 mt-0.5 shrink-0" />See who liked your profile</li>
                                    <li className="flex items-start gap-2"><CheckCircle size={16} className="text-amber-300 mt-0.5 shrink-0" />5 Super Likes per day</li>
                                    <li className="flex items-start gap-2"><CheckCircle size={16} className="text-amber-300 mt-0.5 shrink-0" />Safe contact sharing &amp; AI relationship chat</li>
                                    <li className="flex items-start gap-2"><CheckCircle size={16} className="text-amber-300 mt-0.5 shrink-0" />Instant activation on payment confirmation</li>
                                </ul>
                            </div>
                            <Link
                                href="/register"
                                className="mt-8 block text-center w-full py-3 rounded-xl font-bold bg-white text-indigo-700 hover:bg-indigo-50 transition-colors shadow-md"
                            >
                                Get Started on Web
                            </Link>
                        </div>

                        {/* Queen VIP for Women */}
                        <div className="bg-white dark:bg-gray-950 rounded-3xl p-7 border border-pink-200 dark:border-pink-900/60 flex flex-col justify-between shadow-sm">
                            <div className="space-y-4">
                                <div className="w-12 h-12 rounded-2xl bg-pink-50 dark:bg-pink-950/50 text-pink-600 dark:text-pink-400 flex items-center justify-center">
                                    <Shield size={24} />
                                </div>
                                <div>
                                    <h3 className="text-xl font-bold text-gray-900 dark:text-white">Queen VIP (Women)</h3>
                                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Complimentary lifetime VIP for verified women.</p>
                                </div>
                                <div className="pt-2">
                                    <span className="text-4xl font-extrabold text-pink-600 dark:text-pink-400">₹0</span>
                                    <span className="text-sm text-gray-500 dark:text-gray-400 ml-1">lifetime free</span>
                                </div>
                                <ul className="space-y-2.5 text-sm text-gray-700 dark:text-gray-300 pt-2">
                                    <li className="flex items-start gap-2"><CheckCircle size={16} className="text-pink-500 mt-0.5 shrink-0" />Full VIP features included at zero cost</li>
                                    <li className="flex items-start gap-2"><CheckCircle size={16} className="text-pink-500 mt-0.5 shrink-0" />Blurred-photo privacy controls</li>
                                    <li className="flex items-start gap-2"><CheckCircle size={16} className="text-pink-500 mt-0.5 shrink-0" />Priority safety &amp; moderation desk</li>
                                    <li className="flex items-start gap-2"><CheckCircle size={16} className="text-pink-500 mt-0.5 shrink-0" />Selfie-verified member community</li>
                                </ul>
                            </div>
                            <Link
                                href="/for-women"
                                className="mt-8 block text-center w-full py-3 rounded-xl font-semibold bg-pink-600 hover:bg-pink-700 text-white transition-colors"
                            >
                                Learn More
                            </Link>
                        </div>
                    </div>
                </section>

                {/* Coin Bundles */}
                <section className="space-y-6">
                    <div className="text-center">
                        <h2 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white">LifePartner Coins (Optional Add-Ons)</h2>
                        <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 max-w-2xl mx-auto">
                            Digital credits used strictly inside LifePartner AI for profile boosts (50 Coins), virtual gifts (10&ndash;100 Coins), and instant direct message passes. Coins have no cash value and are non-transferable.
                        </p>
                    </div>

                    <div className="grid md:grid-cols-3 gap-6">
                        {COIN_BUNDLES.map((bundle) => (
                            <div
                                key={bundle.name}
                                className={`bg-white dark:bg-gray-950 rounded-3xl p-6 border flex flex-col justify-between shadow-sm ${
                                    bundle.highlight
                                        ? 'border-amber-400 ring-2 ring-amber-400/20'
                                        : 'border-gray-200 dark:border-gray-800'
                                }`}
                            >
                                <div className="space-y-3">
                                    <div className="flex items-center justify-between">
                                        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-600 dark:text-amber-400">
                                            <Coins size={18} />
                                            {bundle.coins}
                                        </span>
                                        {bundle.highlight && (
                                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                                                Popular
                                            </span>
                                        )}
                                    </div>
                                    <h3 className="text-xl font-bold text-gray-900 dark:text-white">{bundle.name}</h3>
                                    <p className="text-3xl font-extrabold text-gray-900 dark:text-white">{bundle.price}</p>
                                    <p className="text-xs text-gray-500 dark:text-gray-400">{bundle.approx}</p>
                                    <p className="text-sm text-gray-600 dark:text-gray-300 pt-1">{bundle.description}</p>
                                    <ul className="space-y-2 text-sm text-gray-700 dark:text-gray-300 pt-2">
                                        {bundle.features.map((f) => (
                                            <li key={f} className="flex items-start gap-2">
                                                <CheckCircle size={15} className="text-emerald-500 mt-0.5 shrink-0" />
                                                <span>{f}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Direct Profile Boost */}
                    <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/60 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-3.5">
                            <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                                <Zap size={22} />
                            </div>
                            <div>
                                <h3 className="font-bold text-gray-900 dark:text-white">Single Profile Boost (30 Minutes)</h3>
                                <p className="text-sm text-gray-600 dark:text-gray-300">Places your profile at the top of match discovery for 30 minutes.</p>
                            </div>
                        </div>
                        <div className="text-left sm:text-right shrink-0">
                            <p className="text-2xl font-extrabold text-gray-900 dark:text-white">₹50</p>
                            <p className="text-xs text-gray-500 dark:text-gray-400">or 50 Coins</p>
                        </div>
                    </div>
                </section>

                {/* Billing & Fulfillment Disclosures */}
                <section className="bg-white dark:bg-gray-950 rounded-3xl p-7 border border-gray-200 dark:border-gray-800 space-y-4">
                    <h2 className="text-xl font-bold text-gray-900 dark:text-white">Billing, Delivery &amp; Payment Policies</h2>
                    <div className="grid md:grid-cols-2 gap-6 text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
                        <div className="space-y-2">
                            <p>
                                <strong>Instant Digital Fulfillment:</strong> All purchased Coins, Profile Boosts, and VIP Premium memberships are digital services credited to your registered LifePartner AI account immediately after successful payment verification.
                            </p>
                            <p>
                                <strong>Authorized Payment Partners:</strong> Web checkouts are securely processed via authorized payment providers (<strong>Razorpay</strong> for India UPI, Debit/Credit Cards, and Net Banking; <strong>PayPal</strong> for international USD payments). We do not store card numbers, CVVs, or UPI PINs on our servers.
                            </p>
                        </div>
                        <div className="space-y-2">
                            <p>
                                <strong>Refunds &amp; Failed Transactions:</strong> Activated digital items are non-refundable. In the event of a debited-but-not-credited transaction, refunds are initiated to the original payment method within 48 hours and settle in 5&ndash;7 business days.
                            </p>
                            <p className="pt-1 flex flex-wrap gap-x-4 gap-y-2 font-semibold text-indigo-600 dark:text-indigo-400">
                                <Link href="/refund-policy" className="hover:underline">Refund &amp; Cancellation Policy</Link>
                                <Link href="/terms" className="hover:underline">Terms of Service</Link>
                                <Link href="/privacy" className="hover:underline">Privacy Policy</Link>
                                <Link href="/contact" className="hover:underline">Contact Support</Link>
                            </p>
                        </div>
                    </div>
                    <div className="pt-4 border-t border-gray-100 dark:border-gray-800 text-xs text-gray-500 dark:text-gray-400 flex flex-wrap gap-x-6 gap-y-1">
                        <span><strong>Entity:</strong> LifePartner AI (Online Matrimony &amp; Matchmaking Service)</span>
                        <span><strong>Udyam:</strong> UDYAM-TS-03-0090464</span>
                        <span><strong>Support:</strong> <a href="mailto:lifepartnerai.in@gmail.com" className="text-indigo-600 dark:text-indigo-400 hover:underline">lifepartnerai.in@gmail.com</a> &bull; +91 9014836399</span>
                        <span><strong>Address:</strong> 1-2-11, Near Bus stand, Mainroad, Opposite Union Bank, Jammikunta, Karimnagar, Telangana 505122, India</span>
                    </div>
                </section>
            </div>
        </StaticPageLayout>
    );
}

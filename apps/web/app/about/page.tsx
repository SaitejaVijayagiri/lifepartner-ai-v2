import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import Link from 'next/link';
import { ShieldCheck, Mail, Users, Heart, Lock, CheckCircle, Sparkles } from 'lucide-react';
import { Metadata } from 'next';
import Script from 'next/script';

export const metadata: Metadata = {
    title: 'About Our Mission | Founder Saiteja Vijayagiri | LifePartner AI',
    description: "Learn how Founder Saiteja Vijayagiri built LifePartner AI — an Udyam-registered, privacy-first online matrimony and AI matchmaking platform with free core chat and optional digital upgrades.",
    keywords: ['about lifepartner ai', 'matrimony platform india', 'saiteja founder matrimony', 'saiteja vijayagiri', 'privacy first matchmaking', 'verified matrimony', 'lifepartner ai udyam'],
    alternates: {
        canonical: 'https://www.lifepartnerai.in/about',
    }
};

export default function AboutPage() {
    const jsonLdFounder = {
        "@context": "https://schema.org",
        "@type": "Person",
        "name": "Saiteja",
        "jobTitle": "Founder & Lead Developer",
        "worksFor": {
            "@type": "Organization",
            "name": "LifePartner AI",
            "url": "https://www.lifepartnerai.in"
        },
        "url": "https://www.lifepartnerai.in/about",
        "sameAs": [
            "https://www.lifepartnerai.in"
        ],
        "description": "Founder & CEO of LifePartner AI, an Udyam-registered AI-powered matrimony and privacy-first matchmaking platform."
    };

    return (
        <div className="min-h-screen bg-white dark:bg-gray-900 font-sans text-gray-900 dark:text-gray-100">
            <Script
                id="founder-schema"
                type="application/ld+json"
                dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdFounder) }}
            />
            <Navbar />

            <main className="pt-28 md:pt-36 pb-20">
                <div className="max-w-4xl mx-auto px-6">
                    {/* Mission Header */}
                    <div className="text-center mb-12 md:mb-16">
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-xs font-bold uppercase tracking-wider mb-4 border border-indigo-100 dark:border-indigo-900/50">
                            <Sparkles size={14} /> Our Mission & Vision
                        </div>
                        <h1 className="text-4xl md:text-6xl font-heading font-bold mb-6 text-gray-900 dark:text-white tracking-tight">
                            Our Mission
                        </h1>
                        <p className="text-lg md:text-xl text-gray-600 dark:text-gray-300 leading-relaxed max-w-2xl mx-auto">
                            We are building a <b>privacy-first, AI-powered, and transparent online matrimony &amp; matchmaking platform</b> &mdash; free to start, with optional one-time digital upgrades.
                        </p>
                    </div>

                    {/* Founder Card Showcase */}
                    <div className="mb-16 bg-gradient-to-br from-indigo-50/80 via-white to-purple-50/80 dark:from-gray-950 dark:via-gray-900 dark:to-indigo-950/40 p-8 md:p-12 rounded-3xl border border-indigo-100 dark:border-indigo-900/40 shadow-xl">
                        <div className="mb-6 pb-6 border-b border-gray-200/60 dark:border-gray-800">
                            <span className="inline-block px-3 py-1 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-xs font-extrabold uppercase tracking-wider mb-2">
                                Message From The Founder
                            </span>
                            <h2 className="text-3xl font-bold text-gray-900 dark:text-white mb-1 flex items-center gap-2">
                                Saiteja
                                <span title="Verified Founder & Lead Architect"><ShieldCheck size={22} className="text-green-500" /></span>
                            </h2>
                            <p className="text-sm font-semibold text-indigo-600 dark:text-indigo-400 mb-3">
                                Founder & Lead Architect, LifePartner AI
                            </p>
                            <p className="text-base text-gray-600 dark:text-gray-300 leading-relaxed italic">
                                "I created LifePartner AI to empower verified singles worldwide to find meaningful relationships without financial barriers or privacy risks."
                            </p>
                        </div>

                        {/* Founder Story Paragraphs */}
                        <div className="space-y-6 text-base md:text-lg text-gray-700 dark:text-gray-300 leading-relaxed border-t border-gray-200/60 dark:border-gray-800 pt-8">
                            <h3 className="text-2xl font-bold text-gray-900 dark:text-white">Why I Built LifePartner AI</h3>
                            <p>
                                Like many individuals seeking a life partner, I was deeply frustrated with traditional matrimony sites and dating apps.
                                They are crowded with fake profiles, paywalls charging thousands of rupees just to unlock contact details, and endless swiping without genuine intent.
                            </p>
                            <p>
                                <b>LifePartner AI was created to solve these exact pain points.</b>
                            </p>
                            <p>
                                I engineered this platform to leverage state-of-the-art AI technology and human verification so real people can connect for serious matrimony and marriage—free to start, transparent, and privacy-protected.
                            </p>
                            
                            {/* Founder Promises Grid */}
                            <div className="bg-white dark:bg-gray-900 p-6 rounded-2xl border border-indigo-100 dark:border-indigo-900/50 shadow-md mt-6">
                                <h4 className="font-bold text-indigo-900 dark:text-indigo-300 text-lg mb-4 flex items-center gap-2">
                                    <CheckCircle className="text-indigo-600 dark:text-indigo-400" size={20} /> My Direct Promises to You:
                                </h4>
                                <ul className="grid sm:grid-cols-2 gap-4 text-sm md:text-base text-gray-800 dark:text-gray-300">
                                    <li className="flex items-center gap-3 p-2 rounded-xl bg-green-50/50 dark:bg-green-950/20 border border-green-100 dark:border-green-900/30">
                                        <ShieldCheck size={20} className="text-green-600 dark:text-green-400 shrink-0" />
                                        <span><b>Active Anti-Fake Verification:</b> Email OTP, selfie checks &amp; AI moderation.</span>
                                    </li>
                                    <li className="flex items-center gap-3 p-2 rounded-xl bg-pink-50/50 dark:bg-pink-950/20 border border-pink-100 dark:border-pink-900/30">
                                        <Heart size={20} className="text-pink-600 dark:text-pink-400 shrink-0" />
                                        <span><b>Free Core Chat:</b> Mutual-match messaging free, plus complimentary Queen VIP for women.</span>
                                    </li>
                                    <li className="flex items-center gap-3 p-2 rounded-xl bg-purple-50/50 dark:bg-purple-950/20 border border-purple-100 dark:border-purple-900/30">
                                        <Lock size={20} className="text-purple-600 dark:text-purple-400 shrink-0" />
                                        <span><b>Protected Snaps:</b> Screenshot protection active for photos.</span>
                                    </li>
                                    <li className="flex items-center gap-3 p-2 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/30">
                                        <Users size={20} className="text-blue-600 dark:text-blue-400 shrink-0" />
                                        <span><b>Community First:</b> Focused on long-term compatibility.</span>
                                    </li>
                                </ul>
                            </div>
                        </div>
                    </div>

                    {/* Editorial Standards & Author Review Note */}
                    <div className="bg-indigo-50/50 dark:bg-indigo-950/20 rounded-3xl p-8 border border-indigo-100 dark:border-indigo-900/40 mb-12">
                        <h2 className="text-xl md:text-2xl font-bold mb-3 text-gray-900 dark:text-white flex items-center gap-2">
                            <ShieldCheck className="text-indigo-600 dark:text-indigo-400" size={22} />
                            Editorial Standards &amp; Content Review
                        </h2>
                        <p className="text-sm md:text-base text-gray-700 dark:text-gray-300 leading-relaxed mb-3">
                            Every guide published in the LifePartner AI Blog is researched, edited, and reviewed for accuracy, safety, and cultural relevance by <b>Saiteja Vijayagiri (Founder &amp; Editorial Lead)</b> and our product safety team before appearing in our public library.
                        </p>
                        <p className="text-sm md:text-base text-gray-700 dark:text-gray-300 leading-relaxed">
                            Our articles cover online matchmaking safety, privacy protection, family communication, and compatibility education — never fabricated testimonials or medical/legal advice. Found an error or want to suggest a topic? Reach us via our{' '}
                            <Link href="/contact" className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">Contact page</Link>.
                        </p>
                    </div>

                    {/* Join Community CTA */}
                    <div className="bg-gray-50 dark:bg-gray-800/40 rounded-3xl p-8 md:p-14 text-center border border-gray-100 dark:border-gray-800 shadow-sm mb-16">
                        <h2 className="text-2xl md:text-3xl font-bold mb-4 text-gray-900 dark:text-white">Join Our Growing Community</h2>
                        <p className="text-gray-600 dark:text-gray-300 mb-8 max-w-xl mx-auto text-base md:text-lg leading-relaxed">
                            Whether you have feedback, feature suggestions, or just want to say hello, we'd love to hear from you. Register today and start finding matches for free!
                        </p>
                        <div className="flex flex-col sm:flex-row justify-center items-center gap-4">
                            <Link href="/register?new=true" className="inline-flex items-center justify-center px-8 py-4 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl transition-all shadow-md shadow-indigo-200/50 hover:shadow-lg hover:scale-105 cursor-pointer w-full sm:w-auto text-center">
                                Create Free Account
                            </Link>
                            <a href="mailto:lifepartnerai.in@gmail.com" className="flex items-center justify-center gap-3 px-8 py-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-xl font-bold text-gray-800 dark:text-gray-200 hover:shadow-lg transition-all hover:bg-gray-50 dark:hover:bg-gray-800 group w-full sm:w-auto text-center">
                                <Mail className="group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors" /> lifepartnerai.in@gmail.com
                            </a>
                        </div>
                    </div>

                    {/* Registered Business Details */}
                    <div className="bg-white dark:bg-gray-950 rounded-3xl p-7 border border-gray-200 dark:border-gray-800 shadow-sm mb-14 text-sm text-gray-700 dark:text-gray-300">
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-3">Registered Business Information</h3>
                        <div className="grid sm:grid-cols-2 gap-3">
                            <p><strong>Entity / Brand:</strong> LifePartner AI (Online Matrimony &amp; Matchmaking Service)</p>
                            <p><strong>Udyam Registration:</strong> UDYAM-TS-03-0090464</p>
                            <p><strong>Email:</strong> <a href="mailto:lifepartnerai.in@gmail.com" className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">lifepartnerai.in@gmail.com</a></p>
                            <p><strong>Phone:</strong> <a href="tel:+919014836399" className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">+91 9014836399</a></p>
                            <p className="sm:col-span-2"><strong>Registered Office:</strong> 1-2-11, Near Bus stand, Mainroad, Opposite Union Bank, Jammikunta, Karimnagar, Telangana 505122, India</p>
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-2 mt-4 pt-4 border-t border-gray-100 dark:border-gray-800 font-semibold text-indigo-600 dark:text-indigo-400">
                            <Link href="/pricing" className="hover:underline">Pricing &amp; Plans</Link>
                            <Link href="/refund-policy" className="hover:underline">Refund Policy</Link>
                            <Link href="/terms" className="hover:underline">Terms of Service</Link>
                            <Link href="/privacy" className="hover:underline">Privacy Policy</Link>
                            <Link href="/contact" className="hover:underline">Contact Us</Link>
                        </div>
                    </div>

                    {/* We Are Hiring / Contact Section */}
                    <div className="text-center">
                        <span className="inline-block py-1 px-3 rounded-full bg-purple-100 dark:bg-purple-950/50 text-purple-600 dark:text-purple-300 text-xs font-bold uppercase tracking-wider mb-3">We Are Hiring</span>
                        <h3 className="text-2xl font-bold mb-3 text-gray-900 dark:text-white">Want to build this with me?</h3>
                        <p className="text-gray-600 dark:text-gray-400 max-w-xl mx-auto mb-6 text-sm md:text-base">
                            If you are a developer, marketer, or problem solver who wants to build safer, modern online matrimony, reach out directly.
                        </p>
                        <p className="font-semibold text-indigo-700 dark:text-indigo-400 text-base">
                            Send your resume or say "Hi" to <a href="mailto:lifepartnerai.in@gmail.com" className="underline hover:text-indigo-600 dark:hover:text-indigo-300">lifepartnerai.in@gmail.com</a>
                        </p>
                    </div>

                </div>
            </main>

            <Footer />
        </div>
    );
}

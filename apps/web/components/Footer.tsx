import Link from 'next/link';
import { Twitter, Instagram, Linkedin, Facebook, Youtube, Heart } from 'lucide-react';

export default function Footer() {
    const currentYear = new Date().getFullYear();

    return (
        <footer className="bg-gray-900 text-white pt-16 pb-24 sm:pb-12 px-4 hide-in-native-app">
            <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-12 mb-12">
                {/* Brand Column */}
                <div className="md:col-span-1">
                    <div className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-indigo-400 to-purple-400 mb-4">
                        LifePartner AI
                    </div>
                    <p className="text-gray-400 text-sm leading-relaxed">
                        Revolutionizing matchmaking with AI that understands your values, not just your bio data.
                    </p>
                </div>

                {/* Company Column */}
                <div>
                    <h4 className="font-bold text-lg mb-4 text-gray-100">Company</h4>
                    <ul className="space-y-2 text-gray-400 text-sm">
                        <li><Link href="/for-women" className="text-pink-400 font-bold hover:text-pink-300 transition-colors">👑 For Women (VIP Free)</Link></li>
                        <li><Link href="/download" className="text-purple-400 font-bold hover:text-purple-300 transition-colors">📱 Mobile Web &amp; Android APK</Link></li>
                        <li><Link href="/about" className="hover:text-indigo-400 transition-colors">About Us</Link></li>
                        <li><Link href="/pricing" className="hover:text-indigo-400 transition-colors">Pricing &amp; Plans</Link></li>
                        <li><Link href="/careers" className="hover:text-indigo-400 transition-colors">Careers</Link></li>
                        <li><Link href="/contact" className="hover:text-indigo-400 transition-colors">Contact</Link></li>
                        <li><Link href="/blog" className="hover:text-indigo-400 transition-colors">Blog</Link></li>
                    </ul>
                </div>

                {/* Legal Column */}
                <div>
                    <h4 className="font-bold text-lg mb-4 text-gray-100">Legal</h4>
                    <ul className="space-y-2 text-gray-400 text-sm">
                        <li><Link href="/privacy" className="hover:text-indigo-400 transition-colors">Privacy Policy</Link></li>
                        <li><Link href="/child-safety" className="hover:text-indigo-400 transition-colors font-semibold text-rose-300">Child Safety Standards</Link></li>
                        <li><Link href="/terms" className="hover:text-indigo-400 transition-colors">Terms of Service</Link></li>
                        <li><Link href="/refund-policy" className="hover:text-indigo-400 transition-colors">Refund & Cancellation Policy</Link></li>
                        <li><Link href="/safety" className="hover:text-indigo-400 transition-colors">Safety Tips</Link></li>
                        <li><Link href="/guidelines" className="hover:text-indigo-400 transition-colors">Community Guidelines</Link></li>
                    </ul>
                </div>

                {/* Social Column */}
                <div>
                    <h4 className="font-bold text-lg mb-4 text-gray-100">Connect</h4>
                    <div className="flex gap-4 mb-6">
                        <a href="https://www.instagram.com/lifepartnerai.in?utm_source=qr&igsh=MXVrdGhpeWd0ZHNkMw==" target="_blank" rel="noopener noreferrer" aria-label="LifePartner AI on Instagram" className="p-2 bg-gray-800 rounded-full hover:bg-pink-600 transition-colors group">
                            <Instagram size={20} className="text-gray-300 group-hover:text-white" />
                        </a>
                        <a href="https://www.youtube.com/@lifepartnerai" target="_blank" rel="noopener noreferrer" aria-label="LifePartner AI on YouTube" className="p-2 bg-gray-800 rounded-full hover:bg-red-600 transition-colors group">
                            <Youtube size={20} className="text-gray-300 group-hover:text-white" />
                        </a>
                    </div>
                    <p className="text-gray-500 text-xs">
                        Follow us for safety guides and serious matchmaking tips.
                    </p>
                </div>
            </div>

            {/* Programmatic SEO Links Section */}
            <div className="border-t border-gray-800 pt-8 mt-12 grid grid-cols-2 md:grid-cols-5 gap-8 text-xs text-gray-400 max-w-6xl mx-auto">
                <div>
                    <h5 className="font-bold text-gray-200 mb-3 uppercase tracking-wider">Matrimony by City</h5>
                    <ul className="space-y-1.5">
                        <li><Link href="/matrimony/location/london" className="hover:text-indigo-400 transition-colors">London NRI Matrimony</Link></li>
                        <li><Link href="/matrimony/location/new-york" className="hover:text-indigo-400 transition-colors">New York Matrimony</Link></li>
                        <li><Link href="/matrimony/location/toronto" className="hover:text-indigo-400 transition-colors">Toronto NRI Matrimony</Link></li>
                        <li><Link href="/matrimony/location/sydney" className="hover:text-indigo-400 transition-colors">Sydney Matrimony</Link></li>
                        <li><Link href="/matrimony/location/dubai" className="hover:text-indigo-400 transition-colors">Dubai NRI Matrimony</Link></li>
                        <li><Link href="/matrimony/location/bangalore" className="hover:text-indigo-400 transition-colors">Bangalore Matrimony</Link></li>
                        <li><Link href="/matrimony/location/hyderabad" className="hover:text-indigo-400 transition-colors">Hyderabad Matrimony</Link></li>
                    </ul>
                </div>
                <div>
                    <h5 className="font-bold text-gray-200 mb-3 uppercase tracking-wider">Worldwide Matchmaking</h5>
                    <ul className="space-y-1.5">
                        <li><Link href="/india" className="text-emerald-400 font-semibold hover:text-emerald-300 transition-colors">🇮🇳 India Matrimony</Link></li>
                        <li><Link href="/matrimony" className="text-rose-400 font-semibold hover:text-rose-300 transition-colors">💍 Worldwide Matrimony</Link></li>
                        <li><Link href="/international-men" className="text-purple-400 font-semibold hover:text-purple-300 transition-colors">🌍 Global Verified Matches</Link></li>
                        <li><Link href="/japan" className="hover:text-pink-400 transition-colors">🇯🇵 Japan (日本)</Link></li>
                        <li><Link href="/korea" className="hover:text-pink-400 transition-colors">🇰🇷 Korea (한국)</Link></li>
                        <li><Link href="/singapore" className="hover:text-pink-400 transition-colors">🇸🇬 Singapore Singles</Link></li>
                        <li><Link href="/thailand" className="hover:text-pink-400 transition-colors">🇹🇭 Thailand (ไทย)</Link></li>
                        <li><Link href="/malaysia" className="hover:text-pink-400 transition-colors">🇲🇾 Malaysia (Melayu)</Link></li>
                        <li><Link href="/indonesia" className="hover:text-pink-400 transition-colors">🇮🇩 Indonesia (Taaruf)</Link></li>
                        <li><Link href="/russia" className="hover:text-pink-400 transition-colors">🇷🇺 Russia (Россия)</Link></li>
                        <li><Link href="/usa" className="hover:text-pink-400 transition-colors">🇺🇸 United States</Link></li>
                        <li><Link href="/uk" className="hover:text-pink-400 transition-colors">🇬🇧 United Kingdom</Link></li>
                        <li><Link href="/canada" className="hover:text-pink-400 transition-colors">🇨🇦 Canada Singles</Link></li>
                        <li><Link href="/australia" className="hover:text-pink-400 transition-colors">🇦🇺 Australia</Link></li>
                        <li><Link href="/philippines" className="hover:text-pink-400 transition-colors">🇵🇭 Philippines (Filipinas)</Link></li>
                        <li><Link href="/vietnam" className="hover:text-pink-400 transition-colors">🇻🇳 Vietnam (Việt Nam)</Link></li>
                        <li><Link href="/brazil" className="hover:text-pink-400 transition-colors">🇧🇷 Brazil (Brasil)</Link></li>
                        <li><Link href="/germany" className="hover:text-pink-400 transition-colors">🇩🇪 Germany (Deutschland)</Link></li>
                        <li><Link href="/france" className="hover:text-pink-400 transition-colors">🇫🇷 France</Link></li>
                        <li><Link href="/uae" className="hover:text-pink-400 transition-colors">🇦🇪 UAE & Dubai</Link></li>
                    </ul>
                </div>
                <div>
                    <h5 className="font-bold text-gray-200 mb-3 uppercase tracking-wider">Top Communities &amp; Languages</h5>
                    <ul className="space-y-1.5">
                        <li><Link href="/matrimony/community/reddy" className="hover:text-indigo-400 transition-colors">Reddy Matrimony</Link></li>
                        <li><Link href="/matrimony/community/kamma" className="hover:text-indigo-400 transition-colors">Kamma Matrimony</Link></li>
                        <li><Link href="/matrimony/community/brahmin" className="hover:text-indigo-400 transition-colors">Brahmin Matrimony</Link></li>
                        <li><Link href="/matrimony/community/nair" className="hover:text-indigo-400 transition-colors">Nair Matrimony</Link></li>
                        <li><Link href="/matrimony/community/iyer" className="hover:text-indigo-400 transition-colors">Iyer Matrimony</Link></li>
                        <li><Link href="/matrimony/intent/telugu-matrimony-free-chat" className="hover:text-indigo-400 transition-colors">Telugu Free Matrimony</Link></li>
                        <li><Link href="/matrimony/intent/tamil-matrimony-free-chat" className="hover:text-indigo-400 transition-colors">Tamil Free Matrimony</Link></li>
                        <li><Link href="/matrimony/intent/hindi-matrimony-free-chat" className="hover:text-indigo-400 transition-colors">Hindi Free Matrimony</Link></li>
                    </ul>
                </div>
                <div>
                    <h5 className="font-bold text-gray-200 mb-3 uppercase tracking-wider">By Profession</h5>
                    <ul className="space-y-1.5">
                        <li><Link href="/matrimony/profession/software-engineer" className="hover:text-indigo-400 transition-colors">Software Engineer Matrimony</Link></li>
                        <li><Link href="/matrimony/profession/doctor" className="hover:text-indigo-400 transition-colors">Doctor Matrimony</Link></li>
                        <li><Link href="/matrimony/profession/ias-ips" className="hover:text-indigo-400 transition-colors">IAS / IPS Matrimony</Link></li>
                        <li><Link href="/matrimony/profession/chartered-accountant" className="hover:text-indigo-400 transition-colors">CA Matrimony</Link></li>
                        <li><Link href="/matrimony/profession/business-owner" className="hover:text-indigo-400 transition-colors">Business Owner Matrimony</Link></li>
                    </ul>
                </div>
                <div>
                    <h5 className="font-bold text-gray-200 mb-3 uppercase tracking-wider">Free Matrimony &amp; Safety</h5>
                    <ul className="space-y-1.5">
                        <li><Link href="/free-matrimony" className="text-emerald-400 font-bold hover:text-emerald-300 transition-colors">💍 #1 Free Matrimony App</Link></li>
                        <li><Link href="/kundli-matching" className="text-amber-400 font-bold hover:text-amber-300 transition-colors">✨ Free 36-Guna Kundali</Link></li>
                        <li><Link href="/for-women" className="text-pink-400 font-bold hover:text-pink-300 transition-colors">👑 For Women (VIP Free)</Link></li>
                        <li><Link href="/safety" className="text-emerald-400 hover:text-emerald-300 transition-colors">🛡️ Women&apos;s Safety Kit</Link></li>
                        <li><Link href="/matrimony/intent/safe-matrimony-for-women" className="hover:text-indigo-400 transition-colors">Safe Matrimony for Women</Link></li>
                        <li><Link href="/matrimony/intent/privacy-first-matrimony-india" className="hover:text-indigo-400 transition-colors">Privacy-First Matrimony</Link></li>
                        <li><Link href="/matrimony/intent/selfie-verified-matrimony-profiles" className="hover:text-indigo-400 transition-colors">Selfie-Verified Profiles</Link></li>
                        <li><Link href="/matrimony/intent/nri-matrimony-chat" className="hover:text-indigo-400 transition-colors">NRI Matrimony</Link></li>
                        <li><Link href="/matrimony/intent/free-matrimony-chat-without-payment" className="hover:text-indigo-400 transition-colors">Free Direct Chat</Link></li>
                        <li><Link href="/ai-matchmaking-platform" className="hover:text-indigo-400 transition-colors">AI Matchmaking Platform</Link></li>
                        <li><Link href="/find-a-life-partner-online" className="hover:text-indigo-400 transition-colors">Find a Life Partner Online</Link></li>
                        <li><Link href="/serious-relationship-platform-india" className="hover:text-indigo-400 transition-colors">Serious Relationships India</Link></li>
                        <li><Link href="/ai-compatibility-matching" className="hover:text-indigo-400 transition-colors">AI Compatibility Matching</Link></li>
                        <li><Link href="/international-matrimony-platform" className="hover:text-indigo-400 transition-colors">International Matrimony</Link></li>
                        <li><Link href="/find-compatible-partner-hyderabad" className="hover:text-indigo-400 transition-colors">Partner in Hyderabad</Link></li>
                    </ul>
                </div>
            </div>

            <div className="border-t border-gray-800 pt-8 mt-8 text-center md:text-left flex flex-col md:flex-row justify-between items-center max-w-6xl mx-auto">
                <p className="text-gray-500 text-sm">
                    © {currentYear} LifePartner AI. All rights reserved.
                </p>
                <p className="text-gray-600 text-xs flex items-center gap-1 mt-2 md:mt-0">
                    Made with <Heart size={12} className="text-red-500 fill-red-500" /> globally
                </p>
            </div>
        </footer>
    );
}

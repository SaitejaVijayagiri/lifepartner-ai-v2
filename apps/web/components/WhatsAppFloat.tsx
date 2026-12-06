'use client';

import { MessageCircle } from 'lucide-react';

export default function WhatsAppFloat() {
    const shareText = encodeURIComponent("Hey! I found LifePartner AI — women-first privacy matrimony with blurred-until-accept photos, zero telemarketer spam, and Free Queen VIP for women! Check it out: https://www.lifepartnerai.in?utm_source=whatsapp&utm_medium=social&utm_campaign=share_float");
    const shareUrl = `https://wa.me/?text=${shareText}`;

    return (
        <a
            href={shareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="fixed bottom-28 sm:bottom-6 right-4 md:right-6 z-30 bg-[#25D366] text-white p-3.5 rounded-full shadow-xl hover:scale-110 active:scale-95 transition-all duration-300 group flex items-center gap-2 overflow-hidden hover:pr-5"
            aria-label="Share on WhatsApp"
        >
            <MessageCircle size={24} fill="white" className="group-hover:animate-bounce" />
            <span className="max-w-0 group-hover:max-w-xs transition-all duration-500 overflow-hidden text-sm font-bold whitespace-nowrap opacity-0 group-hover:opacity-100">
                Share with friends
            </span>
        </a>
    );
}

/** @type {import('next').NextConfig} */
const nextConfig = {
    compress: true,
    poweredByHeader: false,
    typescript: {
        ignoreBuildErrors: false,
    },
    eslint: {
        ignoreDuringBuilds: true,
    },
    env: {
        NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'https://lifepartner-backend-295663053086.asia-south1.run.app',
        NEXT_PUBLIC_SOCKET_URL: process.env.NEXT_PUBLIC_SOCKET_URL || process.env.NEXT_PUBLIC_API_URL || 'https://lifepartner-backend-295663053086.asia-south1.run.app',
        NEXT_PUBLIC_SPONSOR_VIDEO_URL: process.env.NEXT_PUBLIC_SPONSOR_VIDEO_URL || '/videos/sponsor-ad.mp4',
    },
    images: {
        remotePatterns: [
            { protocol: 'https', hostname: 'images.unsplash.com' },
            { protocol: 'https', hostname: 'api.dicebear.com' },
            { protocol: 'https', hostname: 'mxzflpidclfcdqrgimqn.supabase.co' },
            { protocol: 'https', hostname: '*.supabase.co' },
            { protocol: 'https', hostname: 'lh3.googleusercontent.com' },
            { protocol: 'https', hostname: 'storage.googleapis.com' },
            { protocol: 'https', hostname: 'i.pravatar.cc' },
            { protocol: 'https', hostname: 'via.placeholder.com' },
            { protocol: 'https', hostname: 'placehold.co' },
            { protocol: 'https', hostname: '*.r2.dev' },
            { protocol: 'https', hostname: 'res.cloudinary.com' },
            { protocol: 'https', hostname: 'lifepartner-ai.onrender.com' },
            { protocol: 'https', hostname: 'lifepartner-backend-295663053086.asia-south1.run.app' },
        ],
        unoptimized: true,
    },



    async redirects() {
        return [
            {
                source: '/stranger-chat',
                destination: '/matrimony',
                permanent: true,
            },
            {
                source: '/omegle-alternative',
                destination: '/matrimony',
                permanent: true,
            },
            {
                source: '/chat-with-boys',
                destination: '/for-women',
                permanent: true,
            },
            {
                source: '/blog/girls-guide-to-chatting-with-cute-boys-online-safely',
                destination: '/for-women',
                permanent: true,
            },
        ];
    },
    async headers() {
        return [
            {
                source: '/app-ads.txt',
                headers: [
                    {
                        key: 'Content-Type',
                        value: 'text/plain; charset=utf-8',
                    },
                    {
                        key: 'Access-Control-Allow-Origin',
                        value: '*',
                    },
                    {
                        key: 'Cache-Control',
                        value: 'public, max-age=3600',
                    },
                ],
            },
            {
                source: '/ads.txt',
                headers: [
                    {
                        key: 'Content-Type',
                        value: 'text/plain; charset=utf-8',
                    },
                    {
                        key: 'Access-Control-Allow-Origin',
                        value: '*',
                    },
                    {
                        key: 'Cache-Control',
                        value: 'public, max-age=3600',
                    },
                ],
            },
            {
                source: '/.well-known/assetlinks.json',
                headers: [
                    {
                        key: 'Content-Type',
                        value: 'application/json',
                    },
                    {
                        key: 'Access-Control-Allow-Origin',
                        value: '*',
                    },
                ],
            },
            {
                source: '/(.*)',
                headers: [
                    {
                        key: 'X-Content-Type-Options',
                        value: 'nosniff',
                    },
                    {
                        key: 'X-Frame-Options',
                        value: 'SAMEORIGIN',
                    },
                    {
                        key: 'Referrer-Policy',
                        value: 'strict-origin-when-cross-origin',
                    },
                    {
                        key: 'Strict-Transport-Security',
                        value: 'max-age=63072000; includeSubDomains; preload',
                    },
                    {
                        key: 'Permissions-Policy',
                        value: 'camera=(self), microphone=(self), geolocation=(self), payment=(self)',
                    },
                    {
                        key: 'Content-Security-Policy-Report-Only',
                        value: "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://pagead2.googlesyndication.com https://cdn.onesignal.com https://www.gstatic.com https://sdk.cashfree.com https://checkout.razorpay.com https://www.paypal.com https://va.vercel-scripts.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https: wss:; media-src 'self' blob: https:; frame-src 'self' https://accounts.google.com https://sdk.cashfree.com https://api.razorpay.com https://www.paypal.com https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://www.youtube.com; object-src 'none'; base-uri 'self';",
                    },
                ],
            },
            {
                source: '/images/:path*',
                headers: [
                    {
                        key: 'Cache-Control',
                        value: 'public, max-age=31536000, immutable',
                    },
                ],
            },
            {
                source: '/icons/:path*',
                headers: [
                    {
                        key: 'Cache-Control',
                        value: 'public, max-age=31536000, immutable',
                    },
                ],
            },
            {
                source: '/videos/:path*',
                headers: [
                    {
                        key: 'Cache-Control',
                        value: 'public, max-age=31536000, immutable',
                    },
                ],
            },
            {
                source: '/LifePartner.apk',
                headers: [
                    {
                        key: 'Content-Type',
                        value: 'application/vnd.android.package-archive',
                    },
                    {
                        key: 'Content-Disposition',
                        value: 'attachment; filename="LifePartner.apk"',
                    },
                    {
                        key: 'Cache-Control',
                        value: 'public, max-age=3600',
                    },
                    {
                        key: 'X-Robots-Tag',
                        value: 'noindex',
                    },
                ],
            },
            {
                source: '/LifePartner.aab',
                headers: [
                    {
                        key: 'Content-Type',
                        value: 'application/octet-stream',
                    },
                    {
                        key: 'Content-Disposition',
                        value: 'attachment; filename="LifePartner.aab"',
                    },
                    {
                        key: 'Cache-Control',
                        value: 'public, max-age=3600',
                    },
                    {
                        key: 'X-Robots-Tag',
                        value: 'noindex',
                    },
                ],
            },
            {
                source: '/admin/:path*',
                headers: [
                    {
                        key: 'X-Robots-Tag',
                        value: 'noindex, nofollow',
                    },
                ],
            },
            {
                source: '/admin',
                headers: [
                    {
                        key: 'X-Robots-Tag',
                        value: 'noindex, nofollow',
                    },
                ],
            },
        ];
    },
    async rewrites() {
        const rawApiUrl = process.env.NEXT_PUBLIC_API_URL;
        const targetBackend = (rawApiUrl && !rawApiUrl.includes('onrender.com'))
            ? rawApiUrl
            : 'https://lifepartner-backend-295663053086.asia-south1.run.app';

        return {
            beforeFiles: [],
            afterFiles: [],
            fallback: [
                {
                    source: '/api/:path*',
                    destination: `${targetBackend}/:path*`,
                },
                {
                    source: '/photo/:path*',
                    destination: `${targetBackend}/photo/:path*`,
                },
                {
                    source: '/socket.io/:path*',
                    destination: `${targetBackend}/socket.io/:path*`,
                },
            ]
        };
    }
};

export default nextConfig;

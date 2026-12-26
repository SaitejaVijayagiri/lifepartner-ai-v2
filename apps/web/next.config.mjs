/** @type {import('next').NextConfig} */
const nextConfig = {
    compress: true,
    poweredByHeader: false,
    // ⚙️ RENDER OOM FIXES: Force sequential build and limit CPU to 1 to 
    // restrict Next.js RAM usage to ~400MB and prevent V8 memory crashes on free tier.
    experimental: {
        workerThreads: false,
        cpus: 1,
    },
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

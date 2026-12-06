import StaticPageLayout from '@/components/StaticPageLayout';
import { Briefcase } from 'lucide-react';
import { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Careers | LifePartner AI',
    description: 'Join the LifePartner AI team and help us build the future of human connection and matchmaking in India.',
    keywords: ['startup jobs', 'lifepartner ai careers', 'matrimony jobs'],
    alternates: {
        canonical: 'https://www.lifepartnerai.in/careers',
    }
};

export default function CareersPage() {
    return (
        <StaticPageLayout>
            <div className="max-w-4xl mx-auto px-4 py-16">
                <div className="text-center mb-16">
                    <h1 className="text-4xl font-extrabold text-gray-900 dark:text-white mb-4">Join Our Team</h1>
                    <p className="text-xl text-gray-600 dark:text-gray-300">Help us rewrite the future of human connection.</p>
                </div>

                <div className="grid gap-6">
                    {/* Placeholder Job Listings */}
                    <JobCard
                        title="Senior AI Engineer"
                        dept="Engineering"
                        loc="Remote / Bangalore"
                        type="Full-time"
                    />
                    <JobCard
                        title="Product Designer"
                        dept="Design"
                        loc="Remote"
                        type="Full-time"
                    />
                    <JobCard
                        title="Community Manager"
                        dept="Operations"
                        loc="Mumbai"
                        type="Full-time"
                    />
                </div>

                <div className="mt-16 text-center bg-gray-100 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-800 rounded-2xl p-8">
                    <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">Don&apos;t see your role?</h3>
                    <p className="text-gray-600 dark:text-gray-300 mb-4">We&apos;re always looking for exceptional talent.</p>
                    <a href="mailto:lifepartnerai.in@gmail.com" className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">
                        Email us your resume &rarr;
                    </a>
                </div>
            </div>
        </StaticPageLayout>
    );
}

function JobCard({ title, dept, loc, type }: any) {
    return (
        <a
            href={`mailto:lifepartnerai.in@gmail.com?subject=${encodeURIComponent(`Application: ${title}`)}`}
            className="bg-white dark:bg-gray-950 p-6 rounded-xl shadow-sm border border-gray-100 dark:border-gray-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:shadow-md hover:border-indigo-200 dark:hover:border-indigo-800 transition-all group"
        >
            <div>
                <h3 className="text-lg font-bold text-gray-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">{title}</h3>
                <div className="flex gap-3 text-sm text-gray-500 dark:text-gray-400 mt-1">
                    <span>{dept}</span>
                    <span>•</span>
                    <span>{loc}</span>
                </div>
            </div>
            <span className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap">
                {type} • Apply &rarr;
            </span>
        </a>
    );
}

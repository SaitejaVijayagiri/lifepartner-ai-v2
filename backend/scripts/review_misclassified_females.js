#!/usr/bin/env node
/**
 * Review & Safe Cleanup Script for Misclassified Female Accounts
 *
 * Usage (run from backend/):
 *   # 1. Read-only audit report (default, makes NO database changes):
 *   node scripts/review_misclassified_females.js
 *
 *   # 2. Preview reclassifying specific reviewed UUIDs from Female -> Male:
 *   node scripts/review_misclassified_females.js --reclassify=<uuid1>,<uuid2>
 *
 *   # 3. Apply the reclassification inside a Prisma transaction:
 *   node scripts/review_misclassified_females.js --reclassify=<uuid1>,<uuid2> --apply
 *
 * Safety guarantees:
 * - Never auto-reclassifies based on name heuristics alone.
 * - Preserves paid SUBSCRIPTION VIP perks if a SUCCESS subscription transaction exists.
 * - Never prints credentials or DATABASE_URL.
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { PrismaClient } = require('@prisma/client');

dotenv.config({ path: path.join(__dirname, '../.env') });

const FEMALE_VALUES = new Set(['female', 'woman', 'women', 'f']);
const MALE_VALUES = new Set(['male', 'man', 'men', 'm']);

// Common male first names used strictly as a REVIEW SIGNAL (never auto-reclassified).
const MALE_REVIEW_NAMES = new Set([
    'aakash', 'aarav', 'abhishek', 'aditya', 'ajay', 'akash', 'akhil', 'akshay', 'aman', 'amit',
    'anand', 'anil', 'ankit', 'ankur', 'anuj', 'arjun', 'arun', 'ashish', 'ashok', 'avinash',
    'balaji', 'bharat', 'bhaskar', 'chaitanya', 'chandan', 'chetan', 'chirag', 'darshan', 'deepak',
    'dev', 'devendra', 'dharmendra', 'dhruv', 'dinesh', 'ganesh', 'gaurav', 'girish', 'gopal',
    'govind', 'harish', 'harsh', 'harsha', 'hemant', 'himanshu', 'ishaan', 'jagan', 'jai',
    'jay', 'jayesh', 'jitendra', 'kalyan', 'kapil', 'karan', 'karthik', 'kartik', 'keshav',
    'kishore', 'krishna', 'kunal', 'lokesh', 'madan', 'madhav', 'madhukar', 'mahesh', 'manish',
    'manoj', 'mayank', 'mohit', 'mukesh', 'nagaraj', 'naresh', 'naveen', 'navin', 'neeraj',
    'nikhil', 'nitin', 'pankaj', 'parth', 'pavan', 'pawan', 'pradeep', 'pramod', 'pranav',
    'prashant', 'prateek', 'praveen', 'prem', 'rahul', 'raj', 'raja', 'rajesh', 'rakesh',
    'ram', 'ramesh', 'ravi', 'ravindra', 'rishabh', 'rohan', 'rohit', 'sachin', 'sagar',
    'sahil', 'sai', 'saiteja', 'sandeep', 'sanjay', 'sanket', 'santosh', 'sarthak', 'satish',
    'saurabh', 'shankar', 'shashank', 'shiv', 'shivam', 'shreyas', 'shubham', 'siddharth',
    'somesh', 'sourabh', 'srikanth', 'srinivas', 'subham', 'sudheer', 'sudhir', 'sujeet',
    'sumit', 'sundar', 'sunil', 'suraj', 'suresh', 'surya', 'tarun', 'teja', 'trilochan',
    'tushar', 'uday', 'umesh', 'utkarsh', 'vaibhav', 'vamshi', 'varun', 'vasanth', 'venkat',
    'venkatesh', 'vijay', 'vikas', 'vikram', 'vinay', 'vineet', 'vinod', 'vipin', 'vishal',
    'vishnu', 'vivek', 'yash', 'yogesh',
    // Common international male first names
    'aaron', 'adam', 'ahmed', 'alex', 'alexander', 'ali', 'andrew', 'anthony', 'arthur',
    'benjamin', 'brandon', 'brian', 'carlos', 'charles', 'chris', 'christopher', 'daniel',
    'david', 'diego', 'edward', 'eric', 'ethan', 'fernando', 'gabriel', 'george', 'henry',
    'ibrahim', 'isaac', 'jack', 'jacob', 'james', 'jason', 'jeffrey', 'john', 'jonathan',
    'jose', 'joseph', 'joshua', 'juan', 'kevin', 'leo', 'liam', 'lucas', 'luis', 'luke',
    'marcus', 'mark', 'martin', 'matthew', 'michael', 'miguel', 'mohammed', 'muhammad',
    'nathan', 'nicholas', 'noah', 'omar', 'patrick', 'paul', 'pedro', 'peter', 'rafael',
    'richard', 'robert', 'ryan', 'samuel', 'scott', 'sebastian', 'simon', 'stephen', 'steven',
    'thomas', 'timothy', 'tyler', 'victor', 'william', 'yusuf'
]);

const MALE_SELF_BIO_REGEX = /\b(?:i\s*am|i'm|im|myself)\s+(?:a\s+)?(?:boy|man|guy|male|gentleman|groom|bachelor|widower|divorced\s+man|husband)\b/i;
const SEEKING_FEMALE_REGEX = /\b(female|bride|girl|woman|women)\b/i;
const SEEKING_MALE_REGEX = /\b(male|groom|boy|man|men)\b/i;

function normGender(raw) {
    if (typeof raw !== 'string') return null;
    const g = raw.trim().toLowerCase();
    if (FEMALE_VALUES.has(g)) return 'Female';
    if (MALE_VALUES.has(g)) return 'Male';
    return null;
}

function getFirstNameToken(fullName) {
    if (!fullName || typeof fullName !== 'string') return '';
    const cleaned = fullName.trim().toLowerCase().split(/[\s._-]+/)[0] || '';
    return cleaned.replace(/[^a-z]/g, '');
}

function hasRealPhoto(user, photos) {
    const list = Array.isArray(photos) ? photos : [];
    const candidates = [...list, user.avatar_url].filter((p) => typeof p === 'string' && p.trim());
    return candidates.some((p) => {
        const lower = p.toLowerCase();
        return !lower.includes('dicebear') && !lower.includes('googleusercontent.com') && !lower.includes('avatar-fallback');
    });
}

function parseArgs(argv) {
    const args = {
        apply: argv.includes('--apply'),
        listAllFemales: argv.includes('--list-all-females'),
        reclassifyIds: [],
        resetNullOnboarding: argv.includes('--reset-null-onboarding'),
        reportPath: path.join(__dirname, 'review_misclassified_females.report.json'),
    };
    const reclassifyArg = argv.find((a) => a.startsWith('--reclassify='));
    if (reclassifyArg) {
        args.reclassifyIds = reclassifyArg
            .slice('--reclassify='.length)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
    }
    const outArg = argv.find((a) => a.startsWith('--out='));
    if (outArg) {
        args.reportPath = path.resolve(outArg.slice('--out='.length));
    }
    return args;
}

async function generateReport(prisma) {
    const users = await prisma.users.findMany({
        select: {
            id: true,
            email: true,
            full_name: true,
            age: true,
            gender: true,
            avatar_url: true,
            is_verified: true,
            is_premium: true,
            is_banned: true,
            is_deactivated: true,
            free_direct_messages: true,
            coins: true,
            google_id: true,
            created_at: true,
            profiles: {
                select: {
                    metadata: true,
                    raw_prompt: true,
                    photos: true,
                },
            },
        },
        orderBy: { created_at: 'desc' },
    });

    const paidSubs = await prisma.transactions.findMany({
        where: { type: 'SUBSCRIPTION', status: 'SUCCESS' },
        select: { user_id: true },
    });
    const paidSubUserIds = new Set(paidSubs.map((t) => t.user_id).filter(Boolean));

    let totalFemale = 0;
    let totalMale = 0;
    let totalNull = 0;
    const flagged = [];
    const nullGenderUsers = [];

    for (const u of users) {
        const meta = (u.profiles && u.profiles.metadata) || {};
        const colGender = normGender(u.gender);
        const metaGender = normGender(meta.gender);

        if (colGender === 'Female') totalFemale++;
        else if (colGender === 'Male') totalMale++;
        else totalNull++;

        if (!colGender) {
            nullGenderUsers.push({
                id: u.id,
                email: u.email,
                name: u.full_name,
                metaGender: meta.gender || null,
                onboardingCompleted: meta.onboarding_completed === true,
                googleAuth: Boolean(u.google_id),
                createdAt: u.created_at,
            });
        }

        // Only inspect accounts currently treated as Female (in users.gender or metadata.gender)
        if (colGender !== 'Female' && metaGender !== 'Female') continue;

        const signals = [];
        let score = 0;

        if (colGender && metaGender && colGender !== metaGender) {
            signals.push(`GENDER_MISMATCH(col=${colGender},meta=${metaGender})`);
            score += 5;
        }

        const firstToken = getFirstNameToken(u.full_name);
        if (firstToken && MALE_REVIEW_NAMES.has(firstToken)) {
            signals.push(`LIKELY_MALE_FIRST_NAME(${firstToken})`);
            score += 3;
        }

        const lookingFor = String(meta?.partnerPreferences?.gender || meta?.looking_for || '').trim();
        if (lookingFor && SEEKING_FEMALE_REGEX.test(lookingFor) && !SEEKING_MALE_REGEX.test(lookingFor)) {
            signals.push(`SEEKING_FEMALE(${lookingFor})`);
            score += 4;
        }

        const bioText = [meta.aboutMe, meta.bio, u.profiles?.raw_prompt].filter(Boolean).join(' ');
        if (bioText && MALE_SELF_BIO_REGEX.test(bioText)) {
            signals.push('SELF_REPORTED_MALE_BIO');
            score += 5;
        }

        const realPhoto = hasRealPhoto(u, u.profiles?.photos);
        if (!realPhoto) {
            signals.push('NO_REAL_PHOTO');
            score += 1;
        }

        if (meta.onboarding_completed !== true) {
            signals.push('ONBOARDING_INCOMPLETE');
            score += 1;
        }

        if (score >= 3 || (colGender !== metaGender && colGender && metaGender)) {
            flagged.push({
                id: u.id,
                email: u.email,
                name: u.full_name,
                age: u.age,
                colGender: u.gender,
                metaGender: meta.gender || null,
                score,
                signals,
                onboardingCompleted: meta.onboarding_completed === true,
                hasRealPhoto: realPhoto,
                googleAuth: Boolean(u.google_id),
                idVerified: meta.id_verified === true,
                isPremium: Boolean(u.is_premium),
                hasPaidSubscription: paidSubUserIds.has(u.id),
                coins: u.coins || 0,
                freeDirectMessages: u.free_direct_messages || 0,
                photoPrivacy: meta.photo_privacy || meta.photoPrivacy || null,
                createdAt: u.created_at,
            });
        }
    }

    flagged.sort((a, b) => b.score - a.score || new Date(b.createdAt) - new Date(a.createdAt));

    return {
        generatedAt: new Date().toISOString(),
        totals: {
            totalUsers: users.length,
            totalFemale,
            totalMale,
            totalNull,
            flaggedForReview: flagged.length,
        },
        flagged,
        allFemales: users
            .filter((u) => {
                const meta = (u.profiles && u.profiles.metadata) || {};
                return normGender(u.gender) === 'Female' || normGender(meta.gender) === 'Female';
            })
            .map((u) => {
                const meta = (u.profiles && u.profiles.metadata) || {};
                return {
                    id: u.id,
                    name: u.full_name,
                    email: u.email,
                    age: u.age,
                    colGender: u.gender,
                    metaGender: meta.gender || null,
                    google: Boolean(u.google_id),
                    photoCount: Array.isArray(u.profiles?.photos) ? u.profiles.photos.length : 0,
                    onb: meta.onboarding_completed === true,
                    created: u.created_at ? new Date(u.created_at).toISOString().slice(0, 10) : '',
                };
            }),
        nullGenderUsers,
        paidSubUserIds,
    };
}

async function reclassifyUsers(prisma, userIds, apply, paidSubUserIds) {
    const targets = await prisma.users.findMany({
        where: { id: { in: userIds } },
        select: {
            id: true,
            email: true,
            full_name: true,
            gender: true,
            is_premium: true,
            free_direct_messages: true,
            coins: true,
            profiles: { select: { metadata: true } },
        },
    });

    if (targets.length === 0) {
        console.log('No matching users found for the provided UUIDs.');
        return;
    }

    console.log(`\n${apply ? 'APPLYING' : 'DRY-RUN PREVIEW'} reclassification for ${targets.length} account(s):`);
    const plan = targets.map((u) => {
        const meta = (u.profiles && u.profiles.metadata) || {};
        const hasPaidSub = paidSubUserIds.has(u.id);
        const revokeVip = !hasPaidSub;
        const nextCoins = revokeVip ? Math.max(0, (u.coins || 0) - 100) : (u.coins || 0);
        const nextPrivacy =
            meta.photo_privacy === 'blurred_until_accept' || meta.photoPrivacy === 'blurred_until_accept'
                ? 'public'
                : meta.photo_privacy || meta.photoPrivacy || 'public';
        return {
            id: u.id,
            email: u.email,
            name: u.full_name,
            fromGender: u.gender,
            toGender: 'Male',
            hasPaidSub,
            nextIsPremium: hasPaidSub ? u.is_premium : false,
            nextFreeDms: hasPaidSub ? u.free_direct_messages : 3,
            nextCoins,
            nextPrivacy,
            prevMeta: meta,
        };
    });

    console.table(
        plan.map((p) => ({
            ID: p.id,
            Email: p.email,
            Name: p.name,
            From: p.fromGender,
            To: p.toGender,
            PaidSub: p.hasPaidSub,
            Premium: p.nextIsPremium,
            FreeDMs: p.nextFreeDms,
            Coins: p.nextCoins,
            Privacy: p.nextPrivacy,
        }))
    );

    if (!apply) {
        console.log('\nDry-run only. Re-run with --apply to commit these updates.');
        return;
    }

    for (const p of plan) {
        await prisma.$transaction(async (tx) => {
            await tx.users.update({
                where: { id: p.id },
                data: {
                    gender: 'Male',
                    ...(p.hasPaidSub
                        ? {}
                        : {
                              is_premium: false,
                              free_direct_messages: 3,
                              coins: p.nextCoins,
                          }),
                },
            });
            await tx.profiles.upsert({
                where: { user_id: p.id },
                create: {
                    user_id: p.id,
                    metadata: {
                        gender: 'Male',
                        photo_privacy: p.nextPrivacy,
                    },
                    photos: [],
                    stories: [],
                    reels: [],
                },
                update: {
                    metadata: {
                        ...p.prevMeta,
                        gender: 'Male',
                        photo_privacy: p.nextPrivacy,
                    },
                },
            });
        });
        console.log(`Updated ${p.id} (${p.email}) -> Male`);
    }
    console.log('\nReclassification complete.');
}

async function main() {
    const args = parseArgs(process.argv.slice(2));
    const prisma = new PrismaClient();

    try {
        const report = await generateReport(prisma);
        console.log('=== Gender Classification Review Summary ===');
        console.table([report.totals]);

        if (report.flagged.length > 0) {
            console.log(`\nFlagged Female-classified accounts for manual review (${report.flagged.length}):`);
            console.table(
                report.flagged.map((f) => ({
                    ID: f.id,
                    Score: f.score,
                    Name: f.name,
                    Email: f.email,
                    Col: f.colGender,
                    Meta: f.metaGender,
                    Google: f.googleAuth,
                    Photo: f.hasRealPhoto,
                    Onb: f.onboardingCompleted,
                    Paid: f.hasPaidSubscription,
                    Signals: f.signals.join('; '),
                }))
            );
        } else {
            console.log('\nNo high-confidence misclassified Female accounts detected.');
        }

        if (report.nullGenderUsers.length > 0) {
            console.log(`\nUsers with unset/null gender (${report.nullGenderUsers.length}):`);
            console.table(
                report.nullGenderUsers.slice(0, 50).map((u) => ({
                    ID: u.id,
                    Name: u.name,
                    Email: u.email,
                    MetaGender: u.metaGender,
                    Onb: u.onboardingCompleted,
                    Google: u.googleAuth,
                }))
            );
        }

        const { paidSubUserIds, allFemales, ...jsonReport } = report;
        if (args.listAllFemales) {
            console.log(`\nAll Female-classified accounts (${allFemales.length}):`);
            console.table(allFemales);
        }
        fs.writeFileSync(args.reportPath, JSON.stringify(jsonReport, null, 2), 'utf8');
        console.log(`\nSaved JSON report to: ${args.reportPath}`);

        if (args.reclassifyIds.length > 0) {
            await reclassifyUsers(prisma, args.reclassifyIds, args.apply, paidSubUserIds);
        } else if (report.flagged.length > 0) {
            console.log(
                '\nNext step: manually verify the flagged IDs above, then run:\n' +
                    '  node scripts/review_misclassified_females.js --reclassify=<id1>,<id2>          # preview\n' +
                    '  node scripts/review_misclassified_females.js --reclassify=<id1>,<id2> --apply  # commit'
            );
        }
    } finally {
        await prisma.$disconnect();
    }
}

main().catch((err) => {
    console.error('Review script failed:', err.message || err);
    process.exit(1);
});

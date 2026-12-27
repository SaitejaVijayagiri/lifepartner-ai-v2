/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { GURU_LOCALIZED_PACKS } = require('../dist/services/guruInterviewService');

const ROOT = path.resolve(__dirname, '../..');
const OUT_DIR = path.join(ROOT, 'apps', 'web', 'public', 'audio', 'guru');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');

// Map UI Guru voices -> Native Indian Neural Voices (100% free, zero 429 limits, <30ms CDN!)
const VOICE_MAP = {
    Aoede: {
        'en-IN': { voice: 'en-IN-NeerjaExpressiveNeural', rate: '+0%' },
        'hi-IN': { voice: 'hi-IN-SwaraNeural', rate: '+2%' },
        'te-IN': { voice: 'te-IN-ShrutiNeural', rate: '+2%' },
    },
    Kore: {
        'en-IN': { voice: 'en-IN-NeerjaNeural', rate: '-6%' },
        'hi-IN': { voice: 'hi-IN-SwaraNeural', rate: '-6%' },
        'te-IN': { voice: 'te-IN-ShrutiNeural', rate: '-6%' },
    },
    Charon: {
        'en-IN': { voice: 'en-IN-PrabhatNeural', rate: '-2%' },
        'hi-IN': { voice: 'hi-IN-MadhurNeural', rate: '+0%' },
        'te-IN': { voice: 'te-IN-MohanNeural', rate: '+0%' },
    },
};

function normalizePhrase(text) {
    return String(text || '')
        .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
}

function generateClip(text, voiceName, rate, outPath) {
    execFileSync(
        'edge-tts',
        [
            '--voice', voiceName,
            `--rate=${rate}`,
            `--text=${text}`,
            '--write-media', outPath,
        ],
        { stdio: ['ignore', 'ignore', 'pipe'] }
    );
}

function main() {
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const manifest = {};
    let generated = 0;
    let skipped = 0;
    let totalBytes = 0;

    const tasks = [];
    for (const [uiVoice, langMap] of Object.entries(VOICE_MAP)) {
        for (const [lang, cfg] of Object.entries(langMap)) {
            const pack = GURU_LOCALIZED_PACKS[lang];
            if (!pack) continue;
            tasks.push({ uiVoice, lang, cfg, id: 'opening', text: pack.opening });
            tasks.push({ uiVoice, lang, cfg, id: 'wrapUp', text: pack.wrapUp });
            pack.instantReactions.forEach((text, i) => {
                tasks.push({ uiVoice, lang, cfg, id: `r${i}`, text });
            });
            pack.questions.forEach((q, i) => {
                tasks.push({ uiVoice, lang, cfg, id: `q${i}`, text: q.question });
            });
        }
    }

    for (let i = 0; i < tasks.length; i += 1) {
        const t = tasks[i];
        const dir = path.join(OUT_DIR, t.uiVoice, t.lang);
        fs.mkdirSync(dir, { recursive: true });
        const mp3Path = path.join(dir, `${t.id}.mp3`);
        const publicUrl = `/audio/guru/${t.uiVoice}/${t.lang}/${t.id}.mp3`;
        const key = `${t.uiVoice}::${t.lang}::${normalizePhrase(t.text)}`;

        if (fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 2000) {
            skipped += 1;
        } else {
            let ok = false;
            for (let attempt = 0; attempt < 3; attempt += 1) {
                try {
                    generateClip(t.text, t.cfg.voice, t.cfg.rate, mp3Path);
                    if (fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 1500) {
                        ok = true;
                        break;
                    }
                } catch (err) {
                    if (attempt === 2) {
                        console.error(`FAIL ${publicUrl}: ${err.message}`);
                    }
                }
            }
            if (!ok) {
                continue;
            }
            generated += 1;
            if (generated % 10 === 0 || i === tasks.length - 1) {
                console.log(`[${i + 1}/${tasks.length}] Generated ${publicUrl}`);
            }
        }
        totalBytes += fs.statSync(mp3Path).size;
        manifest[key] = publicUrl;
    }

    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2));
    console.log(`\nDONE! generated=${generated} skipped=${skipped} keys=${Object.keys(manifest).length} totalMB=${(totalBytes / 1024 / 1024).toFixed(2)}`);
}

main();

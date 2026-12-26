'use client';

import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

export const VoiceNoteWaveformPlayer = ({ audioUrl, isMe }: { audioUrl: string; isMe: boolean }) => {
    const [isPlaying, setIsPlaying] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [playbackRate, setPlaybackRate] = useState<number>(1);
    const audioRef = useRef<HTMLAudioElement | null>(null);

    useEffect(() => {
        return () => {
            if (audioRef.current) {
                audioRef.current.pause();
                audioRef.current.src = '';
                audioRef.current = null;
            }
        };
    }, []);

    const togglePlay = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (!audioRef.current) {
            const audio = new Audio(audioUrl);
            audio.playbackRate = playbackRate;
            audioRef.current = audio;

            audio.ontimeupdate = () => setCurrentTime(audio.currentTime);
            audio.onloadedmetadata = () => setDuration(audio.duration);
            audio.onended = () => {
                setIsPlaying(false);
                setCurrentTime(0);
            };
        }

        if (isPlaying) {
            audioRef.current.pause();
            setIsPlaying(false);
        } else {
            audioRef.current.playbackRate = playbackRate;
            audioRef.current.play().then(() => setIsPlaying(true)).catch(console.error);
        }
    };

    const toggleSpeed = (e: React.MouseEvent) => {
        e.stopPropagation();
        const speeds = [1, 1.5, 2];
        const nextIdx = (speeds.indexOf(playbackRate) + 1) % speeds.length;
        const nextSpeed = speeds[nextIdx];
        setPlaybackRate(nextSpeed);
        if (audioRef.current) {
            audioRef.current.playbackRate = nextSpeed;
        }
    };

    const formatTime = (secs: number) => {
        if (!secs || isNaN(secs)) return '0:00';
        const m = Math.floor(secs / 60);
        const s = Math.floor(secs % 60);
        return `${m}:${s < 10 ? '0' : ''}${s}`;
    };

    const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

    return (
        <div
            onClick={(e) => e.stopPropagation()}
            className={`flex items-center gap-2 sm:gap-3 p-2.5 sm:p-3 rounded-2xl min-w-[170px] w-full max-w-[260px] sm:min-w-[240px] select-none my-1 ${isMe ? 'bg-indigo-700/60 border border-white/20' : 'bg-slate-800/80 border border-white/10'}`}
        >
            <button
                type="button"
                onClick={togglePlay}
                className="w-10 h-10 rounded-full bg-white text-indigo-600 dark:text-indigo-900 flex items-center justify-center shadow-lg hover:scale-105 active:scale-95 transition-all shrink-0 cursor-pointer"
            >
                {isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
            </button>

            <div className="flex-1 flex flex-col justify-center gap-1">
                {/* Waveform Equalizer Bars */}
                <div className="flex items-center gap-1 h-6 px-1">
                    {[40, 75, 30, 90, 60, 100, 45, 80, 55, 95, 35, 70, 50, 85].map((height, idx) => {
                        const barProgress = (idx / 14) * 100;
                        const isPassed = barProgress <= progressPercent;
                        return (
                            <div
                                key={idx}
                                className={`w-1 rounded-full transition-all duration-150 ${isPassed ? (isMe ? 'bg-white' : 'bg-indigo-400') : (isMe ? 'bg-white/30' : 'bg-gray-600')}`}
                                style={{
                                    height: isPlaying ? `${Math.max(20, Math.sin(idx + currentTime * 5) * 40 + height * 0.6)}%` : `${height}%`
                                }}
                            />
                        );
                    })}
                </div>

                <div className="flex items-center justify-between text-[10px] opacity-80 font-mono">
                    <span>{formatTime(currentTime)}</span>
                    <span>{duration ? formatTime(duration) : 'Voice Note'}</span>
                </div>
            </div>

            {/* Speed Toggle Pill (1x / 1.5x / 2x) */}
            <button
                type="button"
                onClick={toggleSpeed}
                className={`px-2 py-1 rounded-full text-[10px] font-black uppercase border transition-all cursor-pointer ${isMe ? 'bg-white/20 hover:bg-white/30 text-white border-white/30' : 'bg-gray-700 hover:bg-gray-600 text-indigo-300 border-indigo-500/30'}`}
                title="Change playback speed"
            >
                {playbackRate}x
            </button>
        </div>
    );
};

export default VoiceNoteWaveformPlayer;

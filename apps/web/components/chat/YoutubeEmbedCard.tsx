'use client';

import { useState } from 'react';
import { Maximize2 } from 'lucide-react';

export const YoutubeEmbedCard = ({ videoId, onFullscreen }: { videoId: string; onFullscreen: (id: string) => void }) => {
    const [isPlaying, setIsPlaying] = useState(false);

    return (
        <div className="relative w-[min(260px,calc(100vw-88px))] aspect-video sm:w-[320px] sm:h-[180px] rounded-xl overflow-hidden bg-black/10 border border-black/10 dark:border-white/10 shadow-sm mt-1 shrink-0 group">
            {isPlaying ? (
                <iframe
                    src={`https://www.youtube.com/embed/${videoId}?autoplay=1`}
                    className="w-full h-full rounded-xl"
                    frameBorder="0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                ></iframe>
            ) : (
                <div className="relative w-full h-full cursor-pointer" onClick={() => setIsPlaying(true)}>
                    <img
                        src={`https://img.youtube.com/vi/${videoId}/mqdefault.jpg`}
                        className="w-full h-full object-cover transition-transform group-hover:scale-105 duration-300"
                        alt="YouTube Video Thumbnail"
                    />

                    <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/35 transition-colors">
                        <div className="w-14 h-10 bg-red-600/90 group-hover:bg-red-600 hover:scale-110 text-white rounded-xl flex items-center justify-center transition-all shadow-lg">
                            <span className="text-xl leading-none">▶</span>
                        </div>
                    </div>

                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            onFullscreen(videoId);
                        }}
                        className="absolute bottom-2 right-2 p-1.5 bg-black/60 hover:bg-black/80 text-white rounded-lg backdrop-blur-md opacity-0 group-hover:opacity-100 transition-all border border-white/20 shadow-md flex items-center justify-center cursor-pointer"
                        title="Play in fullscreen modal"
                    >
                        <Maximize2 size={14} />
                    </button>
                </div>
            )}
        </div>
    );
};

export default YoutubeEmbedCard;

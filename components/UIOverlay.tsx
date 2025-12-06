import React from 'react';

type Props = {
    colors: string[];
    currentColor: string;
    isRecording: boolean;
    phase: 'CANVAS' | 'IMAGE' | 'VIDEO';
    onManualStop?: () => void;
};

export default function UIOverlay({ colors, currentColor, isRecording, phase, onManualStop }: Props) {
    return (
        <div className="absolute inset-0 pointer-events-none flex flex-col justify-between p-6 z-50">
            {/* Top Bar: Colors */}
            {/* Top Bar: Removed Colors */}
            {phase === 'CANVAS' && (
                <div className="absolute top-4 left-0 right-0 text-center text-white/50 text-sm pointer-events-none">
                    Gestures: Pinch to Draw | Swipe to Undo | Thumbs Up to Record
                </div>
            )}

            {/* Center Feedback */}
            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-center pointer-events-none">
                {isRecording && (
                    <div className="animate-pulse text-red-500 font-bold text-5xl bg-black/70 px-8 py-4 rounded-2xl border-2 border-red-500 shadow-xl">
                        🎙️ RECORDING...
                    </div>
                )}
                {phase === 'IMAGE' && <div className="text-white text-3xl font-bold bg-black/60 px-6 py-3 rounded-xl animate-bounce">🎨 Generating Image...</div>}
                {phase === 'VIDEO' && <div className="text-white text-3xl font-bold bg-black/60 px-6 py-3 rounded-xl animate-bounce">🎬 Generating Video...</div>}
            </div>

            {/* Bottom Controls */}
            <div className="flex justify-center pointer-events-auto pb-8">
                {isRecording && (
                    <button
                        onClick={onManualStop}
                        className="bg-red-600 text-white px-8 py-3 rounded-full font-bold hover:bg-red-700 shadow-lg transition-transform active:scale-95"
                    >
                        STOP RECORDING
                    </button>
                )}
            </div>
        </div>
    );
}

'use client';

import React, { useState, useRef } from 'react';
import GestureCanvas, { GestureCanvasHandle } from '@/components/GestureCanvas';
import UIOverlay from '@/components/UIOverlay';
import { useAudioRecorder } from '@/hooks/useAudioRecorder';
import axios from 'axios';
import { Play, RotateCcw } from 'lucide-react';

const COLORS = ['#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00'];

export default function Home() {
    const [phase, setPhase] = useState<'CANVAS' | 'PROMPT_REVIEW' | 'IMAGE' | 'VIDEO_PROMPT' | 'VIDEO'>('CANVAS');
    const [currentColor, setCurrentColor] = useState(COLORS[0]);
    const [doodleImage, setDoodleImage] = useState<string | null>(null);
    const [generatedImageUrl, setGeneratedImageUrl] = useState<string | null>(null);
    const [videoUrl, setVideoUrl] = useState<string | null>(null);

    // Transcribed Text State
    const [transcribedPrompt, setTranscribedPrompt] = useState<string>("");
    const [isProcessingAudio, setIsProcessingAudio] = useState(false);

    const canvasRef = useRef<GestureCanvasHandle>(null);
    const { isRecording, startRecording, stopRecording } = useAudioRecorder();

    const handleStopRecording = async () => {
        const audioBlob = await stopRecording();
        if (!audioBlob) return;

        if (phase === 'CANVAS') {
            await processAudioForReview(audioBlob);
        } else if (phase === 'VIDEO_PROMPT') {
            await processVideoPhase(audioBlob);
        }
    };

    // Step 1: Transcribe and show Review Screen
    const processAudioForReview = async (audioBlob: Blob) => {
        const doodle = canvasRef.current?.getDoodle();
        if (!doodle) return;
        setDoodleImage(doodle);
        setIsProcessingAudio(true);

        try {
            const audioForm = new FormData();
            audioForm.append('file', audioBlob);
            const transcribeRes = await axios.post('/api/transcribe', audioForm);
            setTranscribedPrompt(transcribeRes.data.text);
            setPhase('PROMPT_REVIEW');
        } catch (e: any) {
            console.error(e);
            alert("Transcription failed. Please try again.");
            setPhase('CANVAS');
        } finally {
            setIsProcessingAudio(false);
        }
    };

    // Step 2: User confirmed prompt, generate image
    const handleGenerateImage = async () => {
        setPhase('IMAGE');
        try {
            // Use the edited prompt from state
            const generateRes = await axios.post('/api/generate-image', {
                doodle: doodleImage,
                prompt: "High quality, photorealistic, " + transcribedPrompt
            });

            if (generateRes.data.images && generateRes.data.images.length > 0) {
                setGeneratedImageUrl(generateRes.data.images[0].url);
            } else if (generateRes.data.image_url) {
                setGeneratedImageUrl(generateRes.data.image_url);
            } else {
                setGeneratedImageUrl(generateRes.data.url);
            }
        } catch (e: any) {
            console.error(e);
            setPhase('PROMPT_REVIEW'); // Go back to review on error
            const msg = e.response?.data?.error || e.message || 'Error generating image';
            alert(`Generation Failed: ${msg}`);
        }
    };

    const processVideoPhase = async (audioBlob: Blob) => {
        setPhase('VIDEO');
        try {
            const audioForm = new FormData();
            audioForm.append('file', audioBlob);
            const transcribeRes = await axios.post('/api/transcribe', audioForm);
            const motionPrompt = transcribeRes.data.text;
            console.log('Motion:', motionPrompt);

            if (!generatedImageUrl) return;

            const videoRes = await fetch('/api/generate-video', {
                method: 'POST',
                body: JSON.stringify({
                    imageUrl: generatedImageUrl,
                    motionPrompt
                })
            });

            if (!videoRes.ok) throw new Error('Video gen failed');

            const videoBlob = await videoRes.blob();
            const vUrl = URL.createObjectURL(videoBlob);
            setVideoUrl(vUrl);

        } catch (e: any) {
            console.error(e);
            setPhase('IMAGE');
            const msg = e.response?.data?.error || e.message || 'Error generating video';
            alert(`Video Generation Failed: ${msg}`);
        }
    };

    const reset = () => {
        setPhase('CANVAS');
        setDoodleImage(null);
        setGeneratedImageUrl(null);
        setVideoUrl(null);
        setTranscribedPrompt("");
    };

    const startVideoPrompt = () => {
        setPhase('VIDEO_PROMPT');
    };

    return (
        <main className="flex min-h-screen flex-col items-center justify-center bg-zinc-900 overflow-hidden relative">
            <div className="absolute inset-0 bg-gradient-to-br from-indigo-900 via-purple-900 to-black opacity-50 z-0 pointer-events-none" />

            <div className="z-10 w-[90vw] h-[80vh] relative flex items-center justify-center">

                {/* Phase: CANVAS */}
                <div className={`absolute inset-0 transition-opacity duration-500 rounded-3xl overflow-hidden ${phase === 'CANVAS' ? 'opacity-100 z-20' : 'opacity-0 z-0 pointer-events-none'}`}>
                    <GestureCanvas
                        ref={canvasRef}
                        onStartRecording={startRecording}
                        onStopRecording={handleStopRecording}
                        isRecording={isRecording}
                        currentColor={currentColor}
                        setColor={setCurrentColor}
                        colors={COLORS}
                    />
                    {phase === 'CANVAS' && (
                        <UIOverlay
                            colors={COLORS}
                            currentColor={currentColor}
                            isRecording={isRecording}
                            phase={phase}
                            onManualStop={handleStopRecording}
                        />
                    )}
                    {/* Loading Overlay for Transcription */}
                    {isProcessingAudio && (
                        <div className="absolute inset-0 z-50 bg-black/80 flex items-center justify-center">
                            <div className="text-white text-2xl font-bold animate-pulse">Processing Voice...</div>
                        </div>
                    )}
                </div>

                {/* Phase: PROMPT REVIEW */}
                {phase === 'PROMPT_REVIEW' && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/90 backdrop-blur-xl rounded-3xl p-8 z-30 animate-in fade-in zoom-in border border-white/10">
                        <div className="w-full max-w-2xl flex flex-col gap-6">
                            <h2 className="text-3xl font-bold text-white text-center">Review Your Prompt</h2>

                            <div className="flex gap-6 items-start">
                                {/* Thumbnail of Doodle */}
                                {doodleImage && (
                                    <img src={doodleImage} alt="Doodle" className="w-32 h-32 object-contain bg-white/5 rounded-xl border border-white/20" />
                                )}

                                <div className="flex-1">
                                    <label className="block text-sm font-medium text-gray-400 mb-2">Edit Transcription</label>
                                    <textarea
                                        value={transcribedPrompt}
                                        onChange={(e) => setTranscribedPrompt(e.target.value)}
                                        className="w-full h-32 bg-white/10 border border-white/20 rounded-xl p-4 text-white text-lg focus:ring-2 focus:ring-blue-500 focus:outline-none resize-none"
                                        placeholder="Enter your prompt here..."
                                    />
                                </div>
                            </div>

                            <div className="flex justify-end gap-4 mt-4">
                                <button
                                    onClick={reset}
                                    className="px-6 py-3 rounded-full text-white font-semibold hover:bg-white/10 transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    onClick={handleGenerateImage}
                                    className="px-8 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-bold rounded-full hover:scale-105 transition-transform shadow-lg shadow-blue-500/30"
                                >
                                    Generate Image ✨
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {/* Phase: IMAGE / VIDEO RESULT */}
                {(phase === 'IMAGE' || phase === 'VIDEO_PROMPT' || phase === 'VIDEO') && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 backdrop-blur-md rounded-3xl p-8 z-30 animate-in fade-in zoom-in border border-white/10">
                        {!generatedImageUrl && !doodleImage ? (
                            <div className="text-white text-3xl font-bold animate-pulse">Initializing...</div>
                        ) : (
                            <div className="relative w-full h-full flex flex-col items-center justify-center">
                                {/* Image Display */}
                                {phase !== 'VIDEO' && !videoUrl && (generatedImageUrl ? (
                                    <img src={generatedImageUrl} alt="Generated" className="max-h-[60vh] rounded-xl shadow-2xl border-4 border-white/20" />
                                ) : (
                                    // Loading state before image comes back
                                    <div className="text-white text-3xl font-bold animate-bounce tracking-widest">Generating Masterpiece...</div>
                                ))}

                                {/* Video Loading/Display */}
                                {phase === 'VIDEO' && !videoUrl && (
                                    <div className="absolute inset-0 flex items-center justify-center bg-black/60 rounded-xl z-50">
                                        <div className="text-white text-3xl font-bold animate-bounce flex flex-col items-center gap-4">
                                            <span>🎬</span>
                                            <span>Animating...</span>
                                        </div>
                                    </div>
                                )}

                                {videoUrl && (
                                    <video src={videoUrl} controls autoPlay loop className="max-h-[60vh] rounded-xl shadow-2xl border-4 border-white/20" />
                                )}

                                {/* Controls */}
                                <div className="mt-8 flex gap-6">
                                    {phase === 'IMAGE' && generatedImageUrl && (
                                        <>
                                            <button onClick={reset} className="px-6 py-3 bg-white/10 text-white rounded-full hover:bg-white/20 flex items-center gap-2 transition-all">
                                                <RotateCcw size={20} /> New Doodle
                                            </button>
                                            <button onClick={startVideoPrompt} className="px-8 py-3 bg-blue-600 text-white font-bold rounded-full hover:bg-blue-500 shadow-lg shadow-blue-500/30 flex items-center gap-2 transition-all transform hover:scale-105">
                                                <Play size={20} /> Animate It
                                            </button>
                                        </>
                                    )}

                                    {phase === 'VIDEO_PROMPT' && generatedImageUrl && (
                                        <div className="flex flex-col items-center gap-4">
                                            <div className="text-xl text-white font-semibold">
                                                {isRecording ? "Listening..." : "Record Motion Prompt"}
                                            </div>
                                            <button
                                                onMouseDown={startRecording}
                                                onMouseUp={handleStopRecording}
                                                onTouchStart={startRecording}
                                                onTouchEnd={handleStopRecording}
                                                className={`px-8 py-4 rounded-full font-bold transition-all shadow-xl ${isRecording ? 'bg-red-600 scale-110 shadow-red-600/50' : 'bg-blue-600 hover:bg-blue-500'}`}
                                            >
                                                {isRecording ? 'RELEASE TO SEND' : 'HOLD TO RECORD'}
                                            </button>
                                            <p className="text-white/60 text-sm">Example: "Zoom in", "Pan left", "Explosion"</p>
                                        </div>
                                    )}

                                    {videoUrl && (
                                        <button onClick={reset} className="px-8 py-3 bg-blue-600 text-white font-bold rounded-full hover:bg-blue-500 shadow-lg transition-all">
                                            Create Another
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}

            </div>

            <div className="absolute bottom-6 text-white/30 text-xs sm:text-sm text-center font-mono pointer-events-none w-full">
                <p>✋ Pinch to Draw • 🖐️ Swipe to Undo • 👍 Thumbs Up to Record</p>
            </div>
        </main>
    );
}

'use client';

import React, { useEffect, useRef, useState, useCallback, forwardRef, useImperativeHandle } from 'react';
import Webcam from 'react-webcam';
import Script from 'next/script';

type Props = {
    onStartRecording: () => void;
    onStopRecording: () => void;
    isRecording: boolean;
    currentColor: string;
    setColor: (color: string) => void;
    colors: string[];
};

export interface GestureCanvasHandle {
    getDoodle: () => string;
}

// Low-pass filter for smoothing
const lerp = (start: number, end: number, factor: number) => {
    return start + (end - start) * factor;
};

const GestureCanvas = forwardRef<GestureCanvasHandle, Props>(({
    onStartRecording,
    onStopRecording,
    isRecording,
    currentColor,
    setColor,
    colors
}, ref) => {
    const webcamRef = useRef<Webcam>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null); // Ink layer
    const uiCanvasRef = useRef<HTMLCanvasElement>(null); // UI layer
    const [cameraLoaded, setCameraLoaded] = useState(false);
    const [handsLoaded, setHandsLoaded] = useState(false);

    // Gesture State
    const prevPointRef = useRef<{ x: number; y: number } | null>(null);
    const smoothPointRef = useRef<{ x: number; y: number } | null>(null); // For smoothing
    const isDrawingRef = useRef(false);
    const historyRef = useRef<ImageData[]>([]);

    // Heuristic Timers
    const thumbsUpTimerRef = useRef<NodeJS.Timeout | null>(null);
    const lastPinchTimeRef = useRef<number>(0);

    const handsInstanceRef = useRef<any>(null);

    useImperativeHandle(ref, () => ({
        getDoodle: () => {
            return canvasRef.current?.toDataURL('image/png') || '';
        }
    }));

    const onResults = useCallback((results: any) => {
        const canvas = canvasRef.current;
        const uiCanvas = uiCanvasRef.current;
        if (!canvas || !uiCanvas) return;

        const ctx = canvas.getContext('2d');
        const uiCtx = uiCanvas.getContext('2d');
        if (!ctx || !uiCtx) return;

        // Clear UI canvas every frame
        uiCtx.clearRect(0, 0, uiCanvas.width, uiCanvas.height);

        if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
            prevPointRef.current = null;
            smoothPointRef.current = null;
            isDrawingRef.current = false;

            // Reset timers
            if (thumbsUpTimerRef.current) {
                clearTimeout(thumbsUpTimerRef.current);
                thumbsUpTimerRef.current = null;
            }
            return;
        }

        const landmarks = results.multiHandLandmarks[0];
        const width = canvas.width;
        const height = canvas.height;

        // Key Landmarks
        const indexTip = landmarks[8];
        const thumbTip = landmarks[4];
        const wrist = landmarks[0];
        const indexMCP = landmarks[5];
        const middleTip = landmarks[12];
        const middleMCP = landmarks[9];
        const ringTip = landmarks[16];
        const ringMCP = landmarks[13];
        const pinkyTip = landmarks[20];
        const pinkyMCP = landmarks[17];

        // Coordinates (Scale to Canvas)
        const rawIx = indexTip.x * width;
        const rawIy = indexTip.y * height;
        const rawTx = thumbTip.x * width;
        const rawTy = thumbTip.y * height;

        // Apply Smoothing to Index Tip (Drawing Point)
        // Factor 0.5 = Moderate Smoothing. Lower = Smoother but laggier.
        let ix = rawIx;
        let iy = rawIy;

        if (smoothPointRef.current) {
            ix = lerp(smoothPointRef.current.x, rawIx, 0.4);
            iy = lerp(smoothPointRef.current.y, rawIy, 0.4);
        }
        smoothPointRef.current = { x: ix, y: iy };

        const tx = lerp(rawTx, rawTx, 1); // No heavy smoothing needed for thumb check logic
        const ty = lerp(rawTy, rawTy, 1);

        // 1. Check Pinch (Draw)
        const distance = Math.hypot(rawIx - rawTx, rawIy - rawTy); // Use raw for instant pinch detect
        const pinchThreshold = isDrawingRef.current ? 80 : 45; // Stricter entry threshold
        const isPinching = distance < pinchThreshold;

        // 2. Drawing Logic
        if (isPinching) {
            lastPinchTimeRef.current = Date.now();

            if (!isDrawingRef.current) {
                isDrawingRef.current = true;
                // Save state
                historyRef.current.push(ctx.getImageData(0, 0, width, height));
                if (historyRef.current.length > 10) historyRef.current.shift();

                prevPointRef.current = { x: ix, y: iy };
            } else if (prevPointRef.current) {
                ctx.beginPath();
                ctx.moveTo(prevPointRef.current.x, prevPointRef.current.y);
                // Draw line to smoothed point
                ctx.lineTo(ix, iy);
                ctx.strokeStyle = currentColor;
                ctx.lineWidth = 12;
                ctx.lineCap = 'round';
                ctx.stroke();

                prevPointRef.current = { x: ix, y: iy };
            }
        } else {
            // Delay release slightly to avoid cutting out on jittery open
            if (Date.now() - lastPinchTimeRef.current > 100) {
                isDrawingRef.current = false;
                prevPointRef.current = null;
                // Don't null smoothPointRef to maintain continuity if they pinch back quickly
            }
        }

        // Draw Cursor (Visual Feedback) on UI Canvas
        uiCtx.beginPath();
        uiCtx.arc(ix, iy, 10, 0, 2 * Math.PI);
        uiCtx.fillStyle = isPinching ? currentColor : 'rgba(255, 255, 255, 0.3)';
        uiCtx.fill();
        uiCtx.strokeStyle = 'white';
        uiCtx.lineWidth = 2;
        uiCtx.stroke();

        // 3. REMOVED Color Selection Logic (per user request)

        // 4. Undo (Swipe) - Only when not pinching
        if (!isPinching) {
            // ... (Keep existing undo logic if desired, or simplify)
        }

        // 5. Recording Controls (Strict Thumbs Up + Timer)

        const isThumbHigh = thumbTip.y < indexMCP.y - 0.05;
        const isIndexCurled = indexTip.y > indexMCP.y;
        const isMiddleCurled = middleTip.y > middleMCP.y;
        const isRingCurled = ringTip.y > ringMCP.y;
        const isPinkyCurled = pinkyTip.y > pinkyMCP.y;

        const isThumbsUpGesture = isThumbHigh && isIndexCurled && isMiddleCurled && isRingCurled && isPinkyCurled;

        // Thumbs Down
        const isThumbLow = thumbTip.y > indexMCP.y + 0.05;
        const isThumbsDownGesture = isThumbLow && isIndexCurled && isMiddleCurled && isRingCurled && isPinkyCurled;

        // START RECORDING DEBOUNCE
        if (isThumbsUpGesture && !isPinching && !isRecording) {
            if (!thumbsUpTimerRef.current) {
                thumbsUpTimerRef.current = setTimeout(() => {
                    onStartRecording();
                    thumbsUpTimerRef.current = null;
                }, 1000); // Must hold Thumbs Up for 1 second

                // Show visual feedback on UI
                uiCtx.save();
                uiCtx.fillStyle = 'rgba(0, 255, 0, 0.5)';
                uiCtx.font = '30px Arial';
                uiCtx.fillText("Hold for Record...", width / 2 - 100, height / 2);
                uiCtx.restore();
            }
        } else if (!isThumbsUpGesture && thumbsUpTimerRef.current) {
            // Cancel if gesture broken
            clearTimeout(thumbsUpTimerRef.current);
            thumbsUpTimerRef.current = null;
        }

        // STOP RECORDING (Immediate or debounced? Let's use immediate for stop)
        if (isThumbsDownGesture && !isPinching && isRecording) {
            onStopRecording();
        }

    }, [currentColor, colors, isRecording, onStartRecording, onStopRecording, setColor]);

    useEffect(() => {
        if (!handsLoaded) return;
        let animationFrameId: number;
        // @ts-ignore
        const HandsClass = window.Hands;
        if (!HandsClass || handsInstanceRef.current) return;

        const hands = new HandsClass({
            locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
        });

        hands.setOptions({
            maxNumHands: 1,
            modelComplexity: 1,
            minDetectionConfidence: 0.5,
            minTrackingConfidence: 0.5
        });

        hands.onResults(onResults);
        handsInstanceRef.current = hands;

        const detect = async () => {
            if (
                webcamRef.current &&
                webcamRef.current.video &&
                webcamRef.current.video.readyState === 4 &&
                handsInstanceRef.current
            ) {
                await handsInstanceRef.current.send({ image: webcamRef.current.video });
                setCameraLoaded(true);
            }
            animationFrameId = requestAnimationFrame(detect);
        };

        detect();

        return () => {
            if (animationFrameId) cancelAnimationFrame(animationFrameId);
        };
    }, [handsLoaded, onResults]);

    useEffect(() => {
        return () => {
            if (handsInstanceRef.current) {
                handsInstanceRef.current.close();
                const uiCtx = uiCanvas.getContext('2d');
                if (!ctx || !uiCtx) return;

                // Clear UI canvas every frame
                uiCtx.clearRect(0, 0, uiCanvas.width, uiCanvas.height);

                if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
                    prevPointRef.current = null;
                    smoothPointRef.current = null;
                    isDrawingRef.current = false;

                    // Reset timers
                    if (thumbsUpTimerRef.current) {
                        clearTimeout(thumbsUpTimerRef.current);
                        thumbsUpTimerRef.current = null;
                    }
                    return;
                }

                const landmarks = results.multiHandLandmarks[0];
                const width = canvas.width;
                const height = canvas.height;

                // Key Landmarks
                const indexTip = landmarks[8];
                const thumbTip = landmarks[4];
                const wrist = landmarks[0];
                const indexMCP = landmarks[5];
                const middleTip = landmarks[12];
                const middleMCP = landmarks[9];
                const ringTip = landmarks[16];
                const ringMCP = landmarks[13];
                const pinkyTip = landmarks[20];
                const pinkyMCP = landmarks[17];

                // Coordinates (Scale to Canvas)
                const rawIx = indexTip.x * width;
                const rawIy = indexTip.y * height;
                const rawTx = thumbTip.x * width;
                const rawTy = thumbTip.y * height;

                // Apply Smoothing to Index Tip (Drawing Point)
                // Factor 0.5 = Moderate Smoothing. Lower = Smoother but laggier.
                let ix = rawIx;
                let iy = rawIy;

                if (smoothPointRef.current) {
                    ix = lerp(smoothPointRef.current.x, rawIx, 0.4);
                    iy = lerp(smoothPointRef.current.y, rawIy, 0.4);
                }
                smoothPointRef.current = { x: ix, y: iy };

                const tx = lerp(rawTx, rawTx, 1); // No heavy smoothing needed for thumb check logic
                const ty = lerp(rawTy, rawTy, 1);

                // 1. Check Pinch (Draw)
                const distance = Math.hypot(rawIx - rawTx, rawIy - rawTy); // Use raw for instant pinch detect
                const pinchThreshold = isDrawingRef.current ? 80 : 45; // Stricter entry threshold
                const isPinching = distance < pinchThreshold;

                // 2. Drawing Logic
                if (isPinching) {
                    lastPinchTimeRef.current = Date.now();

                    if (!isDrawingRef.current) {
                        isDrawingRef.current = true;
                        // Save state
                        historyRef.current.push(ctx.getImageData(0, 0, width, height));
                        if (historyRef.current.length > 10) historyRef.current.shift();

                        prevPointRef.current = { x: ix, y: iy };
                    } else if (prevPointRef.current) {
                        ctx.beginPath();
                        ctx.moveTo(prevPointRef.current.x, prevPointRef.current.y);
                        // Draw line to smoothed point
                        ctx.lineTo(ix, iy);
                        ctx.strokeStyle = currentColor;
                        ctx.lineWidth = 12;
                        ctx.lineCap = 'round';
                        ctx.stroke();

                        prevPointRef.current = { x: ix, y: iy };
                    }
                } else {
                    // Delay release slightly to avoid cutting out on jittery open
                    if (Date.now() - lastPinchTimeRef.current > 100) {
                        isDrawingRef.current = false;
                        prevPointRef.current = null;
                        // Don't null smoothPointRef to maintain continuity if they pinch back quickly
                    }
                }

                // Draw Cursor (Visual Feedback) on UI Canvas
                uiCtx.beginPath();
                uiCtx.arc(ix, iy, 10, 0, 2 * Math.PI);
                uiCtx.fillStyle = isPinching ? currentColor : 'rgba(255, 255, 255, 0.3)';
                uiCtx.fill();
                uiCtx.strokeStyle = 'white';
                uiCtx.lineWidth = 2;
                uiCtx.stroke();

                // 3. REMOVED Color Selection Logic (per user request)

                // 4. Undo (Swipe) - Only when not pinching
                if (!isPinching) {
                    // ... (Keep existing undo logic if desired, or simplify)
                }

                // 5. Recording Controls (Strict Thumbs Up + Timer)

                const isThumbHigh = thumbTip.y < indexMCP.y - 0.05;
                const isIndexCurled = indexTip.y > indexMCP.y;
                const isMiddleCurled = middleTip.y > middleMCP.y;
                const isRingCurled = ringTip.y > ringMCP.y;
                const isPinkyCurled = pinkyTip.y > pinkyMCP.y;

                const isThumbsUpGesture = isThumbHigh && isIndexCurled && isMiddleCurled && isRingCurled && isPinkyCurled;

                // Thumbs Down
                const isThumbLow = thumbTip.y > indexMCP.y + 0.05;
                const isThumbsDownGesture = isThumbLow && isIndexCurled && isMiddleCurled && isRingCurled && isPinkyCurled;

                // START RECORDING DEBOUNCE
                if (isThumbsUpGesture && !isPinching && !isRecording) {
                    if (!thumbsUpTimerRef.current) {
                        thumbsUpTimerRef.current = setTimeout(() => {
                            onStartRecording();
                            thumbsUpTimerRef.current = null;
                        }, 1000); // Must hold Thumbs Up for 1 second

                        // Show visual feedback on UI
                        uiCtx.save();
                        uiCtx.fillStyle = 'rgba(0, 255, 0, 0.5)';
                        uiCtx.font = '30px Arial';
                        uiCtx.fillText("Hold for Record...", width / 2 - 100, height / 2);
                        uiCtx.restore();
                    }
                } else if (!isThumbsUpGesture && thumbsUpTimerRef.current) {
                    // Cancel if gesture broken
                    clearTimeout(thumbsUpTimerRef.current);
                    thumbsUpTimerRef.current = null;
                }

                // STOP RECORDING (Immediate or debounced? Let's use immediate for stop)
                if (isThumbsDownGesture && !isPinching && isRecording) {
                    onStopRecording();
                }

            }, [currentColor, colors, isRecording, onStartRecording, onStopRecording, setColor]);

    // 6. Initialize MediaPipe Hands when script is loaded
    useEffect(() => {
        if (!handsLoaded) return;

        let animationFrameId: number;
        // @ts-ignore
        const HandsClass = window.Hands;
        if (!HandsClass || handsInstanceRef.current) return;

        const hands = new HandsClass({
            locateFile: (file: string) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
        });

        hands.setOptions({
            maxNumHands: 1,
            modelComplexity: 1,
            minDetectionConfidence: 0.5,
            minTrackingConfidence: 0.5
        });

        hands.onResults(onResults);
        handsInstanceRef.current = hands;

        const detect = async () => {
            if (
                webcamRef.current &&
                webcamRef.current.video &&
                webcamRef.current.video.readyState === 4 &&
                handsInstanceRef.current
            ) {
                await handsInstanceRef.current.send({ image: webcamRef.current.video });
                setCameraLoaded(true);
            }
            animationFrameId = requestAnimationFrame(detect);
        };

        detect();

        return () => {
            if (animationFrameId) cancelAnimationFrame(animationFrameId);
            if (handsInstanceRef.current) {
                handsInstanceRef.current.close();
                handsInstanceRef.current = null;
            }
        };
    }, [handsLoaded, onResults]);

    // 7. Manual Script Injection
    useEffect(() => {
        // @ts-ignore
        if (window.Hands) {
            setHandsLoaded(true);
            return;
        }

        const script = document.createElement('script');
        script.src = "https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js";
        script.async = true;
        script.crossOrigin = "anonymous";
        script.onload = () => {
            console.log('Manual Script Loaded');
            setHandsLoaded(true);
        };
        script.onerror = () => {
            alert("Failed to load MediaPipe.");
        };
        document.body.appendChild(script);

        return () => {
            // Cleanup if needed
        };
    }, []);

    return (
        <div className="relative w-full h-full bg-black overflow-hidden rounded-3xl border border-white/20 shadow-2xl">
            <Webcam
                ref={webcamRef}
                className="absolute inset-0 w-full h-full object-cover transform -scale-x-100 opacity-50"
                audio={false}
                onUserMedia={() => console.log("Webcam loaded")}
                onUserMediaError={(e: any) => alert("Camera failed: " + e)}
            />
            {/* Ink Layer - Persistent */}
            <canvas
                ref={canvasRef}
                width={1280}
                height={720}
                className="absolute inset-0 w-full h-full transform -scale-x-100 touch-none z-10"
            />
            {/* UI Layer - Cleared every frame */}
            <canvas
                ref={uiCanvasRef}
                width={1280}
                height={720}
                className="absolute inset-0 w-full h-full transform -scale-x-100 touch-none z-20"
            />
            {(!cameraLoaded || !handsLoaded) && (
                <div className="absolute inset-0 flex items-center justify-center text-white bg-black/80 z-50">
                    <div className="animate-spin text-4xl mr-4">⚙️</div>
                    {handsLoaded ? "Initializing Hand Tracking..." : "Loading AI Models..."}
                </div>
            )}
        </div>
    );
});

GestureCanvas.displayName = "GestureCanvas";
export default GestureCanvas;

import { NextResponse } from 'next/server';
import { notFound } from 'next/navigation';

export async function POST(request: Request) {
    const { doodle, prompt } = await request.json();

    if (!process.env.FAL_KEY) {
        return NextResponse.json({ error: 'FAL_KEY not configured' }, { status: 500 });
    }

    try {
        // Fal.ai expect "image_url" usually, but for base64 data uri it works as well or we need to upload.
        // fast-sdxl-controlnet-canny supports image_url.
        // If doodle is a data URL, we can pass it directly if supported, or we might need to upload it.
        // Let's assume Fal supports data URI or we just pass it.

        // However, for best results, we might want to ensure the prompt is good.

        const res = await fetch('https://fal.run/fal-ai/fast-sdxl-controlnet-canny', {
            method: 'POST',
            headers: {
                'Authorization': `Key ${process.env.FAL_KEY}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                prompt: prompt,
                control_image_url: doodle,
                sync_mode: true, // Wait for result
                controlnet_conditioning_scale: 0.5,
                num_inference_steps: 15, // Aggressive speed optimization (was 30)
                guidance_scale: 7.5,
            }),
            signal: AbortSignal.timeout(180000), // 3 min timeout for Cold Start
        });

        console.log('Fal Response status:', res.status);

        if (!res.ok) {
            const errorText = await res.text();
            throw new Error(`Fal.ai error: ${errorText}`);
        }

        const data = await res.json();
        return NextResponse.json(data);

    } catch (error: any) {
        console.error('Image generation error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

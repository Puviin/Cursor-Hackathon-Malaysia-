import { NextResponse } from 'next/server';

export async function POST(request: Request) {
    const { imageUrl, motionPrompt } = await request.json();

    if (!process.env.IMAGINE_API_TOKEN) {
        return NextResponse.json({ error: 'IMAGINE_API_TOKEN not configured' }, { status: 500 });
    }

    try {
        // 1. Fetch image from Fal URL
        const imageRes = await fetch(imageUrl);
        if (!imageRes.ok) throw new Error('Failed to fetch source image');
        const imageBlob = await imageRes.blob();

        // 2. Prepare FormData
        const formData = new FormData();
        // Defaulting to "image.png" as filename.
        formData.append('image', imageBlob, 'source_image.png');
        formData.append('prompt', motionPrompt);
        // Default style or settings can be added here if needed

        // 3. Send to ImagineAPI
        const response = await fetch('https://api.vyro.ai/v2/video/image-to-video', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${process.env.IMAGINE_API_TOKEN}`,
            },
            body: formData,
        });

        if (!response.ok) {
            const err = await response.text();
            throw new Error(`ImagineAPI error: ${err}`);
        }

        const videoBuffer = await response.arrayBuffer();

        // 4. Return video bytes
        return new NextResponse(videoBuffer, {
            headers: {
                'Content-Type': 'video/mp4',
            },
        });

    } catch (error: any) {
        console.error('Video generation error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

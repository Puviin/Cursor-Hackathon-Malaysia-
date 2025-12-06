import { NextResponse } from 'next/server';
import OpenAI from 'openai';
import { writeFile, unlink } from 'fs/promises';
import path from 'path';
import os from 'os';
import fs from 'fs';

const openai = new OpenAI({
    apiKey: process.env.OPENAI_API_KEY,
});

export async function POST(request: Request) {
    if (!process.env.OPENAI_API_KEY) {
        return NextResponse.json({ error: 'OpenAI API Key missing' }, { status: 500 });
    }

    try {
        const formData = await request.formData();
        const file = formData.get('file') as File;

        if (!file) {
            return NextResponse.json({ error: 'No file provided' }, { status: 400 });
        }

        const buffer = Buffer.from(await file.arrayBuffer());
        // Use a generic extension or detect mime type. Browser usually sends audio/webm.
        const tempFilePath = path.join(os.tmpdir(), `upload_${Date.now()}.webm`);

        await writeFile(tempFilePath, buffer);

        const transcription = await openai.audio.transcriptions.create({
            file: fs.createReadStream(tempFilePath),
            model: 'whisper-1',
        });

        await unlink(tempFilePath); // Cleanup

        return NextResponse.json({ text: transcription.text });
    } catch (error: any) {
        console.error('Error transcribing:', error);
        // Cleanup if exists
        // (Optimization: can be handled better but good enough for MVP)
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

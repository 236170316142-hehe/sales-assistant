import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

    const form = await request.formData();
    const file = form.get('file') as File | null;
    const callId = typeof form.get('callId') === 'string' ? String(form.get('callId')) : `upload-${Date.now()}`;

    if (!file) return NextResponse.json({ error: 'file is required' }, { status: 400 });

    const arrayBuffer = await file.arrayBuffer();
    const contentType = file.type || 'application/octet-stream';

    const resp = await fetch(`${apiBaseUrl}/api/upload-transcribe?callId=${encodeURIComponent(callId)}`, {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body: arrayBuffer
    });

    const json = await resp.json().catch(() => null);
    return NextResponse.json(json ?? { error: 'no_response_from_api' }, { status: resp.status });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

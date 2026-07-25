import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
    const body = await request.json().catch(() => ({}));

    const resp = await fetch(`${apiBaseUrl}/api/deepgram/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const json = await resp.json().catch(() => null);
    return NextResponse.json(json ?? { error: 'no_response_from_api' }, { status: resp.status });
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}

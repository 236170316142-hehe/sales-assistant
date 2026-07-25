import { NextResponse } from 'next/server';

export async function GET() {
  try {
    const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
    const resp = await fetch(`${apiBaseUrl}/health-details`, { cache: 'no-store' });
    const json = await resp.json().catch(() => null);
    return NextResponse.json(json ?? { ok: false, error: 'no_response_from_api' }, { status: resp.status });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}

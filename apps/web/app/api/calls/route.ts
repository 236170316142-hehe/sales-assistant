import { NextResponse } from 'next/server';

export async function GET() {
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

  try {
    const response = await fetch(`${apiBaseUrl}/api/calls`, { cache: 'no-store' });
    const data = response.ok ? await response.json().catch(() => null) : null;

    if (!response.ok) {
      return NextResponse.json(
        {
          count: 0,
          items: [] as unknown[],
          error: 'Backend call list is temporarily unavailable',
          backendStatus: response.status,
          apiBaseUrl
        },
        { status: 200 }
      );
    }

    return NextResponse.json(data ?? { count: 0, items: [] }, { status: response.status });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      {
        error: 'Unable to reach backend call list',
        detail,
        apiBaseUrl
      },
      { status: 200 }
    );
  }
}

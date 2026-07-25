import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  const payload = (await request.json().catch(() => null)) as { to?: string } | null;
  const to = typeof payload?.to === 'string' ? payload.to.trim() : '';

  if (!/^\+[1-9]\d{7,14}$/.test(to)) {
    return NextResponse.json({ error: 'to must be an E.164 phone number, for example +15551234567' }, { status: 400 });
  }

  const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';
  const callProxySecret = process.env.CALL_PROXY_SECRET;

  // In local/dev setups we often don't have a shared secret.
  // Backend only enforces `x-call-secret` if CALL_PROXY_SECRET is configured there.
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (callProxySecret) {
    headers['x-call-secret'] = callProxySecret;
  }

  // Optional connectivity check to give clearer errors when running in cloud dev/pipelines
  const preferredProvider = (process.env.CALL_PROVIDER ?? 'twilio').trim().toLowerCase();
  let detectedProvider = preferredProvider;
  let services: Record<string, unknown> | null = null;

  try {
    let healthResp = null as Response | null;
    try {
      healthResp = await fetch(`${apiBaseUrl}/health-details`, { method: 'GET' });
    } catch (err) {
      // If the configured API base URL is a public tunnel that isn't resolvable from
      // this environment, fall back to localhost so local dev still works.
      if (!apiBaseUrl.includes('localhost') && apiBaseUrl !== 'http://127.0.0.1:4000') {
        try {
          const fallback = 'http://localhost:4000';
          const fallbackResp = await fetch(`${fallback}/health-details`, { method: 'GET' });
          if (fallbackResp.ok) {
            // switch to fallback API base for this request
            // eslint-disable-next-line no-param-reassign
            (globalThis as any).__apiBaseFallback = fallback;
            // continue without returning error
            healthResp = fallbackResp as Response;
          }
        } catch (err2) {
          // swallow and report original error below
        }
      }
    }

    if (!healthResp || !healthResp.ok) {
      const txt = (await healthResp?.text().catch(() => '')) ?? '';
      return NextResponse.json({
        error: 'API health check failed',
        status: healthResp?.status,
        detail: txt || undefined,
        apiBaseUrl
      }, { status: 502 });
    }

    const healthJson = (await healthResp.json().catch(() => null)) as { services?: Record<string, unknown> } | null;
    services = healthJson?.services ?? null;
    if (!detectedProvider) {
      const reportedProvider = typeof services?.callProvider === 'string' ? String(services.callProvider).toLowerCase() : '';
      if (reportedProvider) {
        detectedProvider = reportedProvider;
      } else if (services?.plivoVoice) {
        detectedProvider = 'plivo';
      } else {
        detectedProvider = 'twilio';
      }
    }
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return NextResponse.json({
      error: 'Unable to reach API (health-details)',
      detail,
      apiBaseUrl
    }, { status: 502 });
  }

  let response: Response;
  try {
    const effectiveBase = (globalThis as any).__apiBaseFallback ?? apiBaseUrl;
    const providerRoute = detectedProvider === 'plivo' ? 'plivo' : 'twilio';
    response = await fetch(`${effectiveBase}/api/${providerRoute}/calls`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ to })
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      {
        error: 'Network error calling backend',
        detail,
        apiBaseUrl
      },
      { status: 502 }
    );
  }

  const data = await response.json().catch(() => null);
  return NextResponse.json(
    data ?? { error: 'Unable to start call', apiBaseUrl, provider: detectedProvider || 'twilio', services },
    { status: response.status }
  );
}

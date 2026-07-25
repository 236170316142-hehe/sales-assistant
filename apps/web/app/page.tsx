import { defaultInsight } from '@sales-assistant/shared';
import LiveCallsProvider, { type ApiCall } from './components/LiveCallsProvider';
import DashboardClient from './components/DashboardClient';

type CallsResponse = {
  count?: number;
  items?: ApiCall[];
};

export default async function HomePage() {
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

  let liveDemo = defaultInsight;
  let apiHealthy = false;
  let liveCalls: ApiCall[] = [];
  try {
    const [demoResponse, healthResponse, callsResponse] = await Promise.all([
      fetch(`${apiBaseUrl}/api/demo/call`, { cache: 'no-store' }),
      fetch(`${apiBaseUrl}/health`, { cache: 'no-store' }),
      fetch(`${apiBaseUrl}/api/calls`, { cache: 'no-store' })
    ]);

    if (demoResponse.ok) {
      liveDemo = (await demoResponse.json()) as typeof defaultInsight;
    }

    apiHealthy = healthResponse.ok;

    if (callsResponse.ok) {
      const callsJson = (await callsResponse.json()) as CallsResponse;
      liveCalls = callsJson.items ?? [];
    }
  } catch {
    liveDemo = defaultInsight;
  }

  return (
    <LiveCallsProvider apiBaseUrl={apiBaseUrl} initialCalls={liveCalls}>
      <DashboardClient fallbackInsight={liveDemo} apiHealthy={apiHealthy} apiBaseUrl={apiBaseUrl} />
    </LiveCallsProvider>
  );
}
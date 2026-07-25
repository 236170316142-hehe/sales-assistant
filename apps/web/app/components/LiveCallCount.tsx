"use client";

import { useLiveCalls } from './LiveCallsProvider';

type LiveCallCountProps = {
  mode?: 'count' | 'label';
};

export default function LiveCallCount({ mode = 'count' }: LiveCallCountProps) {
  const { calls } = useLiveCalls();
  const count = calls.length;

  if (mode === 'label') {
    return <>{count ? `${count} call${count === 1 ? '' : 's'}` : 'No calls yet'}</>;
  }

  return <>{count}</>;
}

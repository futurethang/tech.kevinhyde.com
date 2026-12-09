/**
 * The manager's career summary, refetched whenever a screen that shows it mounts.
 */

import { useCallback, useEffect, useState } from 'react';
import * as api from '../services/api';
import type { CareerSummary } from '../types';

export function useCareer() {
  const [summary, setSummary] = useState<CareerSummary | null>(null);
  const [error, setError] = useState('');

  const refresh = useCallback(() => {
    api
      .getCareer()
      .then(setSummary)
      .catch((err) => setError((err as { message?: string })?.message || 'Could not load your career'));
  }, []);

  useEffect(refresh, [refresh]);

  return { summary, setSummary, error };
}

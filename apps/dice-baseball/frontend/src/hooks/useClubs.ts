/**
 * The 30 MLB clubs, fetched once per page load.
 */

import { useEffect, useState } from 'react';
import * as api from '../services/api';
import type { Club } from '../types';

let cachedClubs: Club[] | null = null;

export function useClubs() {
  const [clubs, setClubs] = useState<Club[]>(cachedClubs ?? []);
  const [error, setError] = useState('');

  useEffect(() => {
    if (cachedClubs) return;
    api
      .getClubs()
      .then(({ clubs }) => {
        cachedClubs = clubs;
        setClubs(clubs);
      })
      .catch((err) => setError((err as { message?: string })?.message || 'Could not load clubs'));
  }, []);

  return { clubs, error };
}

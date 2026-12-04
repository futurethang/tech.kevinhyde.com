/**
 * Loads the signed-in user's teams into the team store.
 */

import { useCallback, useEffect, useState } from 'react';
import { useTeamStore } from '../stores/teamStore';
import * as api from '../services/api';

export function useTeams() {
  const teams = useTeamStore((s) => s.teams);
  const setTeams = useTeamStore((s) => s.setTeams);
  const [loading, setLoading] = useState(teams.length === 0);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    try {
      const { teams } = await api.getTeams();
      setTeams(teams);
      setError('');
    } catch (err) {
      setError((err as { message?: string })?.message || 'Could not load your teams');
    } finally {
      setLoading(false);
    }
  }, [setTeams]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { teams, readyTeams: teams.filter((t) => t.rosterComplete), loading, error, reload };
}

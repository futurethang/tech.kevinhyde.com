import type { Team } from '../services/team-service.js';
import type { RosterSlot } from '../services/roster-validation.js';
import { getDataStore } from '../config.js';
import { getSupabase } from '../services/db.js';

export interface TeamRepository {
  listByUser(userId: string): Promise<Team[]>;
  getById(teamId: string): Promise<Team | null>;
  save(team: Team): Promise<void>;
  delete(teamId: string): Promise<void>;
  clear(): Promise<void>;
}

export class InMemoryTeamRepository implements TeamRepository {
  private readonly teamStore: Map<string, Team> = new Map();
  private readonly userTeamIndex: Map<string, Set<string>> = new Map();

  async listByUser(userId: string): Promise<Team[]> {
    const userTeamIds = this.userTeamIndex.get(userId) || new Set<string>();
    const teams: Team[] = [];

    for (const teamId of userTeamIds) {
      const team = this.teamStore.get(teamId);
      if (team) {
        teams.push(team);
      }
    }

    return teams;
  }

  async getById(teamId: string): Promise<Team | null> {
    return this.teamStore.get(teamId) || null;
  }

  async save(team: Team): Promise<void> {
    this.teamStore.set(team.id, team);
    if (!this.userTeamIndex.has(team.userId)) {
      this.userTeamIndex.set(team.userId, new Set<string>());
    }
    this.userTeamIndex.get(team.userId)!.add(team.id);
  }

  async delete(teamId: string): Promise<void> {
    const team = this.teamStore.get(teamId);
    if (!team) return;

    this.teamStore.delete(teamId);
    const userTeamIds = this.userTeamIndex.get(team.userId);
    if (userTeamIds) {
      userTeamIds.delete(teamId);
    }
  }

  async clear(): Promise<void> {
    this.teamStore.clear();
    this.userTeamIndex.clear();
  }
}

interface TeamRow {
  id: string;
  user_id: string;
  name: string;
  is_active: boolean;
  roster: RosterSlot[] | null;
  roster_complete: boolean;
  created_at: string;
  updated_at: string | null;
}

const TEAM_COLUMNS = 'id, user_id, name, is_active, roster, roster_complete, created_at, updated_at';

function toTeam(row: TeamRow): Team {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    isActive: row.is_active,
    roster: row.roster ?? [],
    rosterComplete: row.roster_complete,
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? undefined,
  };
}

/**
 * Rosters are stored as JSONB on teams rather than in roster_slots: the
 * roster_slots constraints (one player per position, 'P' not 'SP') can't
 * represent the tier rosters the app supports.
 */
export class SupabaseTeamRepository implements TeamRepository {
  async listByUser(userId: string): Promise<Team[]> {
    const { data, error } = await getSupabase().from('teams').select(TEAM_COLUMNS).eq('user_id', userId);
    if (error) throw error;
    return (data as TeamRow[]).map(toTeam);
  }

  async getById(teamId: string): Promise<Team | null> {
    const { data, error } = await getSupabase().from('teams').select(TEAM_COLUMNS).eq('id', teamId).maybeSingle();
    if (error) throw error;
    return data ? toTeam(data as TeamRow) : null;
  }

  async save(team: Team): Promise<void> {
    const { error } = await getSupabase().from('teams').upsert({
      id: team.id,
      user_id: team.userId,
      name: team.name,
      is_active: team.isActive,
      roster: team.roster ?? [],
      roster_complete: team.rosterComplete,
      created_at: team.createdAt,
      updated_at: team.updatedAt ?? team.createdAt,
    });
    if (error) throw error;
  }

  async delete(teamId: string): Promise<void> {
    const { error } = await getSupabase().from('teams').delete().eq('id', teamId);
    if (error) throw error;
  }

  async clear(): Promise<void> {
    throw new Error('Refusing to clear teams in Supabase');
  }
}

export const teamRepository: TeamRepository =
  getDataStore() === 'supabase' ? new SupabaseTeamRepository() : new InMemoryTeamRepository();

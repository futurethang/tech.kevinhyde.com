// @ts-nocheck
/**
 * Supabase Service Layer - MLB player data access
 */

import { getSupabase } from './db.js';
import type { MLBPlayer } from '../types/contracts/index';

// Database types
interface Database {
  public: {
    Tables: {
      users: {
        Row: {
          id: string;
          email: string;
          username: string;
          avatar_url: string | null;
          created_at: string;
          updated_at: string;
          games_played: number;
          wins: number;
          losses: number;
        };
        Insert: Omit<Database['public']['Tables']['users']['Row'], 'id' | 'created_at' | 'updated_at'>;
        Update: Partial<Database['public']['Tables']['users']['Insert']>;
      };
      mlb_players: {
        Row: {
          mlb_id: number;
          full_name: string;
          first_name: string;
          last_name: string;
          primary_position: string;
          jersey_number: string | null;
          current_team: string | null;
          is_active: boolean;
          photo_url: string | null;
          batting_stats: any;
          pitching_stats: any;
          fielding_stats: any;
          height: string | null;
          weight: number | null;
          birth_date: string | null;
          debut_date: string | null;
          bat_side: 'L' | 'R' | 'S' | null;
          throw_side: 'L' | 'R' | null;
          salary: number | null;
          overall_rating: number | null;
          last_updated: string;
        };
        Insert: Omit<Database['public']['Tables']['mlb_players']['Row'], 'last_updated'>;
        Update: Partial<Database['public']['Tables']['mlb_players']['Insert']>;
      };
      teams: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          abbreviation: string | null;
          logo_url: string | null;
          primary_color: string;
          secondary_color: string;
          is_active: boolean;
          created_at: string;
          updated_at: string;
          games_played: number;
          wins: number;
          losses: number;
        };
        Insert: Omit<Database['public']['Tables']['teams']['Row'], 'id' | 'created_at' | 'updated_at'>;
        Update: Partial<Database['public']['Tables']['teams']['Insert']>;
      };
      roster_slots: {
        Row: {
          id: string;
          team_id: string;
          mlb_player_id: number | null;
          position: string;
          batting_order: number | null;
          is_starting_pitcher: boolean;
        };
        Insert: Omit<Database['public']['Tables']['roster_slots']['Row'], 'id'>;
        Update: Partial<Database['public']['Tables']['roster_slots']['Insert']>;
      };
      game_sessions: {
        Row: {
          id: string;
          join_code: string | null;
          status: string;
          home_user_id: string | null;
          home_team_id: string | null;
          home_ready: boolean;
          visitor_user_id: string | null;
          visitor_team_id: string | null;
          visitor_ready: boolean;
          game_state: any;
          winner_id: string | null;
          final_score_home: number | null;
          final_score_visitor: number | null;
          created_at: string;
          started_at: string | null;
          completed_at: string | null;
          last_activity: string;
        };
        Insert: Omit<Database['public']['Tables']['game_sessions']['Row'], 'id' | 'created_at' | 'last_activity'>;
        Update: Partial<Database['public']['Tables']['game_sessions']['Insert']>;
      };
      game_moves: {
        Row: {
          id: string;
          game_id: string;
          move_number: number;
          inning: number;
          is_top_of_inning: boolean;
          player_id: string;
          batter_mlb_id: number | null;
          pitcher_mlb_id: number | null;
          dice_roll: number[] | null;
          outcome: string;
          description: string | null;
          state_after: any;
          runs_scored: number;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['game_moves']['Row'], 'id' | 'created_at'>;
        Update: Partial<Database['public']['Tables']['game_moves']['Insert']>;
      };
    };
  };
}

// Team abbreviation -> full MLB API name mapping
// The MLB API stores full team names (e.g. "New York Yankees") but the frontend filters by abbreviation ("NYY")
const TEAM_ABBREV_TO_NAME: Record<string, string> = {
  'NYY': 'New York Yankees',
  'BOS': 'Boston Red Sox',
  'TB': 'Tampa Bay Rays',
  'BAL': 'Baltimore Orioles',
  'TOR': 'Toronto Blue Jays',
  'CLE': 'Cleveland Guardians',
  'MIN': 'Minnesota Twins',
  'CWS': 'Chicago White Sox',
  'DET': 'Detroit Tigers',
  'KC': 'Kansas City Royals',
  'HOU': 'Houston Astros',
  'TEX': 'Texas Rangers',
  'ATH': 'Athletics',
  'OAK': 'Athletics',
  'LAA': 'Los Angeles Angels',
  'SEA': 'Seattle Mariners',
  'ATL': 'Atlanta Braves',
  'MIA': 'Miami Marlins',
  'NYM': 'New York Mets',
  'PHI': 'Philadelphia Phillies',
  'WSH': 'Washington Nationals',
  'MIL': 'Milwaukee Brewers',
  'CHC': 'Chicago Cubs',
  'CIN': 'Cincinnati Reds',
  'PIT': 'Pittsburgh Pirates',
  'STL': 'St. Louis Cardinals',
  'AZ': 'Arizona Diamondbacks',
  'COL': 'Colorado Rockies',
  'LAD': 'Los Angeles Dodgers',
  'SD': 'San Diego Padres',
  'SF': 'San Francisco Giants',
};

const AL_ABBREVS = ['NYY','BOS','TB','BAL','TOR','CLE','MIN','CWS','DET','KC','HOU','TEX','ATH','LAA','SEA'];
const NL_ABBREVS = ['ATL','MIA','NYM','PHI','WSH','MIL','CHC','CIN','PIT','STL','AZ','COL','LAD','SD','SF'];

function getTeamNamesForLeague(league: string): string[] {
  const abbrevs = league === 'AL' ? AL_ABBREVS : league === 'NL' ? NL_ABBREVS : [];
  return abbrevs.map(a => TEAM_ABBREV_TO_NAME[a]).filter(Boolean);
}

/**
 * MLB player reads/writes. User, team and game persistence live in repositories/.
 */
class SupabaseService {
  private get client() {
    return getSupabase();
  }

  // =========================================
  // MLB Player Management
  // =========================================
  
  async upsertMLBPlayer(player: Partial<MLBPlayer>): Promise<void> {
    const { error } = await this.client
      .from('mlb_players')
      .upsert({
        mlb_id: player.mlbId!,
        full_name: player.fullName!,
        first_name: player.firstName!,
        last_name: player.lastName!,
        primary_position: player.primaryPosition!,
        jersey_number: player.jerseyNumber,
        current_team: player.currentTeam,
        is_active: player.isActive ?? true,
        photo_url: player.photoUrl,
        batting_stats: player.battingStats,
        pitching_stats: player.pitchingStats,
        height: player.height,
        weight: player.weight,
        bat_side: player.batSide as any,
        throw_side: player.throwSide as any
      })
      .eq('mlb_id', player.mlbId!);
    
    if (error) throw error;
  }
  
  async getMLBPlayers(filters?: {
    position?: string;
    team?: string;
    league?: string;
    search?: string;
    sort?: string;
    order?: 'asc' | 'desc';
    limit?: number;
    offset?: number;
    minOps?: number;
    maxOps?: number;
    minEra?: number;
    maxEra?: number;
    minHr?: number;
    maxHr?: number;
    minRbi?: number;
    maxRbi?: number;
  }): Promise<{ players: MLBPlayer[]; total: number }> {
    // Build the main query
    let query = this.client
      .from('mlb_players')
      .select('*', { count: 'exact' })
      .eq('is_active', true);

    // Apply filters
    if (filters?.position) {
      query = query.eq('primary_position', filters.position);
    }

    // Team filter: translate abbreviation to full team name stored in DB
    if (filters?.team) {
      const teamName = TEAM_ABBREV_TO_NAME[filters.team] || filters.team;
      query = query.eq('current_team', teamName);
    }

    // League filter: get all team names for the league and use IN filter
    if (filters?.league && !filters?.team) {
      const leagueTeamNames = getTeamNamesForLeague(filters.league);
      if (leagueTeamNames.length > 0) {
        query = query.in('current_team', leagueTeamNames);
      }
    }

    if (filters?.search) {
      query = query.ilike('full_name', `%${filters.search}%`);
    }

    // Stats filters - use -> (JSON accessor, preserves numeric type for comparison)
    // NOT ->> (text accessor, would do text comparison: "9" > "30")
    if (filters?.minOps !== undefined) {
      query = query.gte('batting_stats->ops', filters.minOps);
    }
    if (filters?.maxOps !== undefined) {
      query = query.lte('batting_stats->ops', filters.maxOps);
    }
    if (filters?.minEra !== undefined) {
      query = query.gte('pitching_stats->era', filters.minEra);
    }
    if (filters?.maxEra !== undefined) {
      query = query.lte('pitching_stats->era', filters.maxEra);
    }
    if (filters?.minHr !== undefined) {
      query = query.gte('batting_stats->homeRuns', filters.minHr);
    }
    if (filters?.maxHr !== undefined) {
      query = query.lte('batting_stats->homeRuns', filters.maxHr);
    }
    if (filters?.minRbi !== undefined) {
      query = query.gte('batting_stats->rbi', filters.minRbi);
    }
    if (filters?.maxRbi !== undefined) {
      query = query.lte('batting_stats->rbi', filters.maxRbi);
    }

    // Sorting - use -> for JSONB (preserves numeric type)
    const sort = filters?.sort || 'ops';
    const order = filters?.order || 'desc';

    if (sort === 'name') {
      query = query.order('full_name', { ascending: order === 'asc' });
    } else if (sort === 'ops' || sort === 'avg' || sort === 'hr' || sort === 'rbi') {
      const field = sort === 'hr' ? 'homeRuns' : sort;
      query = query.order(`batting_stats->${field}`, {
        ascending: order === 'asc',
        nullsFirst: false,
      });
    } else if (sort === 'era' || sort === 'whip' || sort === 'wins') {
      query = query.order(`pitching_stats->${sort}`, {
        ascending: order === 'asc',
        nullsFirst: false,
      });
    }

    // Pagination
    if (filters?.offset !== undefined && filters?.limit !== undefined) {
      query = query.range(filters.offset, filters.offset + filters.limit - 1);
    } else if (filters?.limit) {
      query = query.limit(filters.limit);
    }

    const { data, error, count } = await query;

    if (error) throw error;

    return {
      players: (data || []).map(this.mapToMLBPlayer),
      total: count || 0
    };
  }
  
  async getMLBPlayerById(mlbId: number): Promise<MLBPlayer | null> {
    const { data, error } = await this.client
      .from('mlb_players')
      .select('*')
      .eq('mlb_id', mlbId)
      .single();
    
    if (error || !data) return null;
    return this.mapToMLBPlayer(data);
  }
  
  private mapToMLBPlayer(data: any): MLBPlayer {
    return {
      mlbId: data.mlb_id,
      fullName: data.full_name,
      firstName: data.first_name,
      lastName: data.last_name,
      primaryPosition: data.primary_position,
      jerseyNumber: data.jersey_number,
      currentTeam: data.current_team,
      isActive: data.is_active,
      photoUrl: data.photo_url,
      battingStats: data.batting_stats,
      pitchingStats: data.pitching_stats,
      height: data.height,
      weight: data.weight,
      batSide: data.bat_side,
      throwSide: data.throw_side
    };
  }
  
}

export const supabase = new SupabaseService();

export type { Database };

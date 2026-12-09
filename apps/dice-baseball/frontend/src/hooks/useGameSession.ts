/**
 * useGameSession - game sync lifecycle, event handlers, and game actions
 */

import { useEffect, useState } from 'react';
import { useGameStore } from '../stores/gameStore';
import { useAuthStore } from '../stores/authStore';
import { useShowStore } from '../fx/showStore';
import * as api from '../services/api';
import * as gameSync from '../services/gameSync';
import type { RollResultEvent } from '../types/contracts/index.js';
import type { GameState, GameTier, TierProfile, Game, Grade, ManagerState } from '../types';

export function useGameSession(gameId: string | undefined) {
  const user = useAuthStore((s) => s.user);

  const setGame = useGameStore((s) => s.setGame);
  const setGameState = useGameStore((s) => s.setGameState);
  const setTierAndRules = useGameStore((s) => s.setTierAndRules);
  const setManager = useGameStore((s) => s.setManager);
  const addPlayLogEntry = useGameStore((s) => s.addPlayLogEntry);
  const setConnected = useGameStore((s) => s.setConnected);
  const setMyTurn = useGameStore((s) => s.setMyTurn);
  const setOpponentConnected = useGameStore((s) => s.setOpponentConnected);
  const setRolling = useGameStore((s) => s.setRolling);
  const setLastRoll = useGameStore((s) => s.setLastRoll);
  const resetGame = useGameStore((s) => s.resetGame);

  const currentGame = useGameStore((s) => s.currentGame);
  const gameState = useGameStore((s) => s.gameState);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [gameEnded, setGameEnded] = useState(false);
  const [winner, setWinner] = useState<string | null>(null);
  // A play is on screen: the show runner holds the next roll until it settles
  const isResultHold = useShowStore((s) => s.busy && s.phase !== 'windup' && s.phase !== 'spin');

  function updateTurn(state: GameState, game?: Game) {
    const currentGame = game || useGameStore.getState().currentGame;
    const currentUser = useAuthStore.getState().user;

    if (!currentGame || !currentUser) return;

    const isVisitor = currentUser.id === currentGame.visitorUserId;
    const myTurn = isVisitor ? state.isTopOfInning : !state.isTopOfInning;
    setMyTurn(myTurn);

    if (myTurn) {
      setError('');
    }
  }

  useEffect(() => {
    let cancelled = false;
    let cleanup: (() => void) | undefined;

    async function init(id: string): Promise<(() => void) | undefined> {
      setLoading(true);
      try {
        const game = await api.getGameById(id);
        setGame(game);

        if (game.status === 'active' && game.visitorUserId) {
          setOpponentConnected(true);
          if (game.state) {
            setGameState(game.state);
            updateTurn(game.state, game);
          }
        }

        setConnected(true);
        gameSync.clearHandlers();

        const unsubs = [
          gameSync.on<{ state: GameState; tier?: GameTier; rules?: TierProfile }>('game:state', ({ state, tier, rules }) => {
            setGameState(state);
            if (tier && rules) {
              setTierAndRules(tier, rules);
            }
          }),
          gameSync.on<ManagerState>('game:manager', (manager) => setManager(manager)),
          gameSync.on<RollResultEvent>('game:roll-result', (result) => {
            // The show goes first, so the screen is already holding the
            // pre-play picture when the truth below lands (GAME-FEEL H2)
            useShowStore.getState().enqueue(result);
            setLastRoll(result.diceRolls, result.outcome);
            setGameState(result.newState);
            addPlayLogEntry(result);
            setRolling(false);
            setError('');
          }),
          gameSync.on<{ winnerId: string }>('game:ended', ({ winnerId }) => {
            setGameEnded(true);
            setWinner(winnerId);
          }),
          gameSync.on<{ userId: string }>('opponent:connected', () => {
            setOpponentConnected(true);
          }),
          gameSync.on<{ userId: string; timeout: number }>('opponent:disconnected', ({ timeout }) => {
            setOpponentConnected(false, timeout);
          }),
          gameSync.on<{ error: string; message: string }>('error', ({ message }) => {
            setError(message);
            setRolling(false);
            useShowStore.getState().abort();
          }),
        ];

        const me = useAuthStore.getState().user;
        if (me) gameSync.watchGame(game, me.id);

        return () => unsubs.forEach((u) => u?.());
      } catch (err: unknown) {
        const errorObj = err as { message?: string };
        setError(errorObj.message || 'Failed to load game');
        return undefined;
      } finally {
        setLoading(false);
      }
    }

    if (gameId) {
      init(gameId).then((cleanupFn) => {
        if (cancelled) {
          cleanupFn?.();
          return;
        }
        cleanup = cleanupFn;
      });
    }

    return () => {
      cancelled = true;
      cleanup?.();
      gameSync.clearHandlers();
      gameSync.stop();
      resetGame();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Zustand actions are stable; only re-run on gameId change
  }, [gameId]);

  // Update turn whenever game state changes
  useEffect(() => {
    if (currentGame && gameState && user) {
      const isVisitor = user.id === currentGame.visitorUserId;
      const myTurn = isVisitor ? gameState.isTopOfInning : !gameState.isTopOfInning;
      setMyTurn(myTurn);
      if (myTurn) setError('');
    }
  }, [gameState, currentGame, user, setMyTurn]);

  /**
   * Take your turn. The show runner has already started the dice spinning.
   * `call` answers the pending manager's call.
   */
  function handleRoll(call?: { id: number; grade: Grade }) {
    if (!gameId) return;
    const { isMyTurn, isRolling } = useGameStore.getState();
    if (!isMyTurn || isRolling) {
      useShowStore.getState().abort();
      return;
    }
    setRolling(true);
    void gameSync.rollDice(gameId, call);
  }

  const isCpuGame = currentGame?.opponent === 'cpu';
  // The computer bats as the visitor, in the top of each inning
  const isCpuTurn = isCpuGame && currentGame?.status === 'active' && !!gameState?.isTopOfInning && !gameEnded;

  /** Roll the computer's at-bat. Only valid in games against the CPU. */
  function rollForCpu(call?: { id: number; grade: Grade }) {
    if (!gameId) return;
    const { isRolling } = useGameStore.getState();
    if (!isCpuTurn || isRolling) {
      useShowStore.getState().abort();
      return;
    }
    setRolling(true);
    void gameSync.rollDice(gameId, call);
  }

  function handleForfeit() {
    if (!gameId) return;
    void gameSync.forfeitGame(gameId);
  }

  return {
    loading,
    error,
    gameEnded,
    winner,
    isResultHold,
    isCpuGame,
    isCpuTurn,
    handleRoll,
    rollForCpu,
    handleForfeit,
  };
}

/**
 * Auth: sign in or create an account.
 */

import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Input, Button } from '../components/common';
import { Die } from '../components/riso';
import { useAuthStore } from '../stores/authStore';
import { register, login } from '../services/api';

export function Auth() {
  const navigate = useNavigate();
  const { setUser } = useAuthStore();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    email: '',
    username: '',
    password: '',
  });

  function getErrorMessage(err: unknown, fallback: string): string {
    if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
      return err.message;
    }
    return fallback;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const response = mode === 'login'
        ? await login(formData.email, formData.password)
        : await register(formData.email, formData.username, formData.password);

      setUser(response.user, response.token);
      navigate('/');
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Authentication failed'));
    } finally {
      setLoading(false);
    }
  };

  // Development quick login
  const handleQuickLogin = async () => {
    setError(null);
    setLoading(true);

    try {
      // Random suffix: two tabs logging in the same millisecond must not collide
      const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const testEmail = `test${suffix}@example.com`;
      const testUsername = `Player_${suffix}`.slice(0, 20);

      const response = await register(testEmail, testUsername, 'password123');
      setUser(response.user, response.token);
      navigate('/');
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Quick login failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <main className="flex-1 max-w-md w-full mx-auto px-5 py-10">
        <div className="relative">
          <div className="absolute -right-4 -top-2 w-36 h-36 rounded-full halftone text-[var(--color-pink)] opacity-70" aria-hidden />
          <div className="relative flex gap-3 mb-3" aria-hidden>
            <div className="rotate-[-10deg]">
              <Die value={5} size={44} />
            </div>
            <div className="rotate-[8deg] mt-2">
              <Die value={2} size={44} fill="var(--color-paper-light)" plate="var(--color-blue)" />
            </div>
          </div>
          <h1 className="relative font-varsity text-6xl leading-[0.88] misprint" style={{ textTransform: 'none' }}>
            Dice
            <br />
            Baseball
          </h1>
        </div>

        <div className="mt-8 flex border-[2.5px] border-[var(--color-ink)]" role="tablist" aria-label="Account">
          {(['login', 'register'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={mode === tab}
              onClick={() => {
                setMode(tab);
                setError(null);
              }}
              className={`flex-1 h-12 font-cond font-extrabold uppercase text-lg ${
                mode === tab ? 'bg-[var(--color-ink)] text-[var(--color-paper-light)]' : 'bg-[var(--color-paper-light)]'
              }`}
            >
              {tab === 'login' ? 'Sign in' : 'New player'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-6 grid gap-4">
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            placeholder="you@example.com"
            required
          />
          {mode === 'register' && (
            <Input
              label="Username"
              type="text"
              autoComplete="username"
              value={formData.username}
              onChange={(e) => setFormData({ ...formData, username: e.target.value })}
              placeholder="BabeRuth27"
              hint="3–20 letters, numbers or _"
              pattern="[A-Za-z0-9_]{3,20}"
              required
            />
          )}
          <Input
            label="Password"
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            value={formData.password}
            onChange={(e) => setFormData({ ...formData, password: e.target.value })}
            placeholder="••••••••"
            required
          />

          {error && (
            <p className="p-3 border-[2.5px] border-[var(--color-ink)] bg-[var(--color-red)] font-bold" role="alert">
              {error}
            </p>
          )}

          <Button type="submit" variant="roll" size="lg" className="w-full mt-2" isLoading={loading}>
            {mode === 'login' ? 'Sign in' : 'Create account'}
          </Button>
        </form>

        {import.meta.env.DEV && (
          <button
            type="button"
            onClick={handleQuickLogin}
            data-testid="auth-quick-login"
            className="mt-8 w-full font-cond font-extrabold uppercase underline decoration-2 underline-offset-4 decoration-[var(--color-green)]"
            disabled={loading}
          >
            Quick dev login (creates a test account)
          </button>
        )}
      </main>
    </div>
  );
}

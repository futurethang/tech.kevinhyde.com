/**
 * Header: a printed masthead strip. Titles are set in the varsity face with
 * the pink plate slipped off-register.
 */

import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';

interface HeaderProps {
  title: string;
  showBack?: boolean;
  /** Where the back arrow goes; defaults to the previous page */
  backTo?: string;
  rightAction?: ReactNode;
}

export function Header({ title, showBack = false, backTo, rightAction }: HeaderProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const isHome = location.pathname === '/';

  return (
    <header className="sticky top-0 z-40 bg-[var(--color-paper)] border-b-[2.5px] border-[var(--color-ink)]">
      <div className="max-w-xl mx-auto flex items-center justify-between h-16 px-4 gap-3">
        <div className="flex items-center gap-2 min-w-0">
          {showBack && !isHome && (
            <button
              type="button"
              aria-label="Back"
              onClick={() => (backTo ? navigate(backTo) : window.history.length > 1 ? navigate(-1) : navigate('/'))}
              className="-ml-2 h-11 w-11 grid place-items-center text-[var(--color-ink)] hover:text-[var(--color-pink-deep)]"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24">
                <path strokeLinecap="square" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
          )}
          <h1 className="font-varsity text-2xl normal-case truncate misprint-sm" style={{ textTransform: 'none' }}>
            {title}
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">{rightAction}</div>
      </div>
      {/* Registration strip: the three plates the page is printed with */}
      <div className="flex h-1.5">
        <div className="flex-1 bg-[var(--color-pink)]" />
        <div className="flex-1 bg-[var(--color-blue)]" />
        <div className="flex-1 bg-[var(--color-yellow)]" />
      </div>
    </header>
  );
}

/** Home link styled as a small wordmark, for screens that need one. */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <Link to="/" className={`font-varsity text-xl leading-none misprint-sm ${className}`}>
      Dice Baseball
    </Link>
  );
}

interface PageContainerProps {
  children: ReactNode;
  className?: string;
}

export function PageContainer({ children, className = '' }: PageContainerProps) {
  return (
    <main className={`flex-1 ${className}`}>
      <div className="max-w-xl mx-auto px-4 py-6">{children}</div>
    </main>
  );
}

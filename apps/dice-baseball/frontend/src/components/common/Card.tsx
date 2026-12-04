/**
 * Card: a printed panel with an ink keyline and an off-register shadow plate.
 */

import { type CSSProperties, type ReactNode, type HTMLAttributes } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'interactive' | 'highlighted';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  /** Colour of the offset shadow plate */
  plate?: string;
  children: ReactNode;
}

const paddingStyles = {
  none: '',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-6',
};

export function Card({
  variant = 'default',
  padding = 'md',
  plate,
  className = '',
  style,
  children,
  ...props
}: CardProps) {
  const shade =
    plate ?? (variant === 'highlighted' ? 'var(--color-yellow)' : variant === 'interactive' ? 'var(--color-blue)' : 'var(--color-pink)');

  return (
    <div
      className={`plate ${variant === 'interactive' ? 'press cursor-pointer' : ''} ${paddingStyles[padding]} ${className}`}
      style={{ '--plate': shade, ...style } as CSSProperties}
      {...props}
    >
      {children}
    </div>
  );
}

interface CardHeaderProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}

export function CardHeader({ title, subtitle, action }: CardHeaderProps) {
  return (
    <div className="flex items-start justify-between gap-3 mb-4">
      <div>
        <h3 className="text-2xl">{title}</h3>
        {subtitle && <p className="text-sm text-[var(--color-ink-soft)] mt-1">{subtitle}</p>}
      </div>
      {action && <div>{action}</div>}
    </div>
  );
}

interface CardContentProps {
  children: ReactNode;
  className?: string;
}

export function CardContent({ children, className = '' }: CardContentProps) {
  return <div className={className}>{children}</div>;
}

interface CardFooterProps {
  children: ReactNode;
  className?: string;
}

export function CardFooter({ children, className = '' }: CardFooterProps) {
  return <div className={`mt-4 pt-4 border-t-2 border-dashed border-[var(--color-ink)] ${className}`}>{children}</div>;
}

/**
 * Button: a printed plate that sinks into its offset shadow when pressed.
 */

import { type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'roll';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  children: ReactNode;
}

const variants: Record<NonNullable<ButtonProps['variant']>, { className: string; plate?: string }> = {
  primary: { className: 'bg-[var(--color-blue)] text-[var(--color-paper-light)]', plate: 'var(--color-pink)' },
  secondary: { className: 'bg-[var(--color-paper-light)] text-[var(--color-ink)]', plate: 'var(--color-blue)' },
  danger: { className: 'bg-[var(--color-red)] text-[var(--color-ink)]', plate: 'var(--color-ink)' },
  roll: { className: 'bg-[var(--color-yellow)] text-[var(--color-ink)]', plate: 'var(--color-pink)' },
  ghost: {
    className:
      'bg-transparent text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] underline decoration-2 underline-offset-4 decoration-[var(--color-pink)]',
  },
};

const sizes = {
  sm: 'px-3 py-1.5 text-base min-h-[40px]',
  md: 'px-5 py-2.5 text-lg min-h-[48px]',
  lg: 'px-6 py-3.5 text-2xl min-h-[60px]',
};

function look(variant: NonNullable<ButtonProps['variant']>, size: NonNullable<ButtonProps['size']>) {
  const { className: variantClass, plate } = variants[variant];
  const printed = plate ? 'border-[2.5px] border-[var(--color-ink)] shadow-[4px_4px_0_var(--plate)] press' : '';
  return {
    className: `inline-flex items-center justify-center gap-2 font-cond font-extrabold uppercase tracking-wide leading-none select-none ${printed} ${variantClass} ${sizes[size]}`,
    style: plate ? ({ '--plate': plate } as CSSProperties) : {},
  };
}

export function Button({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled,
  className = '',
  style,
  children,
  ...props
}: ButtonProps) {
  const printed = look(variant, size);

  return (
    <button
      className={`${printed.className} disabled:opacity-45 disabled:cursor-not-allowed ${className}`}
      style={{ ...printed.style, ...style }}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading ? (
        <>
          <span className="inline-block h-4 w-4 border-[3px] border-current border-r-transparent rounded-full animate-spin" />
          Loading
        </>
      ) : (
        children
      )}
    </button>
  );
}

/** A router link that looks like a Button. */
export function ButtonLink({
  variant = 'primary',
  size = 'md',
  className = '',
  style,
  ...props
}: LinkProps & Pick<ButtonProps, 'variant' | 'size'>) {
  const printed = look(variant, size);
  return <Link className={`${printed.className} ${className}`} style={{ ...printed.style, ...style }} {...props} />;
}

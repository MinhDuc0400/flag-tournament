import { forwardRef, type ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'pick' | 'soft' | 'dark' | 'outline' | 'danger';
export type ButtonSize = 'md' | 'lg' | 'huge';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-turf text-white',
  pick: 'bg-pick text-ink',
  soft: 'bg-soft text-ink',
  dark: 'bg-ink text-white',
  danger: 'bg-danger text-white',
  // Not a player: no team colour can look like it.
  outline: 'bg-white text-ink shadow-[inset_0_0_0_3px_theme(colors.ink)]',
};

// 46px is the smallest button allowed while recording plays.
const sizes: Record<ButtonSize, string> = {
  md: 'min-h-[46px] px-3 text-base',
  lg: 'min-h-[60px] px-4 text-lg',
  huge: 'min-h-[96px] px-4 font-display text-3xl font-bold',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'soft', size = 'md', type = 'button', className = '', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex select-none items-center justify-center gap-2 rounded-[10px] font-semibold disabled:cursor-default disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`.trim()}
      {...rest}
    />
  );
});

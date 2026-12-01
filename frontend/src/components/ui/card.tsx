import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string;
  subtitle?: string;
  variant?: 'default' | 'ticket';
}

export const Card: React.FC<CardProps> = ({
  title,
  subtitle,
  variant = 'default',
  children,
  className = '',
  ...props
}) => {
  return (
    <div
      className={`rounded-card border border-line bg-surface p-6 ${variant === 'ticket' ? 'ticket-card shadow-none' : 'shadow-[var(--shadow-soft)]'} ${className}`}
      {...props}
    >
      {(title || subtitle) && (
        <div className="mb-4">
          {title && <h3 className="font-display text-lg font-semibold text-foreground">{title}</h3>}
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
        </div>
      )}
      {children}
    </div>
  );
};


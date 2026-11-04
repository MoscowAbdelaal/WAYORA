import React from 'react';

export interface FeedbackBannerProps {
  type?: 'success' | 'info' | 'warning' | 'error';
  message: string;
  onDismiss?: () => void;
}

export const FeedbackBanner: React.FC<FeedbackBannerProps> = ({
  type = 'info',
  message,
  onDismiss,
}) => {
  const styles = {
    success: 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950 dark:border-emerald-800 dark:text-emerald-200',
    info: 'bg-blue-50 border-blue-200 text-blue-800 dark:bg-blue-950 dark:border-blue-800 dark:text-blue-200',
    warning: 'bg-amber-50 border-amber-200 text-amber-800 dark:bg-amber-950 dark:border-amber-800 dark:text-amber-200',
    error: 'bg-red-50 border-red-200 text-red-800 dark:bg-red-950 dark:border-red-800 dark:text-red-200',
  };

  return (
    <div className={`p-4 rounded-xl border flex items-center justify-between text-sm shadow-xs ${styles[type]}`}>
      <span className="font-medium">{message}</span>
      {onDismiss && (
        <button
          onClick={onDismiss}
          className="ml-4 text-xs font-semibold uppercase tracking-wider opacity-75 hover:opacity-100 cursor-pointer"
        >
          Dismiss
        </button>
      )}
    </div>
  );
};

'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import type { ReportableContentType } from '../../types/blog';
import { Button } from '../../components/ui/button';
import { FeedbackMessage } from '../../components/ui/feedback-message';
import { submitContentReport } from '../../lib/api/reports';
import {
  extractApiErrorMessage,
  getApiErrorStatus,
  MAX_REPORT_REASON_LENGTH,
  REPORT_REASON_PRESETS,
} from '../../lib/utils/blog-format';

export interface ReportContentPanelProps {
  contentType: ReportableContentType;
  contentId: string;
  isAuthenticated: boolean;
  loginHref?: string;
  label?: string;
}

export function ReportContentPanel({
  contentType,
  contentId,
  isAuthenticated,
  loginHref,
  label = 'Report',
}: ReportContentPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<string>(
    REPORT_REASON_PRESETS[0],
  );
  const [customDetails, setCustomDetails] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedState, setSubmittedState] = useState<
    'idle' | 'submitted' | 'duplicate'
  >('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (submittedState === 'submitted') {
    return (
      <FeedbackMessage tone="success" title="Report submitted">
        Thank you. Our moderation team has received your report for this {contentType}.
      </FeedbackMessage>
    );
  }

  if (submittedState === 'duplicate') {
    return (
      <FeedbackMessage tone="info" title="Already reported">
        You have already submitted a report for this {contentType}. Duplicate reports are not created.
      </FeedbackMessage>
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;

    const trimmedDetails = customDetails.trim();
    const combinedReason =
      selectedPreset === 'Other policy violation'
        ? trimmedDetails
        : trimmedDetails
          ? `${selectedPreset}: ${trimmedDetails}`
          : selectedPreset;

    if (!combinedReason) {
      setErrorMessage('Please provide a reason for your report.');
      return;
    }

    if (combinedReason.length > MAX_REPORT_REASON_LENGTH) {
      setErrorMessage(
        `Report reason must be at most ${MAX_REPORT_REASON_LENGTH} characters.`,
      );
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      await submitContentReport({
        contentType,
        contentId,
        reason: combinedReason,
      });
      setSubmittedState('submitted');
      setIsOpen(false);
    } catch (error) {
      const status = getApiErrorStatus(error);
      if (status === 409) {
        setSubmittedState('duplicate');
        setIsOpen(false);
      } else if (status === 401 || status === 403) {
        setErrorMessage(
          'Please sign in with a registered user account to report content.',
        );
      } else {
        setErrorMessage(
          extractApiErrorMessage(
            error,
            'Could not submit report. Please try again.',
          ),
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-3">
      {!isOpen ? (
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setErrorMessage(null);
            setIsOpen(true);
          }}
        >
          {label}
        </Button>
      ) : (
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-700 dark:bg-zinc-900/70">
          {!isAuthenticated ? (
            <FeedbackMessage
              tone="info"
              title="Sign in required to report content"
              action={
                <>{loginHref && <Link href={loginHref} className="inline-flex min-h-11 items-center rounded-full bg-brand px-4 text-sm font-semibold text-white dark:text-background">Sign in to continue</Link>}<Button variant="outline" size="sm" onClick={() => setIsOpen(false)}>Close</Button></>
              }
            >
              Only authenticated registered users can submit content reports.
            </FeedbackMessage>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Report this {contentType}
                </h4>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                >
                  Cancel
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor={`report-reason-select-${contentType}-${contentId}`}
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Reason category
                </label>
                <select
                  id={`report-reason-select-${contentType}-${contentId}`}
                  value={selectedPreset}
                  onChange={(e) => setSelectedPreset(e.target.value)}
                  className="min-h-10 rounded-lg border border-zinc-300 bg-surface px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  {REPORT_REASON_PRESETS.map((preset) => (
                    <option key={preset} value={preset}>
                      {preset}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor={`report-details-${contentType}-${contentId}`}
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Additional details{' '}
                  {selectedPreset === 'Other policy violation'
                    ? '(required)'
                    : '(optional)'}
                </label>
                <textarea
                  id={`report-details-${contentType}-${contentId}`}
                  rows={3}
                  maxLength={MAX_REPORT_REASON_LENGTH}
                  value={customDetails}
                  onChange={(e) => setCustomDetails(e.target.value)}
                  placeholder="Describe why this content violates community guidelines..."
                  className="rounded-lg border border-zinc-300 bg-surface px-3 py-2 text-sm text-zinc-900 shadow-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>

              {errorMessage && (
                <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">
                  {errorMessage}
                </p>
              )}

              <div className="flex items-center gap-2">
                <Button
                  type="submit"
                  variant="danger"
                  size="sm"
                  isLoading={isSubmitting}
                >
                  Submit report
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSubmitting}
                  onClick={() => setIsOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

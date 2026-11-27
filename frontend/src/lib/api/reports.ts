import type { ContentReport, ReportableContentType } from '../../types/blog';
import { apiClient } from './client';

export interface SubmitContentReportInput {
  contentType: ReportableContentType;
  contentId: string;
  reason: string;
}

export function submitContentReport(
  input: SubmitContentReportInput,
): Promise<ContentReport> {
  return apiClient.post<ContentReport>('/reports', {
    contentType: input.contentType,
    contentId: input.contentId,
    reason: input.reason.trim(),
  });
}

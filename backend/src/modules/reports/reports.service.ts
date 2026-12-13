import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, paginationMetadata } from '../../common/pagination/pagination';
import { MODERATABLE_CONTENT_TYPES } from '../admin/dto/moderate-content.dto';
import type { ModeratableContentType } from '../admin/dto/moderate-content.dto';
import { BlogPost, BlogPostStatus } from '../blog/schemas/blog-post.schema';
import { BlogComment } from '../blog/schemas/blog-comment.schema';
import { HotelReview } from '../hotels/schemas/hotel-review.schema';
import { Itinerary } from '../../itineraries/schemas/itinerary.schema';
import { ContentReport, ContentReportDocument, ReportStatus } from './schemas/content-report.schema';
import { ContentReportResponseDto } from './dto/content-report-response.dto';
import { ListReportsQueryDto } from './dto/list-reports-query.dto';
import { REPORT_RESOLUTION_ACTIONS, ResolveContentReportDto } from './dto/resolve-content-report.dto';
import { AdminContentModerationService } from '../admin/admin-content-moderation.service';
import { AdminAuditLogService } from '../admin/admin-audit-log.service';
import { AdminAuditAction, AdminAuditTargetType } from '../admin/schemas/admin-audit-log.schema';

export interface SubmitReportInput {
  contentType?: ModeratableContentType;
  type?: ModeratableContentType;
  contentId?: string;
  id?: string;
  reason: string;
}

@Injectable()
export class ReportsService {
  constructor(
    @Optional() @InjectModel(ContentReport.name) private readonly reports?: Model<ContentReportDocument>,
    @Optional() @InjectModel(BlogPost.name) private readonly posts?: Model<BlogPost>,
    @Optional() @InjectModel(BlogComment.name) private readonly comments?: Model<BlogComment>,
    @Optional() @InjectModel(HotelReview.name) private readonly reviews?: Model<HotelReview>,
    @Optional() @InjectModel(Itinerary.name) private readonly itineraries?: Model<Itinerary>,
    @Optional() private readonly moderation?: AdminContentModerationService,
    @Optional() private readonly auditLog?: AdminAuditLogService,
  ) {}

  /**
   * Submits a report from an authenticated user against supported content (GEN-09).
   * Validates target content exists and is reportable.
   * Enforces one-report-per-user-per-item rule.
   */
  async createReport(reporterId: string, input: SubmitReportInput): Promise<ContentReportResponseDto> {
    const reportModel = this.requireReportsModel();
    const contentType = input.contentType || input.type;
    const contentId = input.contentId || input.id;
    const reason = typeof input.reason === 'string' ? input.reason.trim() : '';

    if (!contentType || !MODERATABLE_CONTENT_TYPES.includes(contentType)) {
      throw new BadRequestException('A valid content type (post, comment, review, itinerary) is required');
    }

    if (!contentId || !Types.ObjectId.isValid(contentId)) {
      throw new BadRequestException('A valid 24-character hexadecimal content ID is required');
    }

    if (!reason || reason.length < 1 || reason.length > 1000) {
      throw new BadRequestException('A report reason between 1 and 1000 characters is required');
    }

    // Validate that the target content item exists and is reportable.
    await this.assertContentReportable(contentType, contentId);

    // Enforce one-report-per-user-per-item at the application layer.
    const existing = await reportModel.findOne({
      reporterId,
      contentType,
      contentId,
    }).exec();

    if (existing) {
      throw new ConflictException('You have already reported this content');
    }

    try {
      const created = await reportModel.create({
        reporterId,
        contentType,
        contentId,
        reason,
        status: ReportStatus.Open,
        resolvedAt: null,
        resolvedBy: null,
        resolutionAction: null,
      });

      return this.mapReport(created);
    } catch (error: any) {
      // Catch MongoDB unique index collision error (E11000) for compound index { reporterId, contentType, contentId }
      if (error?.code === 11000) {
        throw new ConflictException('You have already reported this content');
      }
      throw error;
    }
  }

  /**
   * Retrieves a paginated list of content reports for administrative moderation (GEN-09, GEN-10).
   */
  async listReports(query: ListReportsQueryDto) {
    const reportModel = this.requireReportsModel();
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, query.limit ?? DEFAULT_PAGE_SIZE));

    const filter: Record<string, unknown> = {};
    if (query.status) {
      filter.status = query.status;
    }
    if (query.contentType) {
      filter.contentType = query.contentType;
    }

    const [docs, total] = await Promise.all([
      reportModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      reportModel.countDocuments(filter).exec(),
    ]);

    const reports = docs.map((doc) => this.mapReport(doc));
    const metadata = paginationMetadata(page, limit, total);

    return {
      reports,
      pagination: metadata,
      total: metadata.total,
      page: metadata.page,
      limit: metadata.limit,
      totalPages: metadata.totalPages,
      hasNextPage: metadata.hasNextPage,
      hasPreviousPage: metadata.hasPreviousPage,
    };
  }

  /**
   * Retrieves a single content report by ID.
   */
  async getReport(id: string): Promise<ContentReportResponseDto> {
    const reportModel = this.requireReportsModel();
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('A valid 24-character hexadecimal report ID is required');
    }
    const report = await reportModel.findById(id).exec();
    if (!report) {
      throw new NotFoundException('Report not found');
    }

    return this.mapReport(report);
  }

  async resolveReport(
    actorId: string,
    id: string,
    input: ResolveContentReportDto,
  ): Promise<ContentReportResponseDto> {
    const reportModel = this.requireReportsModel();
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('A valid 24-character hexadecimal report ID is required');
    }
    if (!REPORT_RESOLUTION_ACTIONS.includes(input?.action)) {
      throw new BadRequestException('Resolution action must be dismiss, hide, or delete');
    }
    const report = await reportModel.findById(id).exec();
    if (!report) throw new NotFoundException('Report not found');
    if (report.status !== ReportStatus.Open) {
      throw new ConflictException('This report has already been resolved');
    }

    const status = input.action === 'dismiss'
      ? ReportStatus.Dismissed
      : input.action === 'hide'
        ? ReportStatus.Hidden
        : ReportStatus.Deleted;

    if (input.action !== 'dismiss') {
      if (!this.moderation) {
        throw new ServiceUnavailableException('Content moderation is unavailable because the database is not configured');
      }
      if (input.action === 'hide') {
        await this.moderation.hide(actorId, report.contentType, report.contentId);
      } else {
        await this.moderation.remove(actorId, report.contentType, report.contentId);
      }
    }

    const updated = await reportModel.findOneAndUpdate(
      { _id: report._id, status: ReportStatus.Open },
      { $set: { status, resolvedAt: new Date(), resolvedBy: actorId, resolutionAction: input.action } },
      { returnDocument: 'after' },
    ).exec();
    if (!updated) throw new ConflictException('This report was resolved by another administrator');
    if (input.action === 'dismiss') await this.recordDismissalAudit(actorId, id);
    return this.mapReport(updated);
  }

  /**
   * Verifies that the referenced target content exists and is eligible for reporting.
   * Drafts, deleted posts, private itineraries, and hidden items return NotFoundException.
   */
  private async assertContentReportable(contentType: ModeratableContentType, contentId: string): Promise<void> {
    const objectId = new Types.ObjectId(contentId);

    switch (contentType) {
      case 'post': {
        if (!this.posts) {
          throw new ServiceUnavailableException('Blog posts service is unavailable because the database is not configured');
        }
        const post = await this.posts.findOne({
          _id: objectId,
          status: BlogPostStatus.Published,
          deletedAt: null,
          isHidden: { $ne: true },
        }).exec();
        if (!post) {
          throw new NotFoundException('Blog post not found or is not eligible for reporting');
        }
        break;
      }

      case 'comment': {
        if (!this.comments) {
          throw new ServiceUnavailableException('Blog comments service is unavailable because the database is not configured');
        }
        const comment = await this.comments.findOne({
          _id: objectId,
          isHidden: { $ne: true },
        }).exec();
        if (!comment || !Types.ObjectId.isValid(comment.postId)) {
          throw new NotFoundException('Blog comment not found or is not eligible for reporting');
        }
        if (!this.posts) {
          throw new ServiceUnavailableException('Blog posts service is unavailable because the database is not configured');
        }
        const parentPost = await this.posts.findOne({
          _id: new Types.ObjectId(comment.postId),
          status: BlogPostStatus.Published,
          deletedAt: null,
          isHidden: { $ne: true },
        }).exec();
        if (!parentPost) {
          throw new NotFoundException('Blog comment not found or is not eligible for reporting');
        }
        break;
      }

      case 'review': {
        if (!this.reviews) {
          throw new ServiceUnavailableException('Hotel reviews service is unavailable because the database is not configured');
        }
        const review = await this.reviews.findOne({
          _id: objectId,
          isHidden: { $ne: true },
        }).exec();
        if (!review) {
          throw new NotFoundException('Hotel review not found or is not eligible for reporting');
        }
        break;
      }

      case 'itinerary': {
        if (!this.itineraries) {
          throw new ServiceUnavailableException('Itineraries service is unavailable because the database is not configured');
        }
        const itinerary = await this.itineraries.findOne({
          _id: objectId,
          visibility: 'Public',
          isHidden: { $ne: true },
        }).exec();
        if (!itinerary) {
          throw new NotFoundException('Public itinerary not found or is not eligible for reporting');
        }
        break;
      }

      default:
        throw new BadRequestException(`Unsupported content type: ${contentType}`);
    }
  }

  private mapReport(doc: any): ContentReportResponseDto {
    return {
      id: doc._id.toString(),
      reporterId: doc.reporterId,
      contentType: doc.contentType,
      contentId: doc.contentId,
      reason: doc.reason,
      status: doc.status,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      resolvedAt: doc.resolvedAt ?? null,
      resolvedBy: doc.resolvedBy ?? null,
      resolutionAction: doc.resolutionAction ?? null,
    };
  }

  private async recordDismissalAudit(actorId: string, reportId: string) {
    if (!this.auditLog) {
      throw new ServiceUnavailableException('Administrative audit logging is unavailable because the database is not configured');
    }
    await this.auditLog.record(actorId, AdminAuditAction.ContentReportDismissed, AdminAuditTargetType.ContentReport, reportId);
  }

  private requireReportsModel(): Model<ContentReportDocument> {
    if (!this.reports) {
      throw new ServiceUnavailableException('Reports service is unavailable because the database is not configured');
    }
    return this.reports;
  }
}

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Types } from 'mongoose';
import { UserRole } from '../auth/schemas/user.schema';
import { REQUIRED_ROLES_METADATA } from '../authorization/roles.decorator';
import { BlogPostStatus } from '../blog/schemas/blog-post.schema';
import { ReportsService } from './reports.service';
import { ReportsController } from './reports.controller';
import { ContentReportSchema, ReportStatus } from './schemas/content-report.schema';
import { AdminAuditAction, AdminAuditTargetType } from '../admin/schemas/admin-audit-log.schema';
import { AdminReportsController } from './admin-reports.controller';

describe('User Content Reporting (GEN-09)', () => {
  const reporterId = '607f1f77bcf86cd799439001';
  const validObjectId = '507f1f77bcf86cd799439011';
  const result = (val: unknown) => ({ exec: jest.fn().mockResolvedValue(val) });

  describe('ContentReportSchema', () => {
    it('defines a compound unique index on { reporterId, contentType, contentId }', () => {
      const indexes = ContentReportSchema.indexes();
      const compoundUniqueIndex = indexes.find(([fields, options]) => {
        return (
          fields.reporterId === 1 &&
          fields.contentType === 1 &&
          fields.contentId === 1 &&
          options?.unique === true
        );
      });
      expect(compoundUniqueIndex).toBeDefined();
    });
  });

  describe('ReportsService - createReport', () => {
    let mockReportModel: any;
    let mockPostModel: any;
    let mockCommentModel: any;
    let mockReviewModel: any;
    let mockItineraryModel: any;
    let service: ReportsService;

    beforeEach(() => {
      mockReportModel = {
        findOne: jest.fn().mockReturnValue(result(null)),
        create: jest.fn().mockImplementation((doc) =>
          Promise.resolve({
            ...doc,
            _id: new Types.ObjectId(validObjectId),
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        ),
      };

      mockPostModel = {
        findOne: jest.fn().mockReturnValue(
          result({
            _id: new Types.ObjectId(validObjectId),
            status: BlogPostStatus.Published,
            deletedAt: null,
            isHidden: false,
          }),
        ),
      };

      mockCommentModel = {
        findOne: jest.fn().mockReturnValue(
          result({
            _id: new Types.ObjectId(validObjectId),
            postId: validObjectId,
            isHidden: false,
          }),
        ),
      };

      mockReviewModel = {
        findOne: jest.fn().mockReturnValue(
          result({
            _id: new Types.ObjectId(validObjectId),
            isHidden: false,
          }),
        ),
      };

      mockItineraryModel = {
        findOne: jest.fn().mockReturnValue(
          result({
            _id: new Types.ObjectId(validObjectId),
            visibility: 'Public',
            isHidden: false,
          }),
        ),
      };

      service = new ReportsService(
        mockReportModel,
        mockPostModel,
        mockCommentModel,
        mockReviewModel,
        mockItineraryModel,
      );
    });

    it('successfully reports a published blog post with reason and Open status', async () => {
      const report = await service.createReport(reporterId, {
        contentType: 'post',
        contentId: validObjectId,
        reason: 'Inappropriate language in post body',
      });

      expect(report).toMatchObject({
        id: validObjectId,
        reporterId,
        contentType: 'post',
        contentId: validObjectId,
        reason: 'Inappropriate language in post body',
        status: ReportStatus.Open,
      });

      expect(mockPostModel.findOne).toHaveBeenCalledWith({
        _id: new Types.ObjectId(validObjectId),
        status: BlogPostStatus.Published,
        deletedAt: null,
        isHidden: { $ne: true },
      });
      expect(mockReportModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          reporterId,
          contentType: 'post',
          contentId: validObjectId,
          reason: 'Inappropriate language in post body',
          status: ReportStatus.Open,
        }),
      );
    });

    it('successfully reports a blog comment with alias parameters (type, id)', async () => {
      const report = await service.createReport(reporterId, {
        type: 'comment',
        id: validObjectId,
        reason: 'Offensive comment',
      });

      expect(report.contentType).toBe('comment');
      expect(report.contentId).toBe(validObjectId);
      expect(mockCommentModel.findOne).toHaveBeenCalledWith({
        _id: new Types.ObjectId(validObjectId),
        isHidden: { $ne: true },
      });
      expect(mockPostModel.findOne).toHaveBeenCalledWith({
        _id: new Types.ObjectId(validObjectId),
        status: BlogPostStatus.Published,
        deletedAt: null,
        isHidden: { $ne: true },
      });
    });

    it('successfully reports a hotel review', async () => {
      const report = await service.createReport(reporterId, {
        contentType: 'review',
        contentId: validObjectId,
        reason: 'Fake or defamatory review',
      });

      expect(report.contentType).toBe('review');
      expect(mockReviewModel.findOne).toHaveBeenCalledWith({
        _id: new Types.ObjectId(validObjectId),
        isHidden: { $ne: true },
      });
    });

    it('successfully reports a public itinerary', async () => {
      const report = await service.createReport(reporterId, {
        contentType: 'itinerary',
        contentId: validObjectId,
        reason: 'Spam itinerary links',
      });

      expect(report.contentType).toBe('itinerary');
      expect(mockItineraryModel.findOne).toHaveBeenCalledWith({
        _id: new Types.ObjectId(validObjectId),
        visibility: 'Public',
        isHidden: { $ne: true },
      });
    });

    it('enforces one-report-per-user-per-item and throws ConflictException on duplicate application check', async () => {
      mockReportModel.findOne.mockReturnValue(
        result({
          _id: new Types.ObjectId(),
          reporterId,
          contentType: 'post',
          contentId: validObjectId,
        }),
      );

      await expect(
        service.createReport(reporterId, {
          contentType: 'post',
          contentId: validObjectId,
          reason: 'Second report attempt',
        }),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(mockReportModel.create).not.toHaveBeenCalled();
    });

    it('catches Mongo duplicate key error (code 11000) and throws ConflictException', async () => {
      mockReportModel.findOne.mockReturnValue(result(null));
      mockReportModel.create.mockRejectedValue({ code: 11000, message: 'E11000 duplicate key error' });

      await expect(
        service.createReport(reporterId, {
          contentType: 'post',
          contentId: validObjectId,
          reason: 'Concurrent duplicate report',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects reporting if post does not exist', async () => {
      mockPostModel.findOne.mockReturnValue(result(null));

      await expect(
        service.createReport(reporterId, {
          contentType: 'post',
          contentId: validObjectId,
          reason: 'Non-existent post',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects reporting if post is hidden or draft', async () => {
      mockPostModel.findOne.mockReturnValue(result(null));

      await expect(
        service.createReport(reporterId, {
          contentType: 'post',
          contentId: validObjectId,
          reason: 'Draft or hidden post',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects reporting if comment is hidden or does not exist', async () => {
      mockCommentModel.findOne.mockReturnValue(result(null));

      await expect(
        service.createReport(reporterId, {
          contentType: 'comment',
          contentId: validObjectId,
          reason: 'Hidden comment',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects reporting a comment when its parent post is no longer publicly visible', async () => {
      mockPostModel.findOne.mockReturnValue(result(null));

      await expect(service.createReport(reporterId, {
        contentType: 'comment',
        contentId: validObjectId,
        reason: 'Offensive comment on unavailable post',
      })).rejects.toBeInstanceOf(NotFoundException);
      expect(mockReportModel.create).not.toHaveBeenCalled();
    });

    it('rejects reporting if hotel review is hidden or does not exist', async () => {
      mockReviewModel.findOne.mockReturnValue(result(null));

      await expect(
        service.createReport(reporterId, {
          contentType: 'review',
          contentId: validObjectId,
          reason: 'Hidden review',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects reporting if itinerary is private or hidden', async () => {
      mockItineraryModel.findOne.mockReturnValue(result(null));

      await expect(
        service.createReport(reporterId, {
          contentType: 'itinerary',
          contentId: validObjectId,
          reason: 'Private itinerary',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects invalid or unsupported content types with BadRequestException', async () => {
      await expect(
        service.createReport(reporterId, {
          contentType: 'airline' as any,
          contentId: validObjectId,
          reason: 'Unsupported type',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects malformed content IDs with BadRequestException', async () => {
      await expect(
        service.createReport(reporterId, {
          contentType: 'post',
          contentId: 'invalid-id-string',
          reason: 'Bad ID',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects blank or missing reason with BadRequestException', async () => {
      await expect(
        service.createReport(reporterId, {
          contentType: 'post',
          contentId: validObjectId,
          reason: '   ',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('fails with ServiceUnavailableException when report database is not configured', async () => {
      const unconfiguredService = new ReportsService();

      await expect(
        unconfiguredService.createReport(reporterId, {
          contentType: 'post',
          contentId: validObjectId,
          reason: 'Test reason',
        }),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('ReportsService - listReports and getReport', () => {
    let mockReportModel: any;
    let service: ReportsService;

    beforeEach(() => {
      const docs = [
        {
          _id: new Types.ObjectId(validObjectId),
          reporterId,
          contentType: 'post',
          contentId: validObjectId,
          reason: 'Inappropriate language',
          status: ReportStatus.Open,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ];

      const queryChain = {
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue(docs),
      };

      mockReportModel = {
        find: jest.fn().mockReturnValue(queryChain),
        countDocuments: jest.fn().mockReturnValue(result(1)),
        findById: jest.fn().mockImplementation((id: string) => {
          if (id === validObjectId) {
            return result(docs[0]);
          }
          return result(null);
        }),
      };

      service = new ReportsService(mockReportModel);
    });

    it('returns paginated reports with complete metadata', async () => {
      const response = await service.listReports({ page: 1, limit: 10, status: ReportStatus.Open });

      expect(response.reports).toHaveLength(1);
      expect(response.total).toBe(1);
      expect(response.page).toBe(1);
      expect(response.limit).toBe(10);
      expect(response.totalPages).toBe(1);
      expect(response.pagination).toEqual({
        page: 1,
        limit: 10,
        total: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      });
      expect(mockReportModel.find).toHaveBeenCalledWith({ status: ReportStatus.Open });
    });

    it('returns an empty report collection with zero-page metadata when filters match nothing', async () => {
      const chain = {
        sort: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        exec: jest.fn().mockResolvedValue([]),
      };
      mockReportModel.find.mockReturnValue(chain);
      mockReportModel.countDocuments.mockReturnValue(result(0));

      await expect(service.listReports({ page: 1, limit: 10, status: ReportStatus.Resolved }))
        .resolves.toEqual({
          reports: [],
          pagination: {
            page: 1,
            limit: 10,
            total: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPreviousPage: false,
          },
          total: 0,
          page: 1,
          limit: 10,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        });
      expect(mockReportModel.find).toHaveBeenCalledWith({ status: ReportStatus.Resolved });
    });

    it('retrieves single report by ID', async () => {
      const report = await service.getReport(validObjectId);
      expect(report.id).toBe(validObjectId);
      expect(report.status).toBe(ReportStatus.Open);
    });

    it('throws NotFoundException for non-existent report ID', async () => {
      const nonExistentId = '507f1f77bcf86cd799439099';
      await expect(service.getReport(nonExistentId)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws BadRequestException for malformed report ID', async () => {
      await expect(service.getReport('not-a-valid-id')).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('Controllers - Authorization & Decorators', () => {
    it('enforces UserRole.RegisteredUser authorization on ReportsController routes', () => {
      const reflector = new Reflector();
      const rolesCreate = reflector.get<UserRole[]>(REQUIRED_ROLES_METADATA, ReportsController.prototype.createReport);
      const rolesParam = reflector.get<UserRole[]>(REQUIRED_ROLES_METADATA, ReportsController.prototype.reportContentByParam);

      expect(rolesCreate).toContain(UserRole.RegisteredUser);
      expect(rolesParam).toContain(UserRole.RegisteredUser);
    });

    it('enforces UserRole.Administrator authorization on AdminReportsController routes', () => {
      const reflector = new Reflector();
      const rolesList = reflector.get<UserRole[]>(REQUIRED_ROLES_METADATA, AdminReportsController.prototype.listReports);
      const rolesGet = reflector.get<UserRole[]>(REQUIRED_ROLES_METADATA, AdminReportsController.prototype.getReport);
      const rolesResolve = reflector.get<UserRole[]>(REQUIRED_ROLES_METADATA, AdminReportsController.prototype.resolveReport);

      expect(rolesList).toContain(UserRole.Administrator);
      expect(rolesGet).toContain(UserRole.Administrator);
      expect(rolesResolve).toContain(UserRole.Administrator);
    });

    it('forwards createReport request to ReportsService', async () => {
      const mockService = {
        createReport: jest.fn().mockResolvedValue({ id: validObjectId }),
      };
      const controller = new ReportsController(mockService as any);
      const req: any = { authUser: { id: reporterId, role: UserRole.RegisteredUser } };

      const body = { contentType: 'post' as const, contentId: validObjectId, reason: 'Test' };
      const res = await controller.createReport(req, body);

      expect(res).toEqual({ id: validObjectId });
      expect(mockService.createReport).toHaveBeenCalledWith(reporterId, body);
    });

    it('forwards reportContentByParam request to ReportsService', async () => {
      const mockService = {
        createReport: jest.fn().mockResolvedValue({ id: validObjectId }),
      };
      const controller = new ReportsController(mockService as any);
      const req: any = { authUser: { id: reporterId, role: UserRole.RegisteredUser } };

      const params = { type: 'post' as const, id: validObjectId };
      const body = { reason: 'Test param' };
      const res = await controller.reportContentByParam(req, params, body);

      expect(res).toEqual({ id: validObjectId });
      expect(mockService.createReport).toHaveBeenCalledWith(reporterId, {
        contentType: 'post',
        contentId: validObjectId,
        reason: 'Test param',
      });
    });

    it('forwards listReports request to ReportsService', async () => {
      const mockService = {
        listReports: jest.fn().mockResolvedValue({ reports: [], total: 0 }),
      };
      const controller = new AdminReportsController(mockService as any);
      const query = { page: 1, limit: 10 };
      const res = await controller.listReports(query);

      expect(res).toEqual({ reports: [], total: 0 });
      expect(mockService.listReports).toHaveBeenCalledWith(query);
    });

    it('forwards report resolution with the authenticated administrator identity', async () => {
      const mockService = {
        resolveReport: jest.fn().mockResolvedValue({ id: validObjectId, status: ReportStatus.Dismissed }),
      };
      const controller = new AdminReportsController(mockService as any);
      const request: any = { authUser: { id: 'admin-1', role: UserRole.Administrator } };
      const body = { action: 'dismiss' as const };
      await expect(controller.resolveReport(request, validObjectId, body)).resolves.toEqual({ id: validObjectId, status: ReportStatus.Dismissed });
      expect(mockService.resolveReport).toHaveBeenCalledWith('admin-1', validObjectId, body);
    });
  });

  describe('ReportsService - resolveReport (GEN-10)', () => {
    const reportId = new Types.ObjectId();
    const contentId = new Types.ObjectId().toString();
    const openReport = {
      _id: reportId,
      reporterId,
      contentType: 'post',
      contentId,
      reason: 'Spam',
      status: ReportStatus.Open,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    function fixture() {
      const updated = { ...openReport, status: ReportStatus.Dismissed, resolvedBy: 'admin-1', resolutionAction: 'dismiss' };
      const reports = {
        findById: jest.fn().mockReturnValue(result(openReport)),
        findOneAndUpdate: jest.fn().mockReturnValue(result(updated)),
      };
      const moderation = { hide: jest.fn().mockResolvedValue({}), remove: jest.fn().mockResolvedValue({}) };
      const audit = { record: jest.fn().mockResolvedValue(undefined) };
      const service = new ReportsService(reports as any, undefined, undefined, undefined, undefined, moderation as any, audit as any);
      return { reports, moderation, audit, service, updated };
    }

    it.each([
      ['dismiss', ReportStatus.Dismissed],
      ['hide', ReportStatus.Hidden],
      ['delete', ReportStatus.Deleted],
    ] as const)('resolves an open report with %s', async (action, status) => {
      const { reports, moderation, audit, service, updated } = fixture();
      updated.status = status;
      updated.resolutionAction = action;
      await expect(service.resolveReport('admin-1', reportId.toString(), { action })).resolves.toMatchObject({ status, resolutionAction: action });
      if (action === 'dismiss') {
        expect(audit.record).toHaveBeenCalledWith('admin-1', AdminAuditAction.ContentReportDismissed, AdminAuditTargetType.ContentReport, reportId.toString());
      } else if (action === 'hide') {
        expect(moderation.hide).toHaveBeenCalledWith('admin-1', 'post', contentId);
      } else {
        expect(moderation.remove).toHaveBeenCalledWith('admin-1', 'post', contentId);
      }
      expect(reports.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: reportId, status: ReportStatus.Open },
        expect.objectContaining({ $set: expect.objectContaining({ status, resolvedBy: 'admin-1', resolutionAction: action }) }),
        { returnDocument: 'after' },
      );
    });

    it('rejects an already resolved report without reapplying moderation', async () => {
      const reports = { findById: jest.fn().mockReturnValue(result({ ...openReport, status: ReportStatus.Hidden })) };
      const moderation = { hide: jest.fn(), remove: jest.fn() };
      const service = new ReportsService(reports as any, undefined, undefined, undefined, undefined, moderation as any, undefined);
      await expect(service.resolveReport('admin-1', reportId.toString(), { action: 'hide' })).rejects.toBeInstanceOf(ConflictException);
      expect(moderation.hide).not.toHaveBeenCalled();
    });

    it('does not create a dismissal audit record when a concurrent resolution wins', async () => {
      const { reports, audit, service } = fixture();
      reports.findOneAndUpdate.mockReturnValue(result(null));

      await expect(service.resolveReport('admin-1', reportId.toString(), { action: 'dismiss' }))
        .rejects.toBeInstanceOf(ConflictException);
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('rejects an unsupported resolution action before changing the report', async () => {
      const { reports, moderation, service } = fixture();
      await expect(service.resolveReport('admin-1', reportId.toString(), { action: 'restore' as never })).rejects.toBeInstanceOf(BadRequestException);
      expect(moderation.hide).not.toHaveBeenCalled();
      expect(moderation.remove).not.toHaveBeenCalled();
      expect(reports.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });
});

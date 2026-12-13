import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { AdminContentModerationService } from './admin-content-moderation.service';
import { AdminAuditAction, AdminAuditTargetType } from './schemas/admin-audit-log.schema';

describe('AdminContentModerationService (GEN-10)', () => {
  const id = '507f1f77bcf86cd799439011';
  const result = (value: unknown) => ({ exec: jest.fn().mockResolvedValue(value) });

  it('hides a post and records the successful action', async () => {
    const posts = { findOneAndUpdate: jest.fn().mockReturnValue(result({ _id: id })) };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const service = new AdminContentModerationService(posts as any, undefined, undefined, undefined, audit as any);
    await expect(service.hide('admin', 'post', id)).resolves.toEqual({ id, type: 'post', hidden: true });
    expect(audit.record).toHaveBeenCalledWith('admin', AdminAuditAction.ContentHidden, AdminAuditTargetType.BlogPost, id);
  });

  it('does not audit when the target does not exist', async () => {
    const posts = { findOneAndUpdate: jest.fn().mockReturnValue(result(null)) };
    const audit = { record: jest.fn() };
    const service = new AdminContentModerationService(posts as any, undefined, undefined, undefined, audit as any);
    await expect(service.hide('admin', 'post', id)).rejects.toBeInstanceOf(NotFoundException);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('allows admin moderation previews of hidden posts using an explicit safe projection', async () => {
    const hiddenPost = { _id: id, title: 'Reported title', body: 'Reported body', isHidden: true };
    const exec = jest.fn().mockResolvedValue(hiddenPost);
    const query = { select: jest.fn().mockReturnThis(), lean: jest.fn().mockReturnThis(), exec };
    const posts = { findById: jest.fn().mockReturnValue(query) };
    const service = new AdminContentModerationService(posts as any);

    await expect(service.getContent('post', id)).resolves.toEqual({ id, type: 'post', content: hiddenPost });
    expect(posts.findById).toHaveBeenCalledWith(expect.anything());
    expect(query.select).toHaveBeenCalledWith('title body tags images status authorId isHidden deletedAt createdAt updatedAt');
  });

  it('returns not found for missing content and rejects invalid identifiers', async () => {
    const query = { select: jest.fn().mockReturnThis(), lean: jest.fn().mockReturnThis(), exec: jest.fn().mockResolvedValue(null) };
    const posts = { findById: jest.fn().mockReturnValue(query) };
    const service = new AdminContentModerationService(posts as any);

    await expect(service.getContent('post', id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getContent('post', 'bad-id')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('records a successful deletion after the target is deleted', async () => {
    const events: string[] = [];
    const comments = {
      deleteOne: jest.fn().mockReturnValue({ exec: jest.fn().mockImplementation(async () => {
        events.push('deleted');
        return { deletedCount: 1 };
      }) }),
    };
    const audit = { record: jest.fn().mockImplementation(async () => { events.push('audited'); }) };
    const service = new AdminContentModerationService(undefined, comments as any, undefined, undefined, audit as any);

    await expect(service.remove('admin', 'comment', id)).resolves.toEqual({ id, type: 'comment', deleted: true });
    expect(events).toEqual(['deleted', 'audited']);
    expect(audit.record).toHaveBeenCalledWith('admin', AdminAuditAction.ContentDeleted, AdminAuditTargetType.BlogComment, id);
  });

  it('does not delete content when audit logging is not configured', async () => {
    const comments = { deleteOne: jest.fn() };
    const service = new AdminContentModerationService(undefined, comments as any);

    await expect(service.remove('admin', 'comment', id)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(comments.deleteOne).not.toHaveBeenCalled();
  });

  it('fails closed when the target collection is unavailable', async () => {
    const service = new AdminContentModerationService();
    await expect(service.remove('admin', 'review', id)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it.each(['hide', 'remove'] as const)('rejects unsupported content types before selecting a collection (%s)', async (operation) => {
    const itineraries = { findOneAndUpdate: jest.fn(), updateOne: jest.fn(), deleteOne: jest.fn() };
    const service = new AdminContentModerationService(undefined, undefined, undefined, itineraries as any);
    await expect(service[operation]('admin', 'flight' as any, id)).rejects.toBeInstanceOf(BadRequestException);
    expect(itineraries.findOneAndUpdate).not.toHaveBeenCalled();
    expect(itineraries.updateOne).not.toHaveBeenCalled();
    expect(itineraries.deleteOne).not.toHaveBeenCalled();
  });
});

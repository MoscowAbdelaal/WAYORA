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

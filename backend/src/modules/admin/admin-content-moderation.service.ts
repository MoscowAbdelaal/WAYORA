import { BadRequestException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { BlogComment } from '../blog/schemas/blog-comment.schema';
import { BlogPost } from '../blog/schemas/blog-post.schema';
import { Itinerary } from '../../itineraries/schemas/itinerary.schema';
import { HotelReview } from '../hotels/schemas/hotel-review.schema';
import { AdminAuditLogService } from './admin-audit-log.service';
import { AdminAuditAction, AdminAuditTargetType } from './schemas/admin-audit-log.schema';
import { MODERATABLE_CONTENT_TYPES, type ModeratableContentType } from './dto/moderate-content.dto';

@Injectable()
export class AdminContentModerationService {
  constructor(
    @Optional() @InjectModel(BlogPost.name) private readonly posts?: Model<BlogPost>,
    @Optional() @InjectModel(BlogComment.name) private readonly comments?: Model<BlogComment>,
    @Optional() @InjectModel(HotelReview.name) private readonly reviews?: Model<HotelReview>,
    @Optional() @InjectModel(Itinerary.name) private readonly itineraries?: Model<Itinerary>,
    @Optional() private readonly auditLog?: AdminAuditLogService,
  ) {}

  async hide(actorId: string, type: ModeratableContentType, id: string) {
    const target = this.model(type);
    const objectId = this.validId(id);
    const updated = await target.findOneAndUpdate(
      { _id: objectId, isHidden: { $ne: true } },
      { $set: { isHidden: true, hiddenAt: new Date(), hiddenBy: type === 'itinerary' ? new Types.ObjectId(actorId) : actorId } },
      { returnDocument: 'after' },
    ).exec();
    if (!updated) throw new NotFoundException('Content not found or already hidden');
    await this.recordAudit(actorId, AdminAuditAction.ContentHidden, this.targetType(type), id);
    return { id, type, hidden: true };
  }

  async remove(actorId: string, type: ModeratableContentType, id: string) {
    const target = this.model(type);
    const objectId = this.validId(id);
    const result = type === 'post' || type === 'itinerary'
      ? await target.updateOne({ _id: objectId, ...(type === 'post' ? { deletedAt: null } : {}) }, { $set: type === 'post' ? { deletedAt: new Date() } : { isHidden: true, hiddenAt: new Date(), hiddenBy: new Types.ObjectId(actorId) } }).exec()
      : await target.deleteOne({ _id: objectId }).exec();
    const affected = 'matchedCount' in result ? result.matchedCount : result.deletedCount;
    if (affected === 0) {
      throw new NotFoundException('Content not found');
    }
    await this.recordAudit(actorId, AdminAuditAction.ContentDeleted, this.targetType(type), id);
    return { id, type, deleted: true };
  }

  private model(type: ModeratableContentType): Model<any> {
    if (!(MODERATABLE_CONTENT_TYPES as readonly string[]).includes(type)) {
      throw new BadRequestException('Unsupported content type');
    }
    const model = type === 'post' ? this.posts : type === 'comment' ? this.comments : type === 'review' ? this.reviews : this.itineraries;
    if (!model) throw new ServiceUnavailableException('Content moderation is unavailable because the database is not configured');
    return model;
  }

  private validId(id: string): Types.ObjectId {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Invalid content ID');
    return new Types.ObjectId(id);
  }

  private targetType(type: ModeratableContentType): AdminAuditTargetType {
    return { post: AdminAuditTargetType.BlogPost, comment: AdminAuditTargetType.BlogComment, review: AdminAuditTargetType.HotelReview, itinerary: AdminAuditTargetType.Itinerary }[type];
  }

  private async recordAudit(actorId: string, action: AdminAuditAction, targetType: AdminAuditTargetType, targetId: string) {
    if (!this.auditLog) throw new ServiceUnavailableException('Administrative audit logging is unavailable');
    await this.auditLog.record(actorId, action, targetType, targetId);
  }
}

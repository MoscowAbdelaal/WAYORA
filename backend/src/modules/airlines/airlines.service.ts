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
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { MediaEntityType, UploadedMediaFile } from '../media/media.constants';
import { MediaUploadService } from '../media/media-upload.service';
import { AirlineResponseDto } from './dto/airline-response.dto';
import { CreateAirlineDto } from './dto/create-airline.dto';
import { UpdateAirlineDto } from './dto/update-airline.dto';
import { Airline, AirlineDocument } from './schemas/airline.schema';

@Injectable()
export class AirlinesService {
  constructor(
    private readonly media: MediaUploadService,
    private readonly resourceAccess: ResourceAccessPolicy,
    @Optional() @InjectModel(Airline.name) private readonly airlines?: Model<Airline>,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
  ) {}

  /** Administrator-only (enforced by the controller): creates a profile with its GEN-08 logo. */
  async create(
    actor: AuthenticatedUser,
    input: CreateAirlineDto,
    files: UploadedMediaFile[] | undefined,
  ): Promise<AirlineResponseDto> {
    const airlines = this.requireAirlines();
    if (!files?.length) invalid('files', 'An airline logo image is required');
    await this.assertCodeAvailable(input.code);

    const airlineId = new Types.ObjectId();
    const { images: [logo] } = await this.media.upload(
      MediaEntityType.AirlineLogo,
      airlineId.toString(),
      actor.id,
      files,
    );

    try {
      const airline = await airlines.create({
        _id: airlineId,
        name: input.name,
        code: input.code,
        logo: { assetId: logo.id, url: logo.url },
      });
      return toAirlineResponse(airline);
    } catch (error) {
      await this.media
        .removeForEntity(logo.id, MediaEntityType.AirlineLogo, airlineId.toString())
        .catch(() => undefined);
      if (isDuplicateKeyError(error)) throw codeTaken();
      throw error;
    }
  }

  async findById(airlineId: string): Promise<AirlineResponseDto> {
    const airline = await this.findAirline(airlineId);
    return toAirlineResponse(airline);
  }

  /**
   * Airline-moderator-only (enforced by the controller). Ownership comes from the moderator's
   * persisted `assignedProviderId`, never from the request.
   */
  async update(
    actor: AuthenticatedUser,
    airlineId: string,
    input: UpdateAirlineDto,
    files: UploadedMediaFile[] | undefined,
  ): Promise<AirlineResponseDto> {
    const airlines = this.requireAirlines();
    if (!Types.ObjectId.isValid(airlineId)) throw airlineNotFound();
    this.resourceAccess.assertAirlineModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedAirlineId(actor.id) },
      airlineId,
    );
    const airline = await this.findAirline(airlineId);
    if (input.name === undefined && input.code === undefined && !files?.length) {
      invalid('body', 'Provide at least one of name, code, or a logo image');
    }

    const updates: Partial<Pick<Airline, 'name' | 'code' | 'logo'>> = {};
    if (input.name !== undefined) updates.name = input.name;
    if (input.code !== undefined && input.code !== airline.code) {
      await this.assertCodeAvailable(input.code, airline._id);
      updates.code = input.code;
    }

    if (files?.length) {
      const { images: [logo] } = await this.media.replaceEntityImages(
        MediaEntityType.AirlineLogo,
        airlineId,
        actor.id,
        files,
      );
      updates.logo = { assetId: logo.id, url: logo.url };
    }

    try {
      const updated = await airlines.findByIdAndUpdate(
        airline._id,
        { $set: updates },
        { returnDocument: 'after', runValidators: true },
      );
      if (!updated) throw airlineNotFound();
      return toAirlineResponse(updated);
    } catch (error) {
      // The previous logo is already gone; keep the profile pointing at the stored replacement.
      if (updates.logo) {
        await airlines.updateOne({ _id: airline._id }, { $set: { logo: updates.logo } }).catch(() => undefined);
      }
      if (isDuplicateKeyError(error)) throw codeTaken();
      throw error;
    }
  }

  private async findAirline(airlineId: string): Promise<AirlineDocument> {
    const airlines = this.requireAirlines();
    if (!Types.ObjectId.isValid(airlineId)) throw airlineNotFound();
    const airline = await airlines.findById(airlineId);
    if (!airline) throw airlineNotFound();
    return airline;
  }

  private async assertCodeAvailable(code: string, excludeId?: Types.ObjectId): Promise<void> {
    const existing = await this.requireAirlines().exists({
      code,
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    });
    if (existing) throw codeTaken();
  }

  private async assignedAirlineId(userId: string): Promise<string | undefined> {
    if (!this.users) {
      throw new ServiceUnavailableException(
        'Airline profiles are unavailable because the database is not configured',
      );
    }
    const user = await this.users.findById(userId).select('assignedProviderId');
    return user?.assignedProviderId?.toString() ?? undefined;
  }

  private requireAirlines(): Model<Airline> {
    if (!this.airlines) {
      throw new ServiceUnavailableException(
        'Airline profiles are unavailable because the database is not configured',
      );
    }
    return this.airlines;
  }
}

function toAirlineResponse(airline: AirlineDocument): AirlineResponseDto {
  return {
    id: airline._id.toString(),
    name: airline.name,
    code: airline.code,
    logo: { assetId: airline.logo.assetId, url: airline.logo.url },
  };
}

function invalid(field: string, message: string): never {
  throw new BadRequestException({
    message: [message],
    errors: [{ field, messages: [message] }],
  });
}

function codeTaken(): ConflictException {
  const message = 'An airline with this code already exists';
  return new ConflictException({ message: [message], errors: [{ field: 'code', messages: [message] }] });
}

function airlineNotFound(): NotFoundException {
  return new NotFoundException('Airline not found');
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

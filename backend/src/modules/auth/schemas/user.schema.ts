import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type UserDocument = HydratedDocument<User>;

export enum UserRole {
  RegisteredUser = 'Registered User',
  Administrator = 'Administrator',
  HotelModerator = 'Hotel Moderator',
  AirlineModerator = 'Airline Moderator',
}

export enum AccountStatus {
  Active = 'Active',
  Suspended = 'Suspended',
  Deactivated = 'Deactivated',
}

@Schema({ timestamps: true, versionKey: false })
export class User {
  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ type: String, trim: true })
  phoneNumber?: string;

  @Prop({ type: String, default: 'USD' })
  preferredCurrency!: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email!: string;

  @Prop({ required: true, select: false })
  passwordHash!: string;

  @Prop({ type: String, enum: Object.values(UserRole), default: UserRole.RegisteredUser })
  role!: UserRole;

  @Prop({ type: String, enum: Object.values(AccountStatus), default: AccountStatus.Active })
  status!: AccountStatus;

  @Prop({ default: 0, select: false })
  failedLoginAttempts!: number;

  @Prop({ type: Date, default: null, select: false })
  lockUntil?: Date | null;

  @Prop({ type: Boolean, default: false })
  mustChangePassword!: boolean;

  @Prop({ required: true })
  termsAndPrivacyConsent!: boolean;

  @Prop({ type: Boolean, default: false })
  emailVerified!: boolean;

  @Prop({ type: String, select: false, default: null })
  emailVerificationTokenHash?: string | null;

  @Prop({ type: Date, select: false, default: null })
  emailVerificationExpiresAt?: Date | null;

  @Prop({ type: String, select: false, default: null })
  passwordResetTokenHash?: string | null;

  @Prop({ type: Date, select: false, default: null })
  passwordResetExpiresAt?: Date | null;

  /**
   * The single provider a moderator is assigned to (ACC-13), interpreted by role: an airline for
   * Airline Moderators, a hotel for Hotel Moderators. Set only by administrators; never from requests.
   */
  @Prop({ type: Types.ObjectId, default: null })
  assignedProviderId?: Types.ObjectId | null;
}

export const UserSchema = SchemaFactory.createForClass(User);

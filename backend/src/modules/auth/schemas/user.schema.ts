import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { SUPPORTED_CURRENCIES } from '../../../common/reference/currencies';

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

  @Prop({ type: String, enum: SUPPORTED_CURRENCIES, default: 'USD' })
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
}

export const UserSchema = SchemaFactory.createForClass(User);

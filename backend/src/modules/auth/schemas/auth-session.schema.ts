import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type AuthSessionDocument = HydratedDocument<AuthSession>;

@Schema({ timestamps: true, versionKey: false })
export class AuthSession {
  @Prop({ type: SchemaTypes.ObjectId, required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ required: true, unique: true, select: false })
  refreshTokenHash!: string;

  @Prop({ required: true })
  lastActivityAt!: Date;

  @Prop({ required: true, index: { expires: 0 } })
  expiresAt!: Date;

  @Prop({ type: Date, default: null })
  revokedAt?: Date | null;
}

export const AuthSessionSchema = SchemaFactory.createForClass(AuthSession);

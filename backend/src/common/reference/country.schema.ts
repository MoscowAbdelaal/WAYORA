import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/** Canonical country reference record seeded from the official Countries.csv dataset. */
@Schema({ collection: 'countries', versionKey: false })
export class Country {
  @Prop({ required: true, unique: true, trim: true })
  code!: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ type: String, trim: true, default: null })
  currency?: string | null;
}

export const CountrySchema = SchemaFactory.createForClass(Country);

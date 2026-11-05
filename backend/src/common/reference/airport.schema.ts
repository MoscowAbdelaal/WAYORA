import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/**
 * Canonical airport reference record seeded from the official Airports.csv dataset (FLT-02, GEN-12).
 * `iata_code` is the canonical identifier; `city_id` and `country_code` reference the seeded
 * cities and countries; `time_zone` is stored as the supplied IANA identifier, never as a UTC offset.
 */
@Schema({ collection: 'airports', versionKey: false })
export class Airport {
  @Prop({ required: true, unique: true, trim: true })
  iata_code!: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, trim: true })
  city_id!: string;

  @Prop({ required: true, trim: true })
  country_code!: string;

  @Prop({ required: true, trim: true })
  time_zone!: string;
}

export const AirportSchema = SchemaFactory.createForClass(Airport);

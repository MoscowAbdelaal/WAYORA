import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/** Canonical attraction reference record seeded from the official Attractions.csv dataset. */
@Schema({ collection: 'attractions', versionKey: false })
export class Attraction {
  @Prop({ required: true, unique: true, trim: true })
  attraction_id!: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, trim: true })
  city_id!: string;
}

export const AttractionSchema = SchemaFactory.createForClass(Attraction);

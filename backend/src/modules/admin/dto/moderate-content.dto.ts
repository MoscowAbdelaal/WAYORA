import { IsIn } from 'class-validator';

export const MODERATABLE_CONTENT_TYPES = ['post', 'comment', 'review', 'itinerary'] as const;
export type ModeratableContentType = (typeof MODERATABLE_CONTENT_TYPES)[number];

export class ModerateContentTypeDto {
  @IsIn(MODERATABLE_CONTENT_TYPES)
  type!: ModeratableContentType;
}

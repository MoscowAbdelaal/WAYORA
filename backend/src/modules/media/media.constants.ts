export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGES_PER_ENTITY = 5;
export const MAX_REQUEST_FILES = 5;

export enum MediaEntityType {
  AirlineLogo = 'airline-logo',
  Hotel = 'hotel',
  BlogPost = 'blog-post',
  ItineraryActivity = 'itinerary-activity',
}

export const MEDIA_ENTITY_LIMITS: Record<MediaEntityType, number> = {
  [MediaEntityType.AirlineLogo]: 1,
  [MediaEntityType.Hotel]: MAX_IMAGES_PER_ENTITY,
  [MediaEntityType.BlogPost]: MAX_IMAGES_PER_ENTITY,
  [MediaEntityType.ItineraryActivity]: MAX_IMAGES_PER_ENTITY,
};

export interface UploadedMediaFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

export interface ValidatedMediaFile extends UploadedMediaFile {
  mimeType: 'image/jpeg' | 'image/png';
  extension: 'jpg' | 'png';
}

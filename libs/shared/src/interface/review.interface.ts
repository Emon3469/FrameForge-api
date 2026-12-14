import type { ReviewImage } from '@FrameForge-api/models';

export interface ReviewSummary {
  id?: string;
  productId?: string;
  userId?: string;
  rating: number;
  comment?: string;
  images?: ReviewImage[];
}

import type { OrderDocument } from '@FrameForge-api/models';

export interface PaginatedOrdersResponse {
  orders: OrderDocument[];
  pagination: {
    currentPage: number;
    totalPages: number;
    totalOrders: number;
    limit: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
}

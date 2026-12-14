export interface FileStructure {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface ProductFilter {
  isAvailable?: boolean;
  category?: string;
  tags?: string | string[];
  title?: string;
  dimensions?: string;
  material?: string;
  minPrice?: number;
  maxPrice?: number;
  minStock?: number;
  maxStock?: number;
  search?: string;
  sortBy?: 'price' | 'stock' | 'createdAt' | 'title';
  sortOrder?: 'asc' | 'desc';
}

export interface FilterResponse {
  categories: { category: string; count: number }[];
  materials: string[];
  dimensions: string[];
}

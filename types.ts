
export enum PropertyType {
  RESIDENTIAL = 'Residential',
  COMMERCIAL = 'Commercial',
  FARMHOUSE = 'Farmhouses / Villas',
  ROI = 'ROI Properties'
}

export enum PropertyStatus {
  FOR_SALE = 'For Sale',
  FOR_RENT = 'For Rent',
  LEASE = 'Lease'
}

export interface Property {
  id: string;
  title: string;
  price: string;
  location: string;
  country: string;
  city: string;
  type: PropertyType;
  status: PropertyStatus;
  bedrooms?: number;
  bathrooms?: number;
  area: string;
  areaSqFt: number; // For filtering
  description: string;
  images: string[];
  floorPlans?: string[];
  features: string[];
  amenities: string[];
  agentId: string;
  buildYear: number;
  isFeatured: boolean;
  furnishingStatus?: 'Furnished' | 'Semi-Furnished' | 'Unfurnished';
  reraApproved?: boolean;
  hasPhotos?: boolean;
  hasVideos?: boolean;
  verified?: boolean;
}

export interface Agent {
  id: string;
  name: string;
  image: string;
  phone: string;
  whatsapp: string;
  role: string;
}

export interface AppState {
  searchFilters: {
    location: string;
    status: string;
    type: string;
    priceRange: [number, number];
  };
  compareList: string[];
  favorites: string[];
}

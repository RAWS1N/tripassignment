export const TASK_QUEUE = 'hotel-offers';

export const TEMPORAL_ADDRESS = process.env.TEMPORAL_ADDRESS || 'localhost:7233';

export type Supplier = 'supplierA' | 'supplierB';

export type Hotel = { hotelId: string; name: string; price: number; city: string; commissionPct: number };

export type HotelOffer = { name: string; price: number; supplier: string; commissionPct: number };

// Shared constants and types. workflows.ts may only import *types* from here,
// because process.env isn't available inside the workflow sandbox.

export const TASK_QUEUE = 'hotel-offers';

export const TEMPORAL_ADDRESS = process.env.TEMPORAL_ADDRESS || 'localhost:7233';

export type Supplier = 'supplierA' | 'supplierB';

// Shape returned by the supplier APIs
export type Hotel = { hotelId: string; name: string; price: number; city: string; commissionPct: number };

// Shape returned by GET /api/hotels
export type HotelOffer = { name: string; price: number; supplier: string; commissionPct: number };

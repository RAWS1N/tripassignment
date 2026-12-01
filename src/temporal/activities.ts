// Activities: the steps that talk to the outside world (HTTP, Redis).
// Temporal retries them on failure according to the workflow's retry policy.
import { log } from '@temporalio/activity';
import { redis } from '../redis.ts';
import type { Hotel, HotelOffer, Supplier } from './shared.ts';

const BASE_URL = process.env.SUPPLIER_BASE_URL || 'http://localhost:5000/api';

const MIN_TTL_SECONDS = 240;
const MAX_TTL_SECONDS = 360;
const randomTtl = () =>
    MIN_TTL_SECONDS + Math.floor(Math.random() * (MAX_TTL_SECONDS - MIN_TTL_SECONDS + 1));

export async function fetchSupplierHotels(supplier: Supplier, city: string): Promise<Hotel[]> {
    log.info('Fetching supplier hotels', { supplier, city });

    const res = await fetch(`${BASE_URL}/${supplier}/hotels`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) {
        throw new Error(`${supplier} responded with ${res.status}`);
    }
    const body = await res.json();
    const hotels = (body.data as Hotel[]).filter(h => !city || h.city === city);

    log.info('Fetched supplier hotels', { supplier, city, count: hotels.length });
    return hotels;
}

// Save the deduplicated list in a Redis sorted set: score = price, member = hotel JSON
export async function saveHotelsToRedis(city: string, hotels: HotelOffer[]): Promise<void> {
    const key = `hotels:${city || 'all'}`;
    const ttl = randomTtl();

    const tx = redis.multi().del(key);
    if (hotels.length > 0) {
        tx.zAdd(key, hotels.map(h => ({ score: h.price, value: JSON.stringify(h) })))
          .expire(key, ttl);
    }
    await tx.exec();

    log.info('Saved hotels to Redis', { key, count: hotels.length, ttl });
}

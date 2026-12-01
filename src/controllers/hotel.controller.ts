// hotel.controller.ts
import type { Request, Response } from "express";
import { redis } from "../redis.ts";

const BASE_URL = 'http://localhost:5000/api';

const MIN_TTL_SECONDS = 240;
const MAX_TTL_SECONDS = 360;
const randomTtl = () =>
    MIN_TTL_SECONDS + Math.floor(Math.random() * (MAX_TTL_SECONDS - MIN_TTL_SECONDS + 1));

type Hotel = { hotelId: string; name: string; price: number; city: string; commissionPct: number };

function dedupeCheapest(hotelsA: Hotel[], hotelsB: Hotel[]) {
    const all = [
        ...hotelsA.map(h => ({ ...h, supplier: 'Supplier A' })),
        ...hotelsB.map(h => ({ ...h, supplier: 'Supplier B' })),
    ];

    const best = new Map<string, typeof all[number]>();

    for (const hotel of all) {
        const key = hotel.name.toLowerCase();
        const existing = best.get(key);
        if (!existing || hotel.price < existing.price) {
            best.set(key, hotel);                    
        }
    }

    return [...best.values()].map(h => ({
        name: h.name,
        price: h.price,
        supplier: h.supplier,
        commissionPct: h.commissionPct,
    }));
}

export const getHotels = async (req: Request, res: Response) => {
    const city = typeof req.query.city === 'string' ? req.query.city.trim().toLowerCase() : '';
    const minPrice = req.query.minPrice === undefined ? 0 : Number(req.query.minPrice);
    const maxPrice = req.query.maxPrice === undefined ? Infinity : Number(req.query.maxPrice);
    if (Number.isNaN(minPrice) || Number.isNaN(maxPrice) || minPrice < 0 || maxPrice < 0) {
        return res.status(400).json({ error: "'minPrice' and 'maxPrice' must be non-negative numbers" });
    }
    if (minPrice > maxPrice) {
        return res.status(400).json({ error: "'minPrice' cannot be greater than 'maxPrice'" });
    }

    const [aRes, bRes] = await Promise.all([
        fetch(`${BASE_URL}/supplierA/hotels`),
        fetch(`${BASE_URL}/supplierB/hotels`),
    ]);

    const a = await aRes.json();
    const b = await bRes.json();

    const byCity = (h: Hotel) => !city || h.city === city;
    const deduped = dedupeCheapest(a.data.filter(byCity), b.data.filter(byCity));

    const key = `hotels:${city || 'all'}`;
    const tx = redis.multi().del(key);
    if (deduped.length > 0) {
        tx.zAdd(key, deduped.map(h => ({ score: h.price, value: JSON.stringify(h) })))
          .expire(key, randomTtl());
    }
    await tx.exec();

    const members = await redis.zRange(
        key,
        minPrice,
        maxPrice === Infinity ? '+inf' : maxPrice,
        { BY: 'SCORE' },
    );
    const hotels = members.map(m => JSON.parse(m));

    return res.status(200).json(hotels);
}

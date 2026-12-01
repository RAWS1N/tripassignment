// hotel.controller.ts
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { WorkflowFailedError } from "@temporalio/client";
import { redis } from "../redis.ts";
import { getTemporalClient } from "../temporal/client.ts";
import { TASK_QUEUE } from "../temporal/shared.ts";
import { hotelOffersWorkflow } from "../temporal/workflows.ts";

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

    // Temporal workflow: fetch both suppliers in parallel, dedupe, save to Redis
    try {
        const client = await getTemporalClient();
        await client.workflow.execute(hotelOffersWorkflow, {
            taskQueue: TASK_QUEUE,
            workflowId: `hotels-${city || 'all'}-${randomUUID()}`,
            args: [city],
        });
    } catch (err) {
        if (err instanceof WorkflowFailedError) {
            console.error('[hotels] workflow failed:', err.cause?.message);
            return res.status(502).json({ error: err.cause?.message ?? 'Hotel workflow failed' });
        }
        console.error('[hotels] could not run workflow:', err);
        return res.status(503).json({ error: 'Hotel service unavailable' });
    }

    // Price filtering inside Redis: ZRANGE key min max BYSCORE (inclusive, sorted by price)
    const members = await redis.zRange(
        `hotels:${city || 'all'}`,
        minPrice,
        maxPrice === Infinity ? '+inf' : maxPrice,
        { BY: 'SCORE' },
    );
    const hotels = members.map(m => JSON.parse(m));

    return res.status(200).json(hotels);
}

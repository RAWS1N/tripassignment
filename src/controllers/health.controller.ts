import type { Request, Response } from "express";
import { redis } from "../redis.ts";
import { getTemporalClient } from "../temporal/client.ts";
import { TASK_QUEUE } from "../temporal/shared.ts";

const SUPPLIER_BASE_URL = process.env.SUPPLIER_BASE_URL || 'http://localhost:5000/api';
const CHECK_TIMEOUT_MS = 3000;

// A worker long-polls Temporal, and its "last seen" time is only refreshed every ~70 s
// while idle. Temporal also keeps listing a stopped worker for a while, so a worker
// counts as alive only if it was seen within this window.
const WORKER_SEEN_WITHIN_SECONDS = 90;
const TASK_QUEUE_TYPES = { workflow: 1, activity: 2 } as const;   // TASK_QUEUE_TYPE_WORKFLOW / _ACTIVITY

type Check = { status: 'up' | 'down'; responseTimeMs: number; error?: string };

// Runs one check with a timeout and measures how long it took
async function runCheck(fn: () => Promise<unknown>): Promise<Check> {
    const start = Date.now();
    try {
        await Promise.race([
            fn(),
            new Promise((_, reject) => setTimeout(() => reject(new Error(`timed out after ${CHECK_TIMEOUT_MS} ms`)), CHECK_TIMEOUT_MS)),
        ]);
        return { status: 'up', responseTimeMs: Date.now() - start };
    } catch (err) {
        return { status: 'down', responseTimeMs: Date.now() - start, error: err instanceof Error ? err.message : String(err) };
    }
}

async function checkSupplier(path: string) {
    const res = await fetch(`${SUPPLIER_BASE_URL}${path}`, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`responded with ${res.status}`);
}

// Is at least one worker polling both the workflow and activity side of the task queue?
async function checkWorker() {
    const client = await getTemporalClient();
    const nowSeconds = Date.now() / 1000;

    for (const [kind, taskQueueType] of Object.entries(TASK_QUEUE_TYPES)) {
        const { pollers } = await client.workflowService.describeTaskQueue({
            namespace: client.options.namespace,
            taskQueue: { name: TASK_QUEUE },
            taskQueueType,
        });
        const alive = pollers.filter(p =>
            nowSeconds - Number(p.lastAccessTime?.seconds ?? 0) <= WORKER_SEEN_WITHIN_SECONDS);
        if (alive.length === 0) {
            throw new Error(`no worker polling the ${kind} task queue "${TASK_QUEUE}"`);
        }
    }
}

// GET /health
export const getHealth = async (_req: Request, res: Response) => {
    const [supplierA, supplierB, redisCheck, temporal, worker] = await Promise.all([
        runCheck(() => checkSupplier('/supplierA/hotels')),
        runCheck(() => checkSupplier('/supplierB/hotels')),
        runCheck(() => redis.ping()),
        runCheck(async () => (await getTemporalClient()).workflowService.getSystemInfo({})),
        runCheck(checkWorker),
    ]);

    const suppliersUp = [supplierA, supplierB].filter(c => c.status === 'up').length;
    const depsUp = [redisCheck, temporal, worker].every(c => c.status === 'up');

    // ok: everything up; degraded: one supplier down (hotels still served); down: can't serve hotels
    const status = !depsUp || suppliersUp === 0 ? 'down' : suppliersUp === 1 ? 'degraded' : 'ok';

    res.status(status === 'down' ? 503 : 200).json({
        status,
        suppliers: { supplierA, supplierB },
        dependencies: { redis: redisCheck, temporal, worker },
        timestamp: new Date().toISOString(),
    });
}

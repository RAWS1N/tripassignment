// Worker process: runs the workflow and activities. Start it alongside the API server.
import '../env.ts';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NativeConnection, Worker } from '@temporalio/worker';
import { redis } from '../redis.ts';
import * as activities from './activities.ts';
import { TASK_QUEUE, TEMPORAL_ADDRESS } from './shared.ts';

// workflows.ts when running from src/, workflows.js when running from dist/
const ext = extname(fileURLToPath(import.meta.url));
const workflowsPath = fileURLToPath(new URL(`./workflows${ext}`, import.meta.url));

await redis.connect();
const connection = await NativeConnection.connect({ address: TEMPORAL_ADDRESS });

const worker = await Worker.create({
    connection,
    taskQueue: TASK_QUEUE,
    workflowsPath,
    activities,
});

console.log(`worker listening on task queue "${TASK_QUEUE}" (${TEMPORAL_ADDRESS})`);
await worker.run();

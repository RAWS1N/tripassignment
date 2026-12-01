// Temporal client used by the API to start workflows (connects once, on first use)
import { Client, Connection } from '@temporalio/client';
import { TEMPORAL_ADDRESS } from './shared.ts';

let client: Client | undefined;

export async function getTemporalClient(): Promise<Client> {
    if (!client) {
        const connection = await Connection.connect({ address: TEMPORAL_ADDRESS });
        client = new Client({ connection });
    }
    return client;
}

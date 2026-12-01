import { Client, Connection } from '@temporalio/client';
import { TEMPORAL_ADDRESS } from './shared.ts';

let clientPromise: Promise<Client> | undefined;

export function getTemporalClient(): Promise<Client> {
    if (!clientPromise) {
        clientPromise = Connection.connect({ address: TEMPORAL_ADDRESS, connectTimeout: 5000 })
            .then(connection => new Client({ connection }))
            .catch(err => {
                clientPromise = undefined;
                throw err;
            });
    }
    return clientPromise;
}

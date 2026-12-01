// Workflow: orchestrates the comparison. Must be deterministic, so no network/Redis here;
// everything with side effects goes through activities.
import { ApplicationFailure, log, proxyActivities } from '@temporalio/workflow';
import type * as activities from './activities.ts';
import type { Hotel, HotelOffer } from './shared.ts';

const { fetchSupplierHotels, saveHotelsToRedis } = proxyActivities<typeof activities>({
    startToCloseTimeout: '5 seconds',
    retry: {
        initialInterval: '500 milliseconds',
        maximumAttempts: 3,
    },
});

function dedupeCheapest(hotelsA: Hotel[], hotelsB: Hotel[]): HotelOffer[] {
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

export async function hotelOffersWorkflow(city: string): Promise<HotelOffer[]> {
    const [a, b] = await Promise.allSettled([
        fetchSupplierHotels('supplierA', city),
        fetchSupplierHotels('supplierB', city),
    ]);

    if (a.status === 'rejected') log.warn('Supplier A unavailable', { city, error: String(a.reason) });
    if (b.status === 'rejected') log.warn('Supplier B unavailable', { city, error: String(b.reason) });

    if (a.status === 'rejected' && b.status === 'rejected') {
        throw ApplicationFailure.nonRetryable('All suppliers are unavailable', 'AllSuppliersDown');
    }

    const deduped = dedupeCheapest(
        a.status === 'fulfilled' ? a.value : [],
        b.status === 'fulfilled' ? b.value : [],
    );

    await saveHotelsToRedis(city, deduped);

    log.info('Hotel offers ready', { city, count: deduped.length });
    return deduped;
}

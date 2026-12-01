import type { Request, Response } from "express";
import { supplierAHotels, supplierBHotels } from "../suppliers/data.ts";

// Simulation switch: when a supplier is marked down, its endpoint responds with 503.
// Kept in memory, so it resets when the server restarts.
const supplierDown: Record<string, boolean> = { supplierA: false, supplierB: false };

export const getSupplierAHotels = (req: Request, res: Response) => {
    if (supplierDown.supplierA) {
        return res.status(503).json({ error: 'Supplier A is down (simulated)' });
    }
    res.json({data:supplierAHotels});
}


export const getSupplierBHotels = (req:Request,res : Response) => {
    if (supplierDown.supplierB) {
        return res.status(503).json({ error: 'Supplier B is down (simulated)' });
    }
    res.status(200).json({data : supplierBHotels})
}

// POST /api/:supplier/down  and  POST /api/:supplier/up
export const setSupplierStatus = (down: boolean) => (req: Request, res: Response) => {
    const supplier = req.params.supplier as string;
    if (!(supplier in supplierDown)) {
        return res.status(404).json({ error: `Unknown supplier '${supplier}'` });
    }
    supplierDown[supplier] = down;
    console.log(`[suppliers] ${supplier} is now ${down ? 'DOWN' : 'UP'} (simulated)`);
    res.status(200).json(getStatus());
}

// GET /api/suppliers/status
export const getSupplierStatus = (_req: Request, res: Response) => {
    res.status(200).json(getStatus());
}

const getStatus = () =>
    Object.fromEntries(Object.entries(supplierDown).map(([name, down]) => [name, down ? 'down' : 'up']));

import type { Request, Response } from "express";
import { supplierAHotels, supplierBHotels } from "../suppliers/data.ts";

export const getSupplierAHotels = (req: Request, res: Response) => {
    res.json({data:supplierAHotels});  
}


export const getSupplierBHotels = (req:Request,res : Response) => {
    res.status(200).json({data : supplierBHotels})
}
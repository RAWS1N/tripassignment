import { Router } from "express";
import { getSupplierAHotels, getSupplierBHotels, getSupplierStatus, setSupplierStatus } from "../controllers/suppliers.controller.ts";
const router = Router()

router.get('/supplierA/hotels',getSupplierAHotels)
router.get('/supplierB/hotels',getSupplierBHotels)

// Simulate a supplier being down / back up (for testing)
router.get('/suppliers/status', getSupplierStatus)
router.post('/:supplier/down', setSupplierStatus(true))
router.post('/:supplier/up', setSupplierStatus(false))


export default router

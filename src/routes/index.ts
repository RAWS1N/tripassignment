import { Router } from "express";
import supplierRoute from "./suppliers.route.ts";
import hotelRoute from "./hotels.route.ts";

const router = Router()

router.use('/', supplierRoute)
router.use('/', hotelRoute)

export default router

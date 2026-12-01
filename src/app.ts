import express from 'express';
import apiRoutes from './routes/index.ts'
import { getHealth } from './controllers/health.controller.ts';

export const app = express();

app.get('/health', getHealth)
app.use('/api', apiRoutes)

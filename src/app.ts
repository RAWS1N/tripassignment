import express from 'express';
import apiRoutes from './routes/index.ts'

export const app = express();

app.use('/api', apiRoutes)

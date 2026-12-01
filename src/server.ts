import './env.ts'
import { app } from './app.ts'
import { redis } from './redis.ts'

await redis.connect()
console.log('connected to redis')

const PORT = Number(process.env.API_PORT) || 5000

app.listen(PORT, () => {
    console.log(`server is listening on port:${PORT}`)
})

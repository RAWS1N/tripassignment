import { app } from './app.ts'
import { redis } from './redis.ts'

await redis.connect()
console.log('connected to redis')

app.listen(5000, () => {
    console.log('server is listening on port:5000')
})

# Hotel Offer Orchestrator

Aggregates hotel offers from two mock suppliers, keeps the cheapest offer per hotel, and lets you filter the result by price.

- **Node.js 24 + TypeScript + Express:** REST API and the mock supplier APIs
- **Temporal:** orchestrates the supplier calls, the dedupe step and the save to Redis
- **Redis:** stores each city's deduplicated list in a sorted set; price filtering runs in Redis
- **Docker / Docker Compose:** runs the full stack

## How it works

```
GET /api/hotels?city=delhi&minPrice=3000&maxPrice=6000
        │
        ▼
  Express API ── starts ──▶ Temporal workflow: hotelOffersWorkflow(city)
                                 │
                                 ├─ activity: fetchSupplierHotels(supplierA) ┐ in parallel
                                 ├─ activity: fetchSupplierHotels(supplierB) ┘
                                 ├─ dedupe by name, keep the cheaper offer
                                 └─ activity: saveHotelsToRedis(city, hotels)
        │
        ▼
  Redis: ZRANGE hotels:<city> <minPrice> <maxPrice> BYSCORE  ──▶ JSON response
```

- **Dedupe:** hotels are matched by name (case-insensitive). When a name appears in both supplier lists, the cheaper offer is kept. When it appears in only one, that offer is kept.
- **Redis:** each city's list is stored in a sorted set `hotels:<city>` (`hotels:all` when no city is given), with the price as the score and the hotel JSON as the member. The key expires after a random time between 4 and 6 minutes, so keys don't all expire together. Price filtering uses `ZRANGE … BYSCORE`, which includes both ends of the range, and results come back sorted by price.
- **Resilience:**
  - Each supplier call has a 3 s HTTP timeout, a 5 s activity timeout and up to 3 attempts.
  - If one supplier fails, the workflow logs a warning and returns the other supplier's hotels.
  - If both fail, the API returns `502`.
  - If Temporal can't be reached, the API returns `503`.

## Prerequisites

**With Docker (recommended):**
- Docker Engine with the Compose plugin (`docker compose version`)
- Free local ports: `5000` (API), `6379` (Redis), `7233` and `8233` (Temporal)

**Without Docker (local development):**
- Node.js **24** or later. The dev scripts run TypeScript directly with Node's built-in type stripping.
- Redis running on `localhost:6379`
- [Temporal CLI](https://docs.temporal.io/cli), for the local dev server

## Run with Docker Compose

```bash
docker compose up --build
```

This starts four containers:

| Service    | What it runs                                    | URL                          |
|------------|-------------------------------------------------|------------------------------|
| `api`      | Express API + mock suppliers                    | http://localhost:5000        |
| `worker`   | Temporal worker (workflow + activities)         | none                         |
| `redis`    | Redis 7                                         | `localhost:6379` (`REDIS_PORT`) |
| `temporal` | Temporal dev server + Web UI                    | http://localhost:8233        |

Try it:

```bash
curl "http://localhost:5000/api/hotels?city=delhi"
```

Stop with `docker compose down`.

The Temporal dev server keeps its data in memory, so workflow history is lost when the container restarts.

## Run locally without Docker

```bash
npm install

# terminal 1: Temporal dev server (UI at http://localhost:8233)
temporal server start-dev

# terminal 2: Temporal worker
npm run worker

# terminal 3: API on http://localhost:5000
npm run dev
```

Redis must be running on `localhost:6379`. `npm run worker` and `npm run dev` restart automatically when files change.

Production build without Docker:

```bash
npm run build          # compiles to dist/
npm run start:worker   # node dist/temporal/worker.js
npm start              # node dist/server.js
```

## API

### `GET /health`

Reports the health of both suppliers and of what the API depends on: Redis, the Temporal server, and a Temporal worker polling the `hotel-offers` task queue. Each check has a 3 s timeout.

```json
{
  "status": "degraded",
  "suppliers": {
    "supplierA": { "status": "up", "responseTimeMs": 22 },
    "supplierB": { "status": "down", "responseTimeMs": 22, "error": "responded with 503" }
  },
  "dependencies": {
    "redis": { "status": "up", "responseTimeMs": 13 },
    "temporal": { "status": "up", "responseTimeMs": 15 },
    "worker": { "status": "up", "responseTimeMs": 18 }
  },
  "timestamp": "2026-12-01T09:35:14.468Z"
}
```

| `status`   | HTTP  | Meaning |
|------------|-------|---------|
| `ok`       | `200` | Both suppliers, Redis and Temporal are up |
| `degraded` | `200` | One supplier is down; hotels are still served from the other |
| `down`     | `503` | Both suppliers are down, Redis or Temporal is unreachable, or no worker is running |

A worker counts as running if Temporal saw it poll within the last 90 seconds. An idle worker only polls about every 70 seconds, so a stopped worker can take up to about 90 seconds to show as `down`.

All other routes are under `/api`.

### `GET /api/hotels`

| Query param | Required | Description                                       |
|-------------|----------|---------------------------------------------------|
| `city`      | no       | e.g. `delhi`. When omitted, hotels from all cities are returned |
| `minPrice`  | no       | Non-negative number, inclusive                    |
| `maxPrice`  | no       | Non-negative number, inclusive                    |

```bash
curl "http://localhost:5000/api/hotels?city=delhi&minPrice=3000&maxPrice=6000"
```

```json
[
  { "name": "Ginger",     "price": 3200, "supplier": "Supplier B", "commissionPct": 8 },
  { "name": "Lemon Tree", "price": 4500, "supplier": "Supplier A", "commissionPct": 9 },
  { "name": "Holtin",     "price": 5340, "supplier": "Supplier B", "commissionPct": 20 },
  { "name": "Radison",    "price": 5900, "supplier": "Supplier A", "commissionPct": 13 }
]
```

| Status | When |
|--------|------|
| `200`  | Success. A city with no hotels returns `[]` |
| `400`  | `minPrice`/`maxPrice` is not a non-negative number, or `minPrice > maxPrice` |
| `502`  | All suppliers are unavailable |
| `503`  | Temporal can't be reached |

### Mock suppliers

| Endpoint                    | Description                          |
|-----------------------------|--------------------------------------|
| `GET /api/supplierA/hotels` | Supplier A's static hotel list       |
| `GET /api/supplierB/hotels` | Supplier B's static hotel list       |

The data is in [`src/suppliers/data.ts`](src/suppliers/data.ts). The two suppliers share some hotel names (Holtin, Radison, Oberoi, Taj Palace), so the cheaper-offer comparison has real overlaps to work with.

### Simulating a supplier outage

| Endpoint                       | Description                                     |
|--------------------------------|-------------------------------------------------|
| `POST /api/supplierA/down`     | Supplier A's endpoint starts returning `503`    |
| `POST /api/supplierA/up`       | Supplier A works again                          |
| `POST /api/supplierB/down`     | Same for Supplier B                             |
| `POST /api/supplierB/up`       |                                                 |
| `GET /api/suppliers/status`    | `{ "supplierA": "up", "supplierB": "down" }`    |

```bash
curl -X POST http://localhost:5000/api/supplierB/down
curl "http://localhost:5000/api/hotels?city=delhi"     # only Supplier A's hotels, after ~2 s of retries
curl -X POST http://localhost:5000/api/supplierB/up
```

The switch is kept in memory and resets when the API restarts.

## Postman collection

Import [`hotel-orchestrator.postman_collection.json`](hotel-orchestrator.postman_collection.json) into Postman. The collection variable `baseUrl` defaults to `http://localhost:5000`; change it if the API runs elsewhere.

| Folder | What it covers |
|--------|----------------|
| Hotels | City with overlaps (`delhi`), price range, city with no results (`paris`), all cities, invalid input |
| Supplier down simulation | Take Supplier B down, fetch hotels, check `/health`, bring B back up. Run in order |
| Health | `/health` with everything up |
| Mock suppliers | Raw supplier endpoints and the down/up status |

Every request has test scripts, so the whole collection can be run with Postman's Collection Runner or from the command line:

```bash
npx newman run hotel-orchestrator.postman_collection.json --env-var baseUrl=http://localhost:5000
```

## Configuration

| Variable            | Default                      | Used by        | Description                          |
|---------------------|------------------------------|----------------|--------------------------------------|
| `REDIS_URL`         | `redis://localhost:6379`     | API, worker    | Redis connection URL                 |
| `TEMPORAL_ADDRESS`  | `localhost:7233`             | API, worker    | Temporal server address              |
| `SUPPLIER_BASE_URL` | `http://localhost:5000/api`  | worker         | Base URL of the supplier APIs        |
| `API_PORT`          | `5000`                       | API, Docker Compose | Port the API listens on when run locally, and the host port Compose publishes it on |
| `REDIS_PORT`        | `6379`                       | Docker Compose | Port Redis is published on, on the host (`127.0.0.1` only). Change it if a local Redis already uses `6379`; containers are unaffected |

The API and worker load a `.env` file from the working directory at startup (`src/env.ts`, using Node's `process.loadEnvFile`). Variables already set in the environment win over `.env`, so Docker Compose's values apply in the containers. `.env` is excluded from the image, and inside the container the API always listens on port `5000`.

## Deployment

The easiest way to deploy is a Linux VM (2 GB RAM or more) with Docker and the Compose plugin:

```bash
git clone <repo-url> hotel-orchestrator && cd hotel-orchestrator
docker compose up -d --build
docker compose ps
```

On a small server (around 1 GB of RAM), build the image on your own machine and copy it to the server instead:

```bash
# on your machine
docker compose build
docker save hotel-orchestrator:latest | gzip | ssh user@<server-ip> 'gunzip | docker load'

# on the server (inside the cloned repo)
docker compose up -d --no-build
```

If your machine and the server have different CPU architectures, for example an x86 laptop and an ARM server, build for the server's platform: `docker buildx build --platform linux/arm64 -t hotel-orchestrator:latest --load .`

- Only the API (port `5000`) is exposed publicly. Redis and Temporal are bound to `127.0.0.1` on the host.
- To open the Temporal UI on a remote server, use an SSH tunnel: `ssh -L 8233:localhost:8233 user@<server-ip>`, then browse to http://localhost:8233.
- To deploy an update: `git pull && docker compose up -d --build`.

The Docker image is built on `node:24-bookworm-slim`, not Alpine. Temporal's native worker library only ships glibc builds for Linux.

The image runs the API by default (`node dist/server.js`). The `worker` service runs the same image with `node dist/temporal/worker.js`.

## Project structure

```
src/
├── server.ts                  # connects Redis, starts the API on :5000
├── app.ts                     # Express app; mounts all routes under /api
├── redis.ts                   # Redis client
├── routes/
│   ├── index.ts               # combines all routers
│   ├── hotels.route.ts        # GET /hotels
│   └── suppliers.route.ts     # mock suppliers + down/up switch
├── controllers/
│   ├── hotel.controller.ts    # validates query, runs workflow, filters in Redis
│   └── suppliers.controller.ts
├── suppliers/
│   └── data.ts                # static supplier data
└── temporal/
    ├── workflows.ts           # hotelOffersWorkflow: parallel fetch + dedupe
    ├── activities.ts          # supplier HTTP calls, save to Redis
    ├── worker.ts              # worker process
    ├── client.ts              # Temporal client used by the API
    └── shared.ts              # task queue, types
```

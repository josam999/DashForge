# DashForge backup store

The same three endpoints as the Worker in `../worker/worker.mjs`, so the app can fall back to it when the main service is down:

```
POST /api/publish?enc=gzip|raw   -> {id,key,url}
GET  /api/d/<id>                 -> {enc,payload,meta}
DELETE /api/d/<id>  (x-edit-key) -> {deleted}
```

- Keeps dashboards in Postgres when `DATABASE_URL` is set, otherwise in `data/dashboards.json`.
- Same caps as the Worker: 8 MB per dashboard, 400 dashboards.
- Its own storage only; nothing shared with the main service.
- The site reads this host only after the main service fails, and the interface says which one answered.

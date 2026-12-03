# Todo API

## Run

```sh
pnpm install
TODO_API_TOKEN=s3cret pnpm dev
```

Serves on http://localhost:3000. `GET /` returns `Hello Hono!`.

## REST API

All `/api/*` routes need `Authorization: Bearer $TODO_API_TOKEN`.

- `GET /api/todos` – list todos
- `POST /api/todos` – `{ "title": string, "dueDate"?: "YYYY-MM-DD" }`, returns 201
- `PATCH /api/todos/:id` – `{ "title"?, "done"?, "dueDate"?: string | null }` (null clears)
- `DELETE /api/todos/:id` – returns 204

```sh
curl -X POST localhost:3000/api/todos \
  -H 'Authorization: Bearer s3cret' -H 'Content-Type: application/json' \
  -d '{"title":"buy milk","dueDate":"2026-12-31"}'
curl -H 'Authorization: Bearer s3cret' localhost:3000/api/todos
```

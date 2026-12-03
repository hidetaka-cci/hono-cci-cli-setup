# Todo API

## Run

```sh
pnpm install
TODO_API_TOKEN=s3cret AUTH0_DOMAIN=acme.auth0.com AUTH0_AUDIENCE=https://todo.example.com/mcp \
  PUBLIC_BASE_URL=http://localhost:3000 pnpm dev
```

Serves on http://localhost:3000.

### Environment variables

All four are required; the server exits at startup if one is unset or empty.

- `TODO_API_TOKEN` – static bearer token for `/api/*`.
- `AUTH0_DOMAIN` – Auth0 tenant domain (e.g. `acme.auth0.com`); `/mcp` JWTs are verified against `https://<domain>/.well-known/jwks.json` with issuer `https://<domain>/`.
- `AUTH0_AUDIENCE` – the audience `/mcp` access tokens must carry (e.g. `https://todo.example.com/mcp`).
- `PUBLIC_BASE_URL` – public origin of this server, with no trailing slash (e.g. `https://todo.example.com`). Used verbatim in `GET /.well-known/oauth-protected-resource` and in the `WWW-Authenticate` header of `/mcp` 401 responses.

## Web UI

No token needed. Server-rendered Ionic page:

- `GET /` lists the todos and the add form.
- `POST /todos` (form: `title`, optional `dueDate` `YYYY-MM-DD`) adds a todo, then redirects (303) to `/`; 400 on invalid input.
- `POST /todos/:id/toggle` flips `done`, then redirects; 404 if missing.
- `POST /todos/:id/delete` removes the todo, then redirects; 404 if missing.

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

## MCP

`/mcp` is a stateless MCP server (Streamable HTTP). It needs an Auth0 access token (`Authorization: Bearer <JWT>`, RS256, issuer `https://<domain>/`, audience the configured audience); `TODO_API_TOKEN` is not accepted there.

Tools:

- `list_todos` – list todos
- `add_todo` – `{ title, dueDate? }`
- `update_todo` – `{ id, title?, done?, dueDate? }` (`dueDate: null` clears)
- `delete_todo` – `{ id }`

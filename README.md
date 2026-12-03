```
pnpm install
pnpm dev
```

`pnpm dev` runs `wrangler dev`; the listening port is shown in wrangler's output.

```
pnpm deploy
```

## Webhook の設定

2つの route があります。

- `POST /webhooks/circleci`: CircleCI の workflow 完了を受け取り、ブランチ名またはコミットの件名にある課題キー（例: `PROJ-123`）の Backlog 課題にコメントします。
- `POST /webhooks/backlog`: Backlog の課題更新・コメント追加を受け取り、CircleCI のパイプラインを起動します（パイプライン parameter `backlog_issue_key` に課題キーを渡します）。ブランチは指定せず、プロジェクトのデフォルトブランチが使われます。

### 環境変数

すべて必須です。本番では `wrangler secret put <NAME>`、ローカルでは `.dev.vars` に設定します。

| 名前 | 用途 |
| --- | --- |
| `CIRCLECI_WEBHOOK_SECRET` | CircleCI の outbound webhook に設定した署名シークレット（署名の検証に使用） |
| `BACKLOG_SPACE` | Backlog のスペースのホスト名（例: `example.backlog.com`） |
| `BACKLOG_API_KEY` | Backlog API のキー（コメント投稿に使用） |
| `BACKLOG_WEBHOOK_SECRET` | Backlog の webhook URL に含めるシークレット |
| `CIRCLECI_API_TOKEN` | CircleCI API のトークン（パイプライン起動に使用） |
| `CIRCLECI_PROJECT_SLUG` | CircleCI のプロジェクト slug（例: `gh/org/repo`） |

### CircleCI の webhook

プロジェクトの outbound webhook を次のように設定します。

- URL: `https://<workers のホスト>/webhooks/circleci`
- イベント: `workflow-completed`
- 署名シークレット: `CIRCLECI_WEBHOOK_SECRET` と同じ値

### Backlog の webhook

Backlog の webhook URL を次の形で設定します。

```
https://<workers のホスト>/webhooks/backlog?secret=<BACKLOG_WEBHOOK_SECRET>
```

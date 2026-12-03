export function readConfig(env: Record<string, string | undefined>) {
  const need = (k: string) => {
    const v = env[k]
    if (!v) throw new Error(`${k} is not set`)
    return v
  }
  return {
    token: need('TODO_API_TOKEN'),
    auth0: { domain: need('AUTH0_DOMAIN'), audience: need('AUTH0_AUDIENCE') },
    publicBaseUrl: need('PUBLIC_BASE_URL'),
  }
}

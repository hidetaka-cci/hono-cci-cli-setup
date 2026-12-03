import { describe, expect, it } from 'vitest'
import { readConfig } from './config.js'

const full = {
  TODO_API_TOKEN: 't',
  AUTH0_DOMAIN: 'acme.auth0.com',
  AUTH0_AUDIENCE: 'https://todo.example.com/mcp',
  PUBLIC_BASE_URL: 'https://todo.example.com',
}

describe('readConfig', () => {
  it('maps the four vars', () => {
    expect(readConfig(full)).toEqual({
      token: 't',
      auth0: {
        domain: 'acme.auth0.com',
        audience: 'https://todo.example.com/mcp',
      },
      publicBaseUrl: 'https://todo.example.com',
    })
  })
  it.each(Object.keys(full))(
    'throws naming %s when it is unset or empty',
    (key) => {
      expect(() => readConfig({ ...full, [key]: undefined })).toThrow(key)
      expect(() => readConfig({ ...full, [key]: '' })).toThrow(key)
    },
  )
})

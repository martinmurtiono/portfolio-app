import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createApp } from '../src/app.ts'

const app = createApp()

test('GET /api/health answers ok', async () => {
  const res = await app.request('/api/health')
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { status: 'ok' })
})

test('unknown routes are a JSON 404', async () => {
  const res = await app.request('/api/nope')
  assert.equal(res.status, 404)
  assert.deepEqual(await res.json(), { error: 'not found' })
})

test('routes outside /api are not served', async () => {
  assert.equal((await app.request('/health')).status, 404)
})

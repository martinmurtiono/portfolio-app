import assert from 'node:assert/strict'
import { test } from 'node:test'
import { clientIp } from '../src/clientIp.ts'

test('takes the entry the trusted proxies added, not what the client wrote', () => {
  // The client sent "1.1.1.1" itself; nginx appended the address it really came from.
  assert.equal(clientIp('1.1.1.1, 203.0.113.7', '172.18.0.2', 1), '203.0.113.7')
  // Behind one more proxy (e.g. Nginx Proxy Manager), the visitor is one further left.
  assert.equal(clientIp('1.1.1.1, 203.0.113.7, 172.18.0.5', '172.18.0.2', 2), '203.0.113.7')
})

test('falls back to the socket address with no header or no trusted proxies', () => {
  assert.equal(clientIp(undefined, '203.0.113.9', 1), '203.0.113.9')
  assert.equal(clientIp('1.1.1.1', '203.0.113.9', 0), '203.0.113.9')
})

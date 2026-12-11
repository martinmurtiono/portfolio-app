/** Settings from the environment, read once at startup. Fails fast on bad values. */

function int(name: string, fallback: number): number {
  const raw = process.env[name]?.trim()
  if (!raw) return fallback
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a non-negative integer, got "${raw}"`)
  return n
}

export const config = {
  port: int('PORT', 3000),
}

export type Config = typeof config

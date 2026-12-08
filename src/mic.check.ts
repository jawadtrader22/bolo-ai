// Self-check for the silence gate: `node src/mic.check.ts`
import assert from 'node:assert'
import { createGate } from './mic.ts'

const chunk = (amp: number) => new Int16Array(1600).fill(amp).buffer // 100 ms
const log: string[] = []
const gate = createGate({ audio: () => log.push('a'), speech: () => log.push('S'), speechEnd: () => log.push('E') })

for (let i = 0; i < 5; i++) gate(chunk(0)) // silence: nothing sent
assert.deepStrictEqual(log, [])
gate(chunk(3000)) // speech: 2 lead chunks + this one
assert.deepStrictEqual(log, ['a', 'a', 'S', 'a'])
log.length = 0
for (let i = 0; i < 10; i++) gate(chunk(0)) // 700 ms tail then end, then nothing
assert.deepStrictEqual(log, ['a', 'a', 'a', 'a', 'a', 'a', 'a', 'E'])
console.log('gate ok')

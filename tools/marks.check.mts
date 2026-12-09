// node tools/marks.check.mts — self-check for the subtitle highlighter
import assert from 'node:assert/strict'
import { marks } from '../src/marks.ts'

const hl = (s: string) => marks(s).filter((m) => m.k).map((m) => `${m.k}:${m.t}`)

assert.deepEqual(hl('You can say: "I went to the market yesterday." Repeat it!'), ['say:I went to the market yesterday.'])
assert.deepEqual(hl("Kal ki baat hai, to 'go' nahi 'went' bolo."), ['word:go', 'word:went'])
assert.deepEqual(hl("It's Sana's book, don't worry."), []) // apostrophes are not quotes
assert.deepEqual(hl('Try saying: My name is Sana. Great!'), ['say:My name is Sana.'])
assert.deepEqual(hl('Say “I have a brother'), ['say:I have a brother']) // still streaming in
assert.equal(marks('a "b c d e" f').map((m) => m.t).join('|'), 'a |b c d e| f')
console.log('marks ok')

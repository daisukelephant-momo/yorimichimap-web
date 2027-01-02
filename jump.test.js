import test from 'node:test'
import assert from 'node:assert/strict'
import { arrive, begin, jump, step } from './jump.js?v=aef98fb0f8'

const run = (mode, tap) => { const g = begin(mode, 300); for (let i = 0; i < 20 * 60; i++) { if (tap) jump(g); step(g, 1 / 60, () => .6) } return g }
test('跳ねないとコインは取れず、跳ねると取れる', () => {
  assert.equal(run('car', false).got, 0)
  assert.ok(run('car', true).got > 5)
})
test('バイクと車は、自転車や徒歩より多く取れる', () => {
  const [m, c, b, w] = ['motorcycle', 'car', 'bicycle', 'walk'].map(x => run(x, true).got)
  assert.ok(Math.min(m, c) > b && b > w && w > 0, `${[m, c, b, w]}`)
})
test('跳んでいる間に押しても、高く飛び続けない', () => {
  const g = begin('walk', 300); let top = 0
  for (let i = 0; i < 300; i++) { jump(g); step(g, 1 / 60); top = Math.max(top, g.up) }
  assert.ok(top > 60 && top < 90, `${top}`)
})
test('ゴールの後は、押しても跳ねず、コインも流れてこない', () => {
  const g = begin('car', 300); for (let i = 0; i < 120; i++) step(g, 1 / 60)
  arrive(g); for (let i = 0; i < 300; i++) { jump(g); step(g, 1 / 60) }
  assert.deepEqual([g.up, g.coins.length], [0, 0])
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { arrive, begin, jump, step, tally } from './jump.js?v=22fd67eed2'

// 同じ並びで試せる、決まった順の乱数
const dice = (n = 7) => () => (n = n * 16807 % 2147483647) / 2147483647
/** 20秒遊ぶ。press＝今押すかどうか */
function run(mode, press, seed) {
  const g = begin(mode, 270), random = dice(seed), fell = []
  g.on = press !== never
  for (let i = 0; i < 20 * 60; i++) { if (press(g)) jump(g); const was = g.hurt; step(g, 1 / 60, random); if (!was && g.hurt) fell.push(i) }
  return { got: g.got, fell: fell.length }
}
// 頂上（0.26秒後）が、次に来るものの真ん中になるように跳ぶ人
const good = g => { const t = g.things.find(c => !c.hit && c.x > g.at); return t && (t.x - g.at) / g.pace < .27 }
const never = () => false
const sum = (mode, press) => [7, 11, 23, 42, 99].map(n => run(mode, press, n)).reduce((a, b) => ({ got: a.got + b.got, fell: a.fell + b.fell }))
test('跳ねないと、コインは取れず、穴も石ころも出てこない', () => assert.deepEqual(run('car', never), { got: 0, fell: 0 }))
for (const mode of ['motorcycle', 'car', 'bicycle', 'walk']) test(`うまく跳べば必ずよけられ、連打だと落ちる（${mode}）`, () => {
  const a = sum(mode, good), b = sum(mode, () => true)
  assert.ok(a.fell === 0 && a.got > b.got && b.fell >= 5, JSON.stringify([a, b]))
})
test('バイクと車は、自転車や徒歩より多く取れる', () => {
  const [m, c, b, w] = ['motorcycle', 'car', 'bicycle', 'walk'].map(x => sum(x, good).got)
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
  assert.deepEqual([g.up, g.things.length], [0, 0])
})
test('コインの記録は、最高は多い時だけ変わり、累計は足していく', () => assert.deepEqual([5, 3, 9].reduce(tally, { best: 0, total: 0 }), { best: 9, total: 17 }))

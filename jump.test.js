import test from 'node:test'
import assert from 'node:assert/strict'
import { arrive, begin, jump, release, step, tally } from './jump.js?v=b336697932'

// 同じ並びで試せる、決まった順の乱数
const dice = (n = 7) => () => (n = n * 16807 % 2147483647) / 2147483647
/** 20秒遊ぶ。press＝今押すかどうか */
function run(mode, press, seed, tap) {
  const g = begin(mode, 270), random = dice(seed), fell = []
  g.on = press !== never
  for (let i = 0; i < 20 * 60; i++) { if (press(g)) jump(g); if (tap) release(g); const was = g.hurt; step(g, 1 / 60, random); if (!was && g.hurt) fell.push(i) }
  return { got: g.got, fell: fell.length }
}
// 頂上（0.29秒後）が、次に来るものの真ん中になるように跳ぶ人。短く押す時は、もっと近づいてから跳ぶ
const near = s => g => { const t = g.things.find(c => !c.hit && c.x > g.at); return t && (t.x - g.at) / g.pace < s }, good = near(.3), quick = near(.15)
const never = () => false
const sum = (mode, press, tap) => [7, 11, 23, 42, 99].map(n => run(mode, press, n, tap)).reduce((a, b) => ({ got: a.got + b.got, fell: a.fell + b.fell }))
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
  assert.ok(top > 95 && top < 110, `${top}`)
})
test('短く押すと小さく、長く押すほど高く跳ぶ', () => {
  const top = hold => { const g = begin('car', 300); let top = 0; jump(g); for (let i = 0; i < 60; i++) { if (i >= hold) release(g); step(g, 1 / 60); top = Math.max(top, g.up) } return top }
  const [tap, mid, long] = [0, 7, 60].map(top)
  assert.ok(tap > 40 && tap < 56 && mid > tap + 10 && long > mid + 10, `${[tap, mid, long]}`)
})
test('短く押しても穴と石ころはよけられるが、高い所のコインは長く押さないと取れない', () => {
  for (const mode of ['motorcycle', 'car', 'bicycle', 'walk']) {
    const a = sum(mode, good), b = sum(mode, quick, true)
    assert.ok(b.fell === 0 && b.got > 0 && a.got > b.got, `${mode} ${JSON.stringify([a, b])}`)
  }
})
test('コイン5・10・20枚で1段ずつ強くなり、落としても下がらない', () => {
  const g = begin('car', 300), levels = []
  for (let i = 0; i < 25; i++) { g.things = [{ kind: 'coin', x: g.at, y: 100 }]; step(g, 0); levels.push(g.level) }
  assert.deepEqual([4, 5, 9, 10, 19, 20, 25].map(n => levels[n - 1]), [0, 1, 1, 2, 2, 3, 3])
  g.things = [{ kind: 'stone', x: g.at }]; for (let i = 0; i < 9; i++) { g.hurt = 0; g.things = [{ kind: 'stone', x: g.at }]; step(g, 0) }
  assert.deepEqual([g.got, g.level], [7, 3])
})
test('ゴールの後は、押しても跳ねず、コインも流れてこない', () => {
  const g = begin('car', 300); for (let i = 0; i < 120; i++) step(g, 1 / 60)
  arrive(g); for (let i = 0; i < 300; i++) { jump(g); step(g, 1 / 60) }
  assert.deepEqual([g.up, g.things.length], [0, 0])
})
test('コインの記録は、最高は多い時だけ変わり、累計は足していく', () => assert.deepEqual([5, 3, 9].reduce(tally, { best: 0, total: 0 }), { best: 9, total: 17 }))

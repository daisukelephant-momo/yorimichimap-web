import test from 'node:test'
import assert from 'node:assert/strict'
import { arrive, beaten, begin, jump, luck, release, step, tally } from './jump.js?v=a2cd981716'

// 同じ並びで試せる、決まった順の乱数
const dice = (n = 7) => () => (n = n * 16807 % 2147483647) / 2147483647
/** 20秒遊ぶ。press＝今押すかどうか */
function run(mode, press, seed, tap, kind) {
  const g = begin(mode, 270, 238, kind), random = dice(seed), fell = []
  g.on = press !== never
  for (let i = 0; i < 20 * 60; i++) { if (press(g)) jump(g); if (tap || g.speed < 0) release(g); const was = g.hurt; step(g, 1 / 60, random); if (!was && g.hurt) fell.push(i) }
  return { got: g.got, fell: fell.length }
}
// 頂上（0.29秒後）が、次に来るものの真ん中になるように跳ぶ人。短く押す時は、もっと近づいてから跳ぶ
const near = s => g => { const t = g.things.find(c => !c.hit && c.x > g.x); return t && (t.x - g.x) / g.pace < s }, good = near(.3), quick = near(.15)
const never = () => false
const sum = (mode, press, tap, kind) => [7, 11, 23, 42, 99].map(n => run(mode, press, n, tap, kind)).reduce((a, b) => ({ got: a.got + b.got, fell: a.fell + b.fell }))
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
test('コインの記録は、最高は多い時だけ変わり、累計は足していく', () => assert.deepEqual([5, 3, 9].map(n => ({ got: n, most: n })).reduce((a, b) => tally(a, b), { best: 0, total: 0 }), { best: 9, total: 17, plain: 9 }))
test('40回に1回はコインだらけ、20回に1回は雨の日', () => {
  const all = Array.from({ length: 4000 }, (x, i) => luck((i + .5) / 4000)), count = k => all.filter(x => x === k).length
  assert.deepEqual([count('rich'), count('rain')], [100, 200])
})
for (const mode of ['motorcycle', 'car', 'bicycle', 'walk']) test(`雨の日は速いが、うまく跳べばよけられる（${mode}）`, () => {
  const a = sum(mode, good, false, 'rain'), b = sum(mode, good)
  assert.ok(begin(mode, 270, 238, 'rain').pace > begin(mode, 270).pace && a.fell <= 1 && a.got > 0, JSON.stringify([a, b]))
})
test('雨の日は、着地すると前へすべって、元の所へ戻る', () => {
  const g = begin('car', 270, 238, 'rain'), x = []
  jump(g); for (let i = 0; i < 240; i++) { step(g, 1 / 60, () => .9); x.push(g.x - g.at) }
  assert.ok(Math.max(...x) > 30 && Math.max(...x) < 90 && Math.abs(x.at(-1)) < 3, `${Math.max(...x)} ${x.at(-1)}`)
})
test('コインだらけは、走るだけで集まり、50・100・200枚で大きくなって、300枚で画面いっぱいになる', () => {
  for (const mode of ['motorcycle', 'walk']) {
    const g = begin(mode, 430, 780, 'rich'), sizes = {}; let when
    for (let i = 0; i < 25 * 60; i++) { step(g, 1 / 60); for (const n of [49, 99, 199, 299]) if (g.most <= n) sizes[n] = g.size; if (g.most >= 300) when ??= i / 60 }
    assert.ok(when > 6 && when < 18 && sizes[49] === 1 && sizes[99] > 1.3 && sizes[199] > 1.8 && sizes[299] > 2.5 && g.size > g.full * .99 && g.size * 116 > 770, JSON.stringify([mode, when, sizes, g.size]))
  }
})
test('強くなるほど速くなり、羽がはえると長く飛べる', () => {
  const air = level => { const g = begin('car', 300); g.level = level; jump(g); let n = 0; do { step(g, 1 / 60, () => .9); n++ } while (g.up); return [n / 60, g.pace] }
  const [a, b, c, d] = [0, 1, 2, 3].map(air)
  assert.ok(a[1] < b[1] && b[1] < c[1] && c[1] < d[1] && d[0] > a[0] * 1.5 && d[0] < 1.3 && c[0] === a[0], JSON.stringify([a, b, c, d]))
})
test('ミサイルは2段目から、空中でもう一度押すと飛び、石ころを壊してコインになる', () => {
  const fire = level => { const g = begin('car', 300); g.level = level; g.things = [{ kind: 'stone', x: 280 }]; jump(g); step(g, 1 / 60); jump(g); const shots = g.shots.length; for (let i = 0; i < 30; i++) step(g, 1 / 60, () => .9); return [shots, g.got, g.hurt] }
  assert.deepEqual([fire(1), fire(2)], [[0, 0, 0], [1, 2, 0]])
})
test('大きくなったら、石ころを踏んでも止まらない', () => {
  const g = begin('car', 300, 238); g.got = g.most = 60; g.size = 1.4; g.things = [{ kind: 'stone', x: g.x }]; step(g, 1 / 60)
  assert.deepEqual([g.hurt, g.got, g.things[0].boom], [0, 60, true])
})

test('タイヤは、道を進んだ分だけ回る。止まっている間とゴールの後は回らない', () => {
  const g = begin('bicycle', 300)
  step(g, .05, () => .9); assert.equal(g.turn, 11)
  g.hurt = .5; step(g, .05, () => .9); assert.equal(g.turn, 11)
  g.hurt = 0; arrive(g); step(g, .05, () => .9); assert.equal(g.turn, 11)
})
test('ベストレコード：前の最高を超えた時だけ。落としても、超えたことは残る。初めての時は出さない', () => {
  assert.deepEqual([beaten({ most: 12 }, 12), beaten({ most: 13 }, 12), beaten({ most: 13 }, 0)], [false, true, false])
  assert.deepEqual(tally({ best: 12, total: 30 }, { got: 11, most: 13 }), { best: 13, total: 41, plain: 13 })
  assert.deepEqual(tally({ best: 13, total: 41, plain: 13 }, { got: 300, most: 300, kind: 'rich' }), { best: 300, total: 341, plain: 13 })
})

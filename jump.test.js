import test from 'node:test'
import assert from 'node:assert/strict'
import { arrive, beaten, begin, draw, FORMS, jump, luck, release, step, tally } from './jump.js?v=2e4824a095'

// 同じ並びで試せる、決まった順の乱数
const dice = (n = 7) => () => (n = n * 16807 % 2147483647) / 2147483647
/** 20秒遊ぶ。press＝今押すかどうか、order＝変身する順番 */
function run(mode, press, seed, tap, kind, order = ['speed', 'rocket', 'king']) {
  const g = begin(mode, 270, 238, kind), random = dice(seed), fell = []
  g.on = press !== never
  for (let i = 0; i < 20 * 60; i++) { g.next = order[g.forms.length] ?? 'speed'; if (press(g)) jump(g); if (tap || g.speed < 0) release(g); const was = g.hurt; step(g, 1 / 60, random); if (!was && g.hurt) fell.push(i) }
  return { got: g.got, fell: fell.length }
}
// 空からのコイン（fall）は、跳ばなくても取れるので追わない。頂上（0.29秒後）が、次に来るものの真ん中になるように跳ぶ人。短く押す時は、もっと近づいてから跳ぶ
const near = s => g => { const t = g.things.find(c => !c.hit && !c.fall && c.x > g.x); return t && (t.x - g.x) / g.pace < s }, good = near(.3), quick = near(.15)
const never = () => false
const sum = (mode, press, tap, kind) => [7, 11, 23, 42, 99].map(n => run(mode, press, n, tap, kind)).reduce((a, b) => ({ got: a.got + b.got, fell: a.fell + b.fell }))
test('跳ねないと、コインは取れず、穴も石ころも出てこない', () => assert.deepEqual(run('car', never), { got: 0, fell: 0 }))
for (const mode of ['motorcycle', 'car', 'bicycle', 'walk']) test(`うまく跳べば必ずよけられ、連打だと落ちる（${mode}）`, () => {
  const a = sum(mode, good), b = sum(mode, () => true)
  assert.ok(a.fell === 0 && a.got > b.got && b.fell >= 5, JSON.stringify([a, b]))
})
test('どの変身でも、うまく跳べばよけられる', () => {
  for (const mode of ['motorcycle', 'car', 'bicycle', 'walk']) for (const form of Object.keys(FORMS)) for (const seed of [7, 11, 23]) {
    const a = run(mode, good, seed, false, '', [form, ...['speed', 'rocket', 'king'].filter(f => f !== form)])
    assert.ok(a.fell === 0 && a.got > 10, `${mode} ${form} ${JSON.stringify(a)}`)
  }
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
  const g = begin('car', 300), levels = []; g.next = 'speed'
  for (let i = 0; i < 25; i++) { g.things = [{ kind: 'coin', x: g.at, y: 100 }]; step(g, 0); levels.push(g.level); if (g.next === 'pirate' || g.next === 'knight') g.next = 'king' }
  assert.deepEqual([4, 5, 9, 10, 19, 20, 25].map(n => levels[n - 1]), [0, 1, 1, 2, 2, 3, 3])
  g.things = [{ kind: 'stone', x: g.at }]; for (let i = 0; i < 9; i++) { g.hurt = 0; g.things = [{ kind: 'stone', x: g.at }]; step(g, 0) }
  assert.deepEqual([g.got, g.level, new Set(g.forms).size], [7, 3, 3])
})
test('ゴールの後は、押しても跳ねず、コインも流れてこない', () => {
  const g = begin('car', 300); for (let i = 0; i < 120; i++) step(g, 1 / 60)
  arrive(g); for (let i = 0; i < 300; i++) { jump(g); step(g, 1 / 60) }
  assert.deepEqual([g.up, g.things.length], [0, 0])
})
test('コインの記録は、最高は多い時だけ変わり、累計は足していく', () => assert.deepEqual([5, 3, 9].map(n => ({ got: n, most: n })).reduce((a, b) => tally(a, b), { best: 0, total: 0 }), { best: 9, total: 17 }))
test('100回に1回は大群、40回に1回はコインだらけ、20回に1回は雨の日', () => {
  const all = Array.from({ length: 4000 }, (x, i) => luck((i + .5) / 4000)), count = k => all.filter(x => x === k).length
  assert.deepEqual([count('herd'), count('rich'), count('rain')], [40, 100, 200])
})
test('大群は、跳ばなくてもコインを集め、仲間がふえていく。数には上限がある', () => {
  for (const tap of [false, true]) {
    const random = dice(7), g = begin('car', 390, 220, 'herd'), first = g.pals.length
    for (let i = 0; i < 45 * 60; i++) { if (tap && i % 40 === 0) jump(g); if (i % 40 === 20) release(g); step(g, 1 / 60, random) }
    assert.ok(g.pals.length > first && g.pals.length <= 16 && g.got > 20 && g.pals.every(p => p.up >= 0 && p.x > 0 && p.x < 390), JSON.stringify([tap, g.got, g.pals.length]))
  }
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
    for (let i = 0; i < 25 * 60; i++) { if (g.next === 'pirate' || g.next === 'magnet') g.next = 'king'; step(g, 1 / 60); for (const n of [49, 99, 199, 299]) if (g.most <= n) sizes[n] = g.size; if (g.most >= 300) when ??= i / 60 }
    assert.ok(when > 6 && when < 18 && sizes[49] === 1 && sizes[99] > 1.3 && sizes[199] > 1.8 && sizes[299] > 2.5 && g.size > g.full * .99 && g.size * 116 > 770, JSON.stringify([mode, when, sizes, g.size]))
  }
})
/** 変身した状態から始める */
const as = (...forms) => Object.assign(begin('car', 300), { forms, level: forms.length, on: true })
const ahead = (g, kind, seconds = .5) => { g.things = [{ kind, x: 280 }]; for (let i = 0; i < seconds * 60; i++) step(g, 1 / 60, () => .9); return [g.got, g.hurt > 0] }
test('変身するほど速くなり、スピードはぐっと速く、王さまは長く飛べる', () => {
  const air = (...forms) => { const g = as(...forms); jump(g); let n = 0; do { step(g, 1 / 60, () => .9); n++ } while (g.up); return [n / 60, g.pace] }
  const none = air(), frog = air('frog'), speed = air('speed'), king = air('king')
  assert.ok(none[1] < frog[1] && frog[1] < speed[1] && king[0] > none[0] * 1.5 && king[0] < 1.3 && frog[0] === none[0], JSON.stringify([none, frog, speed, king]))
})
test('ロケットは、空中でもう一度押すとミサイルが飛び、石ころを壊してコインになる', () => {
  const fire = (...forms) => { const g = as(...forms); jump(g); step(g, 1 / 60); jump(g); const shots = g.shots.length; return [shots, ...ahead(g, 'stone')] }
  assert.deepEqual([fire('speed'), fire('rocket')], [[0, 0, false], [1, 2, false]])
})
test('ドラゴンは、押さなくても火の玉が飛んで、穴も石ころも消す', () => assert.deepEqual([ahead(as('dragon'), 'stone', 1), ahead(as('dragon'), 'hole', 1)], [[2, false], [2, false]]))
test('忍者は、空中で1回だけ跳び直せる。下りたら、また使える', () => {
  const g = as('ninja'), air = () => { jump(g); let n = 0; do { if (n === 20 || n === 30) { const was = g.speed; jump(g); if (n === 30) assert.equal(g.speed, was) } step(g, 1 / 60, () => .9); n++ } while (g.up); return n }
  const plain = as('speed'); jump(plain); let one = 0; do { step(plain, 1 / 60, () => .9); one++ } while (plain.up)
  assert.ok(air() > one * 1.3 && air() > one * 1.3)
})
test('騎士は石ころをこわしてコインをもらい、穴には落ちる。カエルは穴で跳ね返り、石ころには当たる', () => {
  const hit = (form, kind) => { const g = as(form); g.got = 5; g.most = 5; g.things = [{ kind, x: g.x }]; step(g, 1 / 60, () => .9); return [g.got, g.hurt > 0, g.up > 0] }
  assert.deepEqual([hit('knight', 'stone'), hit('knight', 'hole'), hit('frog', 'hole'), hit('frog', 'stone')], [[6, false, false], [3, true, false], [5, false, true], [3, true, false]])
})
test('じしゃくは高い所のコインも引き寄せ、海賊は2倍、魔法使いは石ころがコインになる', () => {
  const take = form => { const g = as(form); g.gap = Infinity; g.things = [{ kind: 'coin', x: 240, y: 190 }]; for (let i = 0; i < 60; i++) step(g, 1 / 60, () => .9); return g.got }
  const low = form => { const g = as(form); g.things = [{ kind: 'coin', x: g.x, y: 50 }]; step(g, 0); return g.got }
  const comes = form => { const g = as(form); step(g, 0, () => .4); const a = g.things[0].kind; g.things = []; g.gap = g.run = 0; let n = 0; step(g, 0, () => n++ ? .9 : .1); return [a, g.things[0].kind] }
  assert.deepEqual([take('speed'), take('magnet'), low('speed'), low('pirate'), comes('speed'), comes('wizard')], [0, 1, 1, 2, ['hole', 'stone'], ['hole', 'coin']])
})
test('長く浮く変身が重なっても、次のものまでに下りられる', () => {
  for (const mode of ['motorcycle', 'car', 'bicycle', 'walk']) for (const seed of [7, 11, 23, 42]) { const a = run(mode, good, seed, false, '', ['bunny', 'astronaut', 'speed']); assert.ok(a.fell === 0 && a.got > 10, `${mode} ${JSON.stringify(a)}`) }
})
test('変身は20種類。同じものは2度出ず、ドラゴンとおばけはめったに出ない', () => {
  const first = Array.from({ length: 8000 }, (x, i) => draw([], () => (i + .5) / 8000)), share = k => first.filter(x => x === k).length / 8000
  assert.ok(Object.keys(FORMS).length === 20 && share('speed') > .06 && share('bunny') > .06 && share('knight') < .045 && ['dragon', 'ghost'].every(k => share(k) > .008 && share(k) < .02), `${share('speed')} ${share('knight')} ${share('ghost')}`)
  assert.equal(draw(Object.keys(FORMS).filter(k => k !== 'frog')), 'frog')
})
test('うさぎは高く跳び、宇宙飛行士はゆっくり下り、ヒーローは空中で何度でも跳べる', () => {
  const air = (form, again) => { const g = Object.assign(as(form), { height: 238 }); let n = 0, top = 0; jump(g); do { if (again && n && n < 90 && n % 15 === 0) jump(g); step(g, 1 / 60, () => .9); top = Math.max(top, g.up); n++ } while (g.up); return [n, top] }
  const none = air('speed'), rabbit = air('bunny'), space = air('astronaut'), hero = air('hero', true)
  assert.ok(rabbit[1] > none[1] * 1.3 && space[0] > none[0] * 1.15 && Math.abs(space[1] - none[1]) < 1 && hero[0] > 90 && hero[1] <= 168, JSON.stringify([none, rabbit, space, hero]))
})
test('天使は落ちても減らず、穴ほり名人は穴で3枚、おばけは全部すりぬける', () => {
  const hit = (form, kind) => { const g = as(form); g.got = 5; g.most = 5; g.things = [{ kind, x: g.x }]; step(g, 1 / 60, () => .9); return [g.got, g.hurt > 0, g.lost] }
  assert.deepEqual([hit('angel', 'stone'), hit('angel', 'hole'), hit('miner', 'hole'), hit('miner', 'stone'), hit('ghost', 'hole'), hit('ghost', 'stone')], [[5, true, 0], [5, true, 0], [8, false, 0], [3, true, 2], [5, false, 0], [5, false, 0]])
})
test('ロボットは跳ばずに高いコインを取り、まねきねこは大きなコインが5枚分', () => {
  const take = (form, c) => { const g = as(form); g.things = [{ kind: 'coin', x: g.x, ...c }]; step(g, 0, () => .9); return g.got }
  assert.deepEqual([take('speed', { y: 190 }), take('robot', { y: 190 }), take('cat', { y: 50, big: true }), take('cat', { y: 50 })], [0, 1, 5, 1])
  const g = as('cat'), random = dice(7); let big = 0, all = 0; for (let i = 0; i < 60 * 60; i++) { const was = g.things.length; step(g, 1 / 60, random); const c = g.things.at(-1); if (g.things.length > was && c.kind === 'coin') { all++; big += c.big } }
  assert.ok(big / all > .1 && big / all < .4, `${big}/${all}`)
})
test('雷さまは、見えている穴と石ころを全部消して2枚ずつ。サンタは、跳ばなくてもコインがたまる', () => {
  const g = as('thunder'); g.gap = Infinity; g.bolt = 2.5; g.things = [{ kind: 'stone', x: 200 }, { kind: 'hole', x: 260 }, { kind: 'coin', x: 250, y: 190 }]; step(g, 1 / 60)
  assert.deepEqual([g.got, g.bolts, g.things.filter(c => c.boom).length], [4, 1, 2])
  const idle = form => { const g = as(form), random = dice(7); g.on = false; for (let i = 0; i < 10 * 60; i++) step(g, 1 / 60, random); return g.got }
  assert.ok(idle('speed') === 0 && idle('santa') >= 5, `${idle('santa')}`)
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
  assert.deepEqual(tally({ best: 12, total: 30 }, { got: 11, most: 13 }), { best: 13, total: 41 })
  assert.deepEqual(tally({ best: 13, total: 41 }, { got: 300, most: 300, kind: 'rich' }), { best: 300, total: 341 })
})

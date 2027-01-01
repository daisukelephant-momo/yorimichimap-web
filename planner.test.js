import test from 'node:test'
import assert from 'node:assert/strict'
import { plan, refit, stayFor, radius, interleave, distance, shortlist } from './planner.js'

const o = { lat: 13.75, lon: 100.53 }
const at = (dLat, dLon, more = {}) => ({ name: `${dLat},${dLon}`, lat: o.lat + dLat, lon: o.lon + dLon, ...more })
const day = h => new Date(2027, 0, 10, h)
// 1kmを2分で走る表
const table = (places, dest = o) => {
  const points = [o, dest, ...places]
  return Object.assign(points.map(a => points.map(b => distance(a, b) / 1000 * 120)), { points })
}
const around = [at(.03, 0), at(0, .03), at(-.03, 0), at(0, -.03), at(.06, 0), at(.12, 0), at(0, .1)]
const total = c => c.finalTravel + c.stops.reduce((s, x) => s + x.travel + x.stay, 0)
const run = (places, extra) => plan(places, table(places), { ride: false, now: day(10), budget: 3 * 3600, gap: 500, ...extra })

test('観光は4か所まで、20分以上いて時間内に戻る', () => {
  const c = run(around)
  assert.equal(c.stops.length, 4)
  assert.ok(c.stops.every(s => s.stay >= 1200 && s.stay <= 3600))
  assert.ok(total(c) <= 3 * 3600 + 1)
})
test('走るだけは止まらず、時間をほぼ使い切って超えない', () => {
  const c = run(around, { ride: true, budget: 3600 })
  assert.ok(c.stops.length >= 1 && c.stops.length <= 3)
  assert.ok(c.stops.every(s => s.stay === 0))
  assert.ok(total(c) <= 3600 && total(c) > 3600 * .7)
})
test('夜のお寺と昼の夜市は外し、走るだけなら通れる', () => {
  assert.equal(run([at(.03, 0, { daytime: true })], { now: day(19) }), null)
  assert.equal(run([at(.03, 0, { night: true })]), null)
  assert.ok(run([at(.03, 0, { night: true })], { now: day(18) }))
  assert.ok(run([at(.03, 0, { daytime: true })], { ride: true, now: day(19) }))
})
test('週末だけの市場は平日に外す', () => {
  const p = [at(.03, 0, { weekend: true })]
  assert.ok(run(p)) // 2027-01-10は日曜
  assert.equal(run(p, { now: new Date(2027, 0, 11, 10) }), null)
})
test('候補なし、時間不足、道がない場所では作らない', () => {
  assert.equal(run([]), null)
  assert.equal(run(around, { budget: 600 }), null)
  const t = table([around[0]]); t[0][2] = t[2][1] = Infinity
  for (const ride of [true, false]) assert.equal(plan([around[0]], t, { ride, now: day(10), budget: 10800, gap: 500 }), null)
})
test('出発地と同じ場所や、近すぎる場所は選ばない', () => {
  assert.equal(run([at(0, 0)]), null)
  assert.equal(run([at(.03, 0), at(.0301, 0)]).stops.length, 1)
})
test('遅れたら後ろから減らす', () => {
  const p = around.slice(0, 3)
  assert.equal(refit(p, table(p), day(10), 10800).length, 3)
  assert.equal(refit(p, table(p), day(10), 3000).length, 1)
  assert.equal(refit(p, table(p), day(10), 0).length, 0)
})
test('範囲、滞在、交互の並び', () => {
  assert.ok(radius(3600, 'car', true) > radius(3600, 'car', false))
  assert.equal(radius(1e6, 'walk', false), 3000)
  assert.equal(stayFor([at(0, 0)], [600, 600], day(10), 5 * 3600), 3600)
  assert.deepEqual(interleave([[1, 2], [], [3]]), [1, 3, 2])
})
test('候補は8か所まで。観光は遠すぎる所を外し、走るだけは遠い所を入れる', () => {
  const near = Array.from({ length: 20 }, (_, i) => at(.005 + i * .0001, 0)), far = at(.12, 0)
  const pick = ride => shortlist([...near, far], o, o, { mode: 'car', ride, detour: 5400 })
  assert.equal(pick(false).length, 8)
  assert.ok(!pick(false).includes(far))
  assert.equal(pick(true).length, 8)
  assert.ok(pick(true).includes(far))
})

test('候補はひらがなの途中入力や中点の違いでも一致する', async () => {
  const { plain } = await import('./services.js')
  assert.ok(plain('ワット･アルン').includes(plain('わっとある')))
  assert.ok(plain('Wat Pho').includes(plain('wat ph')))
})

test('Googleマップへは全部の寄り道を渡し、タイの自転車は徒歩の案内にする', async () => {
  const { mapsLink } = await import('./services.js')
  const link = (to, mode) => new URL(mapsLink(to, [{ lat: 1, lon: 2 }, { lat: 3, lon: 4 }], mode, true)).searchParams
  const bkk = { lat: 13.7, lon: 100.6 }
  assert.equal(link(bkk, 'bicycle').get('waypoints'), '1,2|3,4')
  assert.equal(link(bkk, 'bicycle').get('travelmode'), 'walking')
  assert.equal(link({ lat: 36.5, lon: 136.6 }, 'bicycle').get('travelmode'), 'bicycling')
})

test('片方向だけ空の移動時間は逆向きで補う', async () => {
  const { timeTable } = await import('./services.js'), real = globalThis.fetch
  globalThis.fetch = async () => Response.json({ sources_to_targets: [[{ time: 0 }, { time: null }], [{ time: 60 }, { time: 0 }]] })
  try { assert.equal((await timeTable([{ lat: 13, lon: 100 }, { lat: 13.1, lon: 100 }], 'bicycle', true))[0][1], 60) } finally { globalThis.fetch = real }
})

test('いくつも作る時、同じ場所は二度使わない', async () => {
  const { plans } = await import('./planner.js')
  const places = Array.from({ length: 8 }, (_, i) => ({ name: `p${i}`, lat: 13.7 + i * .01, lon: 100.5 }))
  const points = [{ lat: 13.6, lon: 100.4 }, { lat: 13.6, lon: 100.4 }, ...places]
  const times = Object.assign(points.map((_, i) => points.map((_, j) => i === j || i + j === 1 ? 0 : 300)), { points })
  const all = plans(places, times, { ride: false, now: new Date(2027, 0, 5, 10), budget: 3 * 3600, gap: 500 })
  const names = all.flatMap(c => c.stops.map(x => x.place.name))
  assert.ok(all.length >= 2)
  assert.equal(new Set(names).size, names.length)
})

test('観光名所は種類に関係なく有名な順に並ぶ', async () => {
  const { toPlaces } = await import('./services.js')
  const make = (name, langs, tags) => ({ lat: 13.7, lon: 100.5, tags: { name, ...tags, ...Object.fromEntries(Array.from({ length: langs }, (_, i) => [`name:x${i}`, name])) } })
  const list = [make('Small Market', 0, { amenity: 'marketplace' }), make('Wat A', 40, { amenity: 'place_of_worship' }), make('Wat B', 20, { amenity: 'place_of_worship' })]
  assert.deepEqual(toPlaces(list, true).map(p => p.name), ['Wat A', 'Wat B', 'Small Market'])
})

test('日本のバイクは車の案内、タイのバイクはバイクの案内で開く', async () => {
  const { mapsLink } = await import('./services.js')
  const mode = to => new URL(mapsLink(to, [], 'motorcycle', true)).searchParams.get('travelmode')
  assert.equal(mode({ lat: 35.68, lon: 139.77 }), 'driving')
  assert.equal(mode({ lat: 13.7, lon: 100.5 }), 'two-wheeler')
})

test('タイのバイクは、選択にかかわらず高速を避ける', async () => {
  const { mapsLink } = await import('./services.js')
  const avoids = (mode, to) => new URL(mapsLink(to, [], mode, false)).searchParams.has('avoid')
  const bkk = { lat: 13.7, lon: 100.5 }
  assert.equal(avoids('motorcycle', bkk), true)
  assert.equal(avoids('car', bkk), false)
  assert.equal(avoids('motorcycle', { lat: 35.68, lon: 139.77 }), false)
})

test('説明は、かっこの読みがなを外して短くする', async () => {
  const { brief, nameOf } = await import('./services.js')
  assert.equal(brief('清水寺（きよみずでら（注））は、京都市にある寺院。山号は音羽山。本尊は千手観音で、とても長い歴史がある。'), '清水寺は、京都市にある寺院。山号は音羽山。')
  assert.equal(brief(undefined), '')
  assert.equal(nameOf({ name: '清水寺', 'name:en': 'Kiyomizu-dera' }, true), '清水寺')
  assert.equal(nameOf({ name: 'วัดอรุณ', 'name:en': 'Wat Arun' }), 'Wat Arun')
})

test('選んだ種類は1つのコースに混ざる', () => {
  const names = ['temple', 'temple', 'temple', 'temple', 'art', 'market']
  const places = names.map((theme, i) => ({ name: `${i}`, theme, lat: 13 + i / 100, lon: 100 }))
  const points = [{ lat: 13.2, lon: 100.2 }, { lat: 13.2, lon: 100.3 }, ...places]
  const times = Object.assign(points.map((_, i) => points.map((_, j) => i === j ? 0 : 600)), { points })
  for (const ride of [false, true]) {
    const c = plan(places, times, { ride, now: new Date(2027, 0, 5, 10), budget: 4 * 3600, gap: 100 })
    assert.equal(new Set(c.stops.map(x => x.place.theme)).size, 3)
  }
})

test('種類ごとの結果は1回で聞き、同じ場所を重ねずかわるがわる並べる', async () => {
  const { spots } = await import('./services.js'), real = globalThis.fetch
  const at = (name, i, more) => ({ type: 'node', lat: 13 + i / 100, lon: 100, tags: { name, tourism: 'museum', ...more } }), same = { wikidata: 'Q1' }, end = { type: 'count', tags: { total: '2' } }
  let calls = 0
  globalThis.fetch = async () => (calls++, { ok: true, json: async () => ({ elements: [at('A', 1), at('B', 2, same), end, end, at('A', 1), at('B2', 2, same), at('C', 3), end] }) })
  try {
    const got = await spots(['history', 'bath', 'art'], { lat: 13, lon: 100 }, 1000)
    assert.equal(calls, 1)
    assert.deepEqual(got.map(p => p.name[0]).sort(), ['A', 'B', 'C']) // 並びは毎回少し変わるので、BとB2のどちらが残ってもよい
    assert.equal(got.find(p => p.name === 'C').theme, 'art')
  } finally { globalThis.fetch = real }
})

test('狭いエリアを走るだけなら、場所を足して時間を使い切る', async () => {
  const { areaOf, widen, inWide } = await import('./planner.js'), near = Array.from({ length: 8 }, (_, i) => at(.03 * Math.cos(i * Math.PI / 4), .03 * Math.sin(i * Math.PI / 4)))
  const c = run(near, { ride: true, budget: 3200, gap: 150 })
  assert.ok(c.stops.length > 3 && total(c) > 3200 * .8 && total(c) <= 3200)
  const ring = areaOf([[100.5, 13.72], [100.56, 13.72], [100.56, 13.78], [100.5, 13.78], [100.5, 13.73]])
  assert.equal(widen(ring, 600, 'car'), 1)
  assert.equal(widen(ring, 72000, 'car'), 4)
  const out = { lat: 13.75, lon: 100.58 }
  assert.ok(!inWide(out, ring, 1) && inWide(out, ring, 2.5))
})

test('囲んだら中だけ、線なら近くだけを選ぶ', async () => {
  const { areaOf, inArea } = await import('./planner.js'), p = (lon, lat) => ({ lon, lat })
  // へこみのあるコの字。少し開いていても輪とみなす
  const ring = areaOf([[100, 13], [100.1, 13], [100.1, 13.1], [100.07, 13.1], [100.07, 13.03], [100.03, 13.03], [100.03, 13.1], [100, 13.1], [100, 13.01]])
  assert.ok(ring.closed && inArea(p(100.05, 13.01), ring) && inArea(p(100.01, 13.08), ring))
  assert.ok(!inArea(p(100.05, 13.08), ring) && !inArea(p(100.2, 13.05), ring))
  assert.ok(distance(ring.center, p(100, 13)) <= ring.radius + 1)
  const line = areaOf([[100, 13], [100.05, 13], [100.1, 13]])
  assert.ok(!line.closed && inArea(p(100.07, 13.003), line) && !inArea(p(100.07, 13.02), line))
})

test('同じ道を戻る割合を測り、戻らない回り方を選ぶ', async () => {
  const { retrace, plan } = await import('./planner.js')
  const a = [100, 13], b = [100.03, 13], c = [100.03, 13.03], d = [100, 13.03]
  assert.ok(Math.abs(retrace([a, b, a]) - .5) < .02)
  assert.ok(retrace([a, b, c, d, a]) < .02)
  assert.ok(retrace([a, c, d, b]) < .02) // 交差だけなら数えない
  // 有名な順では一直線に並ぶ2つが先でも、輪になる方を選ぶ
  const home = { lat: 13, lon: 100 }, p = (name, lon, lat) => ({ name, lon, lat })
  const places = [p('先', 100.06, 13), p('手前', 100.03, 13), p('横', 100.03, 13.05)]
  const pts = [home, home, ...places], times = Object.assign(pts.map(x => pts.map(y => distance(x, y) / 1000 * 120)), { points: pts })
  const got = plan(places, times, { ride: false, now: day(10), budget: 3 * 3600, gap: 500 }).stops.map(x => x.place.name)
  assert.ok(got.includes('横') && !got.includes('手前'))
})

test('送るリンクに出発地は入らず、壊れたリンクは開かない', async () => {
  const { pack, unpack } = await import('./share.js')
  const home = { name: '出発した場所', lat: 13.11111, lon: 100.22222 }, stops = [{ place: { name: 'ワット・アルン', local: 'วัดอรุณ', id: 'Q1', group: 'worship', lat: 13.7437, lon: 100.4889 } }]
  const loop = unpack(pack({ stops, dest: home, mode: 'walk', loop: true }))
  assert.deepEqual(loop, { mode: 'walk', toDest: false, places: [stops[0].place] })
  assert.equal(unpack(pack({ stops, dest: home, mode: 'car', loop: false })).places[1].name, '出発した場所')
  const raw = x => Buffer.from(JSON.stringify(x)).toString('base64url')
  for (const bad of ['', '%%%', raw({ m: 'car', s: [] }), raw({ m: 'jet', s: [['a', 1, 1]] }), raw({ m: 'car', s: [['a', 'x', 1]] }), raw({ m: 'car', s: [['a', 99, 1]] })]) assert.equal(unpack(bad), null)
})

test('滞在しない場所は時間を使わず、残りの場所で分ける', () => {
  const p = around.slice(0, 3), legs = [600, 600, 600, 600]
  assert.equal(stayFor(p, legs, day(10), 2400 + 3000), null)
  assert.equal(stayFor(p, legs, day(10), 2400 + 3000, [p[0]]), 1500)
  assert.equal(stayFor(p, legs, day(10), 2400, p), 0)
  const night = [{ ...p[0], night: true }, p[1]] // 昼に通るだけなら、夜の場所でもよい
  assert.equal(stayFor(night, legs, day(10), 9000), null)
  assert.ok(stayFor(night, legs, day(10), 9000, [night[0]]) > 0)
  assert.deepEqual(refit(p, table(p), day(10), 10800, [p[1]]).map(x => x.stay > 0), [true, false, true])
})

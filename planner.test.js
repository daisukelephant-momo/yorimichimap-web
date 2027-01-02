import test from 'node:test'
import assert from 'node:assert/strict'
import { stopsFor, plan, stayFor, radius, interleave, distance, shortlist, around as ringOf, across, spread, tidy, long, split, coffee, opens } from './planner.js?v=bc0003825c'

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
test('範囲、滞在、交互の並び', () => {
  assert.ok(radius(3600, 'car', true) > radius(3600, 'car', false))
  assert.equal(radius(1e6, 'walk', false), 4000)
  assert.equal(stayFor([at(0, 0)], [600, 600], day(10), 5 * 3600), 3600)
  assert.deepEqual(interleave([[1, 2], [], [3]]), [1, 3, 2])
})
test('長いお出かけは、滞在が2時間まで延び、閉まる時間には間に合わせる', () => {
  const H = 3600, one = [at(0, 0)], legs = [600, 600]
  assert.equal(stayFor(one, legs, day(10), 24 * H), 2 * H)
  const stay = stayFor([{ ...at(0, 0), daytime: true }], legs, day(15), 24 * H)
  assert.ok(stay >= 1.5 * H && stay <= 110 * 60, `${stay / 60}分`)
  assert.equal(stopsFor(3 * H), 4); assert.equal(stopsFor(24 * H), 5)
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

test('Googleマップへは全部の寄り道を渡し、自転車は徒歩の案内にする', async () => {
  const { mapsLink } = await import('./services.js')
  assert.equal(new URL(mapsLink({ lat: 1, lon: 2 }, [], 'car', true, { lat: 3, lon: 4 })).searchParams.get('origin'), '3,4')
  assert.ok(!mapsLink({ lat: 1, lon: 2 }, [], 'car', true).includes('origin')) // 選ばなければ、今いる所から
  const link = (to, mode) => new URL(mapsLink(to, [{ lat: 1, lon: 2 }, { lat: 3, lon: 4 }], mode, true)).searchParams
  const bkk = { lat: 13.7, lon: 100.6 }
  assert.equal(link(bkk, 'bicycle').get('waypoints'), '1,2|3,4')
  assert.equal(link(bkk, 'bicycle').get('travelmode'), 'walking')
  assert.equal(link({ lat: 36.5, lon: 136.6 }, 'bicycle').get('travelmode'), 'walking')
})

test('Appleマップへは、車だけ、全部の寄り道を渡す', async () => {
  const { appleLink } = await import('./services.js')
  const bkk = { lat: 13.7, lon: 100.5 }, via = [{ lat: 1, lon: 2 }, { lat: 3, lon: 4 }], q = (...a) => new URL(appleLink(...a)).searchParams
  assert.deepEqual(q(bkk, via, 'car', false).getAll('waypoint'), ['1,2', '3,4'])
  assert.equal(q(bkk, via, 'car', false).has('avoid'), false)
  for (const avoid of [true, false]) assert.equal(appleLink(bkk, via, 'motorcycle', avoid), null) // 高速に案内されて事故になるので、絶対に作らない
  assert.equal(q(bkk, via, 'car', true, { lat: 5, lon: 6 }).get('source'), '5,6')
  assert.equal(appleLink(bkk, via, 'walk', true), null)
  assert.equal(appleLink(bkk, via, 'bicycle', true), null)
})

test('タイのバイクは、高速や有料の道が混ざった答えを使わない', async () => {
  const { drive } = await import('./services.js'), real = globalThis.fetch, bkk = [{ lat: 13.7, lon: 100.5 }, { lat: 13.8, lon: 100.6 }], asked = []
  const reply = summary => { globalThis.fetch = async url => { asked.push(JSON.parse(new URL(url).searchParams.get('json')).costing); return Response.json({ trip: { legs: [{ shape: '_p~iF~ps|U_ulLnnqC' }], summary: { time: 60, ...summary } } }) } }
  try {
    for (const bad of [{ has_highway: true }, { has_toll: true }]) { reply(bad); assert.deepEqual(await drive(bkk, 'motorcycle', false), { path: [], time: 0 }) }
    reply({}); assert.ok((await drive(bkk, 'motorcycle', false)).path.length)
    reply({ has_highway: true }); assert.ok((await drive(bkk, 'car', false)).path.length)
    assert.deepEqual([...new Set(asked.slice(0, 3))], ['motor_scooter'])
  } finally { globalThis.fetch = real }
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
  const near = Array.from({ length: 8 }, (_, i) => at(.03 * Math.cos(i * Math.PI / 4), .03 * Math.sin(i * Math.PI / 4)))
  const c = run(near, { ride: true, budget: 3200, gap: 150 })
  assert.ok(c.stops.length > 3 && total(c) > 3200 * .8 && total(c) <= 3200)
})

test('丸は時間と乗りものに合う大きさで、離れていれば行き帰りを足す', async () => {
  const { circle, approach } = await import('./planner.js')
  assert.ok(circle(3600, 'car', false) < circle(7200, 'car', false) && circle(7200, 'bicycle', false) < circle(7200, 'car', false))
  assert.ok(circle(7200, 'car', true) > 5000 && circle(7200, 'car', true) < 7000)
  assert.equal(circle(3600, 'walk', false), 700)
  assert.equal(approach(o, o, { center: o, radius: 3000 }, 'car'), 0)
  assert.ok(approach(o, o, { center: at(.3, 0), radius: 3000 }, 'car') > 3600)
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
})

test('記録は新しい順に残し、お気に入りは消えず、戻ってくる場所は残さない', async () => {
  const { record, put, same, shape } = await import('./log.js')
  assert.equal(record({ mode: 'car', loop: true, from: { name: '駅', lat: 3, lon: 4 }, stops: [], dest: { name: '駅', lat: 3, lon: 4 } }).from.name, '駅')
  const c = i => record({ mode: 'car', avoid: true, loop: true, time: 60, stops: [{ place: { name: `${i}`, lat: 13 + i / 100, lon: 100 } }], dest: { name: '家', lat: 1, lon: 2 } })
  assert.equal(c(0).dest, null)
  let log = put([], c(0), { fav: true })
  for (let i = 1; i <= 60; i++) log = put(log, c(i), { at: i })
  assert.equal(log.length, 51)
  assert.ok(log[0].at === 60 && log.some(x => x.fav && same(x, c(0))))
  log = put(log, c(20), { at: 99 })
  assert.ok(log.length === 51 && same(log[0], c(20)))
  assert.equal(put(log, c(0), { fav: false }).length, 50) // 行っていないコースは、外すと消える
  log = put(put([], c(1), { at: 5 }), c(2), { made: 9 }) // 作っただけのコースも残る
  assert.ok(same(log[0], c(2)) && same(put(log, c(1), { made: 12 })[0], c(1)))
  assert.deepEqual(shape([[100, 0], [101, 0], [101, 1]], [[101, 0]]), { line: [[0, 100], [100, 100], [100, 0]], dots: [[100, 100]] })
  assert.ok(shape(Array.from({ length: 5000 }, (_, i) => [100 + i / 1e4, 13]), []).line.length <= 82)
})

test('Googleマップへ渡す経由地に曲がり角を足し、順番と9つまでを守る', async () => {
  const { guide } = await import('./planner.js')
  // 四角くぐるっと回る道。寄る場所は下の辺と上の辺に1つずつ
  const side = (a, b) => Array.from({ length: 50 }, (_, i) => [a[0] + (b[0] - a[0]) * i / 50, a[1] + (b[1] - a[1]) * i / 50])
  const A = [100, 13], B = [100.05, 13], C = [100.05, 13.05], D = [100, 13.05], path = [...side(A, B), ...side(B, C), ...side(C, D), ...side(D, A), A]
  const museum = { name: '館', lat: 13.0505, lon: 100.02 }, stops = [{ place: { lat: 12.9995, lon: 100.02 }, stay: 0 }, { place: museum, stay: 1800 }]
  const got = guide(path, stops, 'car'), near = (p, [lon, lat]) => distance(p, { lon, lat }) < 400
  assert.deepEqual([got.length <= 9, got[0].lat, got.includes(museum)], [true, 13, true]) // 止まらない場所は線の上、止まる場所はその場所
  const order = [B, C, D].map(c => got.findIndex(p => near(p, c)))
  assert.ok(order.every(i => i >= 0) && order[0] < order[1] && order[1] < got.indexOf(museum) && got.indexOf(museum) < order[2])
  assert.deepEqual(guide([A, B, C, D], stops, 'car'), stops.map(x => x.place))
  const keep = [75, 190], kept = guide(path, stops, 'car', keep)
  const mid = kept.findIndex(p => p.lat === 13.025 && p.lon === 100.05)
  // 確かめた点は必ず入り、残りは曲がり角で埋める。通る順と9つまでを守る
  assert.ok(mid > 0 && mid < kept.indexOf(museum) && kept.length > 4 && kept.length <= 9)
  assert.ok([B, C, D].every(c => kept.some(p => near(p, c))))
})

test('ほかの道を選ばれそうな所に点を足し、合うまで確かめる', async () => {
  const { steer } = await import('./courses.js'), { misses } = await import('./planner.js'), real = globalThis.fetch
  const side = (a, b) => Array.from({ length: 50 }, (_, i) => [a[0] + (b[0] - a[0]) * i / 50, a[1] + (b[1] - a[1]) * i / 50])
  const A = [100, 13], B = [100.05, 13], C = [100.05, 13.05], path = [...side(A, B), ...side(B, C), C]
  assert.equal(misses(path, path).share, 0)
  assert.ok(misses(path, [A, C]).share > .9)
  let asked = 0
  const enc = pts => { let s = '', p = [0, 0]; const put = v => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { s += String.fromCharCode((32 | v & 31) + 63); v >>>= 5 } s += String.fromCharCode(v + 63) }; for (const [lon, lat] of pts) { const q = [Math.round(lat * 1e6), Math.round(lon * 1e6)]; put(q[0] - p[0]); put(q[1] - p[1]); p = q } return s }
  // 経由地をまっすぐ結ぶ相手。点がなければ斜めに近道する
  globalThis.fetch = async url => { asked++; const { locations, costing_options } = JSON.parse(new URL(url).searchParams.get('json')); assert.ok(locations.length <= 10 && costing_options.auto.shortest); return Response.json({ trip: { legs: [{ shape: enc(locations.map(p => [p.lon, p.lat])) }] } }) }
  try {
    const got = await steer(path, [], 'car', true)
    assert.ok(asked > 1 && got.keep.length && got.miss < .1, JSON.stringify(got))
  } finally { globalThis.fetch = real }
})

test('丸の中を一周する点は、丸からはみ出さず、出発地から順に並ぶ', () => {
  const o = { lat: 13.67, lon: 100.6 }, area = { center: { lat: 13.67, lon: 100.68 }, radius: 9000 }
  const near = { name: '公園', lat: 13.72, lon: 100.68 }
  for (const size of [.3, 1, 1.7]) {
    const seq = ringOf(o, area, [near], 0, size)
    assert.equal(seq.filter(p => p.place).length, 1)
    assert.ok(seq.length <= 8 && seq.every(p => p.place || distance(p, area.center) <= area.radius))
  }
  const round = size => { const q = [o, ...ringOf(o, area, [near], 0, size).map(p => p.place ?? p), o]; return q.slice(1).reduce((t, p, i) => t + distance(q[i], p), 0) }
  assert.ok(round(1.6) > round(.5))
})

test('行って戻るだけの脇道は取り除き、寄る場所への往復と大きな輪は残す', () => {
  const k = 1 / 111320, at = (x, y) => [x * k, y * k], spur = [at(0, 0), at(3000, 0), at(3000, -1500), at(3000, 0), at(6000, 0), at(6000, 6000), at(0, 6000), at(0, 0)]
  const gone = long(tidy(spur, []))
  assert.ok(Math.abs(gone - 24000) < 300)
  assert.ok(long(tidy(spur, [{ lon: 3000 * k, lat: -1500 * k }])) > 25500) // 場所の600m手前まで
  const parts = split(spur, [{ lon: 6000 * k, lat: 0 }], 2700)
  assert.ok(Math.abs(parts[0] - 900) < 5 && Math.abs(parts[0] + parts[1] - 2700) < .01)
})

test('一周するコースは、道を決める点ごと送れて、同じ場所でも別の記録になる', async () => {
  const { pack, unpack } = await import('./share.js'), { record, same } = await import('./log.js')
  const c = { stops: [{ place: { name: '公園', lat: 13, lon: 100 } }], dest: { name: '家', lat: 1, lon: 2 }, mode: 'car', loop: true, way: [{ lat: 13.1, lon: 100.1 }, { lat: 13, lon: 100 }] }
  assert.deepEqual(unpack(pack(c)).way, c.way)
  assert.ok(!same(record(c), record({ ...c, way: [{ lat: 14, lon: 100 }] })) && same(record(c), record(c)))
  assert.equal(unpack(pack({ ...c, way: [{ lat: 99, lon: 0 }] })), null)
  assert.equal(unpack(pack({ ...c, way: undefined })).way, undefined)
})

test('地図のデータだけで、場所のひとことを作る', async () => {
  const { hint } = await import('./services.js')
  assert.equal(hint({ amenity: 'marketplace', name: 'ตลาดอ่อนนุช', 'name:en': 'On Nut Fresh Market' }), '肉や魚、野菜などの生鮮市場')
  assert.equal(hint({ amenity: 'marketplace', name: 'ตลาดนัดบ่อปลา' }), '決まった日に店が並ぶ市（タラートナット）')
  assert.equal(hint({ amenity: 'place_of_worship', religion: 'buddhist', name: 'วัดทองใน' }), '仏教のお寺')
  assert.equal(hint({ leisure: 'park', opening_hours: 'Mo-Su 05:00-19:00' }), '公園 ・ 営業 5:00〜19:00')
  assert.equal(hint({ leisure: 'park', opening_hours: 'Sa-Su 08:00-17:00' }), '公園')
  assert.equal(hint({ amenity: 'place_of_worship' }), 'お寺・神社・教会など')
})

test('カフェは、遠回りが少なく、真ん中に近い1軒を途中に入れる', () => {
  const stops = [at(.03, 0), at(.03, .03), at(0, .03)], points = [o, ...stops, o], opt = { mode: 'motorcycle', now: day(10), rest: 1800 }
  const start = at(.002, 0), middle = at(.031, .029), far = at(.2, .2)
  const c = coffee(points, [start, far, middle], opt)
  assert.deepEqual([c.place, c.i >= 2 && c.i <= 3], [middle, true])
  assert.equal(coffee(points, [start, far, middle], { ...opt, taken: [middle] }).place, start) // 次のコースは別の店
  assert.equal(coffee(points, [far], opt), null)
  assert.equal(coffee(points, [middle], { ...opt, now: day(20) }), null) // 夜は閉まっている
  assert.equal(coffee(points, [{ ...middle, open: [7, 23] }], { ...opt, now: day(20) }).i, c.i)
})
test('カフェが開いているか。営業時間が分からなければ8時から18時とみなす', () => {
  assert.deepEqual([7, 8, 17, 18].map(h => opens({}, day(h), 1800)), [false, true, true, false])
  assert.deepEqual([1, 3, 12, 18].map(h => opens({ open: [18, 2] }, day(h), 1800)), [true, false, false, true])
  assert.equal(opens({ open: [0, 24] }, day(3), 1800), true)
})
test('カフェは、同じ名前の店も全部残し、営業時間を読む', async () => {
  const { toPlaces } = await import('./services.js')
  const list = [1, 2].map(n => ({ lat: n, lon: 100, tags: { amenity: 'cafe', name: 'Cafe A', opening_hours: '08:30-18:00' } }))
  assert.deepEqual(toPlaces(list, false, true).map(p => [p.lat, p.open, p.group]).sort(), [[1, [8.5, 18], 'cafe'], [2, [8.5, 18], 'cafe']])
  assert.equal(toPlaces(list).length, 1)
})

test('片道の丸は、時間が長いほど・高速を使うほど大きく、無料サービスの上限は超えない', async () => {
  const { oneWay } = await import('./planner.js')
  assert.equal(oneWay(7200, 'car'), 56000)
  assert.ok(oneWay(7200, 'car', true) > oneWay(7200, 'car') && oneWay(3600, 'walk') < 5000)
  assert.ok(oneWay(12 * 3600, 'motorcycle') < 100000 && oneWay(12 * 3600, 'car', true) < 150000 && oneWay(12 * 3600, 'bicycle') < 60000)
})

test('丸のふちとピンの先がぴったり合う', async () => {
  const { offset, pull, ringLine, distance } = await import('./planner.js')
  for (const [c, r] of [[{ lat: 13.7, lon: 100.5 }, 6000], [{ lat: 43, lon: 141 }, 150000]]) {
    for (const [dy, dx] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]]) {
      const p = { lat: c.lat + dy * r / 80000, lon: c.lon + dx * r / 60000 }, to = pull(c, p, r)
      assert.ok(Math.abs(Math.hypot(...offset(to, p)) / r - 1) < .001)
      assert.equal(pull(to, p, r), to) // もう一度呼んでも動かない
    }
    assert.equal(pull(c, { lat: c.lat + .001, lon: c.lon }, r), c)
    for (const [lon, lat] of ringLine(c, r)) assert.ok(Math.abs(Math.hypot(...offset(c, { lat, lon })) - r) < 1)
  }
  assert.ok(Math.abs(offset({ lat: 35, lon: 139 }, { lat: 35.01, lon: 139 })[1] / distance({ lat: 35, lon: 139 }, { lat: 35.01, lon: 139 }) - 1) < .01)
})
test('別のところへ行く時は、丸の中でふくらむ。大きくするほど広がり、丸からは出ない', () => {
  const area = { center: { lat: 0, lon: 0 }, radius: 10000 }, k = 111320, far = (x, y) => ({ lat: y * 10000 / k, lon: x * 10000 / k })
  const o = far(.5, -.8), dest = far(.9, -.2), places = [far(-.2, 0), far(.3, .1), far(0, -.6)]
  const wide = size => { // 出発地から到着地までの線と、点を結んだ線が囲む広さ
    const seq = [o, ...across(o, dest, area, [far(-.5, .5), far(-.2, 0)], 0, size).map(p => p.place ?? p), dest].map(p => [p.lon * k / 10000, p.lat * k / 10000])
    assert.ok(seq.every(p => Math.hypot(...p) < 1)); return Math.abs(seq.reduce((t, a, i) => { const b = seq[(i + 1) % seq.length]; return t + a[0] * b[1] - b[0] * a[1] }, 0)) / 2
  }
  assert.ok(wide(.3) < wide(.6) && wide(.6) < wide(1) && wide(1) > .8, `${[.3, .6, 1].map(wide)}`)
  assert.deepEqual(across(o, dest, area, places, 180, .5), []) // すぐ外へ出てしまう向きには、ふくらまない
  for (const [a, b] of [[far(-.9, 0), far(.9, 0)], [far(0, 0), far(.9, 0)], [far(.9, 0), far(0, 0)], [far(.1, 0), far(-.1, 0)]]) for (const lean of [0, 50, 180]) {
    const seq = across(a, b, area, places, lean, .5)
    assert.ok(seq.some(p => p.place) && seq.length >= 4 && seq.length <= 7)
  }
})
test('囲む広さは、輪なら大きく、行って戻るだけなら0', () => {
  assert.equal(Math.round(spread([[100, 10], [102, 10], [102, 12], [100, 12]]) * 100), 400)
  assert.equal(spread([[100, 10], [102, 10], [104, 10], [102, 10], [101, 10]]), 0)
})
test('出発地と到着地の2つとも、いつも丸の中に入る', async () => {
  const { hold, offset } = await import('./planner.js'), r = 9000, a = { lat: 35, lon: 135.7 }
  const off = (c, p) => Math.hypot(...offset(c, p))
  for (const b of [{ lat: 35.1, lon: 135.8 }, { lat: 34.99, lon: 135.53 }, { lat: 35.003, lon: 135.7 }]) for (let i = 0; i < 60; i++) {
    const c = { lat: 35 + Math.sin(i) * i / 120, lon: 135.7 + Math.cos(i) * i / 100 }, q = hold(c, [a, b], r)
    assert.ok(off(q, a) <= r * 1.002 && off(q, b) <= r * 1.002, `${i} ${off(q, a)} ${off(q, b)}`)
    assert.equal(hold(q, [a, b], r), q) // もう一度呼んでも動かない
    // まわりを細かく調べても、もっと近い置き場所はない
    const best = off(c, q)
    for (let x = -1; x <= 1; x += .05) for (let y = -1; y <= 1; y += .05) {
      const p = { lat: (a.lat + b.lat) / 2 + y * .09, lon: (a.lon + b.lon) / 2 + x * .11 }
      if (off(p, a) <= r && off(p, b) <= r) assert.ok(off(c, p) >= best * .995 - 20, `${i} ${off(c, p)} ${best}`)
    }
  }
  const in_ = { lat: 35.01, lon: 135.71 }
  assert.equal(hold(in_, [a], r), in_); assert.equal(hold(in_, [], r), in_)
})

test('住所：日本は県から続けて、ほかの国は通りから並べる', async () => {
  const { addressText } = await import('./services.js')
  assert.deepEqual(addressText({ neighbourhood: '祇園町北側', hamlet: '辰巳町', suburb: '東山区', city: '京都市', province: '京都府', country_code: 'jp' }), ['祇園町北側', '京都府京都市東山区祇園町北側'])
  assert.deepEqual(addressText({ neighbourhood: '渋谷二丁目', quarter: '渋谷', city: '渋谷区', 'ISO3166-2-lvl4': 'JP-13', country_code: 'jp' }), ['渋谷二丁目', '東京都渋谷区渋谷二丁目'])
  assert.deepEqual(addressText({ house_number: '1', administrative: '那覇市', province: '沖縄県', country_code: 'jp' }), ['那覇市', '沖縄県那覇市'])
  assert.deepEqual(addressText({ house_number: '20/1', road: 'スクムウィット14通り', suburb: 'Khlong Toei District', city: 'バンコク', country_code: 'th' }), ['20/1 スクムウィット14通り', '20/1 スクムウィット14通り、Khlong Toei District、バンコク'])
  assert.deepEqual(addressText({ country_code: 'th' }), ['', ''])
})

// コースの計算だけ。通信も画面も持たない。時間はすべて秒。
export const MIN_STAY = 20 * 60, MAX_STAY = 60 * 60, MAX_STOPS = 4
/** 長いお出かけでは、寄る数（5か所まで。多いと、道を合わせる点が足りずGoogleマップと同じ道にできない）と、1か所の滞在（2時間まで）を増やす */
export const stopsFor = budget => budget > 8 * 3600 ? 5 : MAX_STOPS, longest = budget => Math.min(2 * MAX_STAY, Math.max(MAX_STAY, budget / 8))
// 走るだけは3か所を目安に、時間が余る時だけ足す。Googleマップで道を合わせる点（steer）と合わせて8つまで
export const RIDE_POINTS = 3, MAX_RIDE_POINTS = 8
const SPEED = { car: 30, motorcycle: 30, bicycle: 14, walk: 4.2 } // km/h
const MAX_RADIUS = { car: 40000, motorcycle: 40000, bicycle: 22000, walk: 4000 } // 12時間の丸が入る大きさ。道の無料サービスは、バイク100km・自転車60kmより離れた2か所を断る

export const buffer = direct => Math.max(direct * 0.1, 600)

export function distance(a, b) {
  const rad = Math.PI / 180
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** 観光は時間の半分、走るだけは全部を移動に使って往復できる直線距離 */
export const radius = (detour, mode, ride) =>
  Math.min(MAX_RADIUS[mode], detour / (ride ? 2 : 4) * SPEED[mode] / 3.6 / 1.4)

/** 直線距離からのおおよその移動時間 */
export const estimate = (a, b, mode) => distance(a, b) * 1.4 / (SPEED[mode] / 3.6)

/** 道を調べる前に、時間に合いそうな候補を8か所まで絞る（経路の無料サービスは1回10地点まで） */
export function shortlist(places, from, to, { mode, ride, detour, count = 8, reach = ride ? 1 : 0.4, spread = false }) {
  const direct = estimate(from, to, mode)
  const share = p => (estimate(from, p, mode) + estimate(p, to, mode) - direct) / detour
  const fit = places.filter(p => share(p) <= reach)
  if (!ride) return fit.slice(0, count)
  if (spread) { // エリアの中を広く回れるよう、有名な場所から、なるべく離れた場所どうしを選ぶ
    const all = fit.slice(0, 80), chosen = [], room = p => Math.min(...[from, to, ...chosen].map(q => distance(p, q)))
    while (chosen.length < count && chosen.length < all.length) chosen.push(all.filter(p => !chosen.includes(p)).reduce((a, b) => room(b) > room(a) ? b : a))
    return chosen
  }
  // 走るだけは、有名な場所の中から遠いところと近いところを混ぜる
  const far = fit.slice(0, 60).filter(p => share(p) >= 0.35).slice(0, count - 2)
  return [...far, ...fit.filter(p => !far.includes(p))].slice(0, count)
}

/** 選んだ時間で回るのにちょうどよい丸の半径（m）。割る数は、京都とバンコクで測って決めた目安 */
export const circle = (detour, mode, ride) =>
  Math.min(MAX_RADIUS[mode], Math.max(700, detour * SPEED[mode] / 3.6 / (!ride || mode === 'walk' ? 14 : mode === 'bicycle' ? 8 : 10)))
// 1時間で一番遠くまで行ける直線距離（km）。バンコクと京都で、このアプリが使う道を測って決めた。fast＝高速も使う
const FAR = { car: 28, motorcycle: 32, bicycle: 15, walk: 4.7 }, FAST = 55
const FAR_MOST = { car: 140000, motorcycle: 95000, bicycle: 55000, walk: 40000 } // 道の無料サービスが1度に調べられる長さ（車150km・バイク100km・自転車60km）の手前
/** 選んだ時間で、片道で行ける一番遠い直線距離（m） */
export const oneWay = (time, mode, fast = false) => Math.min(FAR_MOST[mode], time / 3.6 * (fast ? FAST : FAR[mode]))
// 地図の画面と同じ測り方（メルカトル図法）。丸のふちとピンの先が、見た目でぴったり合うように使う
const EARTH = 40075017 / 2 / Math.PI, world = p => [p.lon * Math.PI / 180, Math.asinh(Math.tan(p.lat * Math.PI / 180))]
const globe = (x, y) => ({ lat: Math.atan(Math.sinh(y)) * 180 / Math.PI, lon: x * 180 / Math.PI })
/** 地図の上での、cから見たpの位置（m）。［東へ, 北へ］ */
export function offset(c, p) {
  const [a, b] = [world(c), world(p)], m = EARTH * Math.cos(c.lat * Math.PI / 180)
  return [(b[0] - a[0]) * m, (b[1] - a[1]) * m]
}
/** 中心c・半径r（m）の丸からpが出ていたら、pがちょうどふちに来る所まで動かした中心を返す。出ていなければcのまま */
export function pull(c, p, r) {
  if (Math.hypot(...offset(c, p)) <= r * 1.0005) return c
  for (let i = 0; i < 6; i++) { // 北へ行くほど地図が大きくなるので、ぴったりになるまで繰り返す
    const [a, b] = [world(c), world(p)], k = r / Math.hypot(...offset(c, p))
    c = globe(b[0] - (b[0] - a[0]) * k, b[1] - (b[1] - a[1]) * k)
  }
  return c
}
/** 半径r（m）の丸に、ps（2つまで）の点が全部入るように、中心cを一番近い所まで動かす。もう入っていればcのまま */
export function hold(c, ps, r) {
  const holds = q => ps.every(p => Math.hypot(...offset(q, p)) <= r * 1.001), far = q => Math.hypot(...offset(c, q))
  if (holds(c)) return c
  const edge = ps.map(p => pull(c, p, r)).filter(holds)
  if (edge.length || ps.length < 2) return edge.sort((a, b) => far(a) - far(b))[0] ?? c
  // 片方をふちに合わせると、もう片方が出る時は、2つともふちに重なる所。2つあるうちの近い方
  const [a, b] = ps.map(world), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], h = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2
  return [1, -1].map(side => {
    let q = globe(...mid)
    for (let i = 0; i < 6; i++) {
      const R = r / EARTH / Math.cos(q.lat * Math.PI / 180), t = side * Math.sqrt(Math.max(0, R * R - h * h)) / (2 * h)
      q = globe(mid[0] - (b[1] - a[1]) * t, mid[1] + (b[0] - a[0]) * t)
    }
    return q
  }).sort((a, b) => far(a) - far(b))[0]
}
/** 地図の上で真ん丸に見える線 */
export function ringLine(c, r) {
  const [x, y] = world(c), k = r / EARTH / Math.cos(c.lat * Math.PI / 180)
  return Array.from({ length: 129 }, (_, i) => globe(x + k * Math.cos(i * Math.PI / 64), y + k * Math.sin(i * Math.PI / 64))).map(p => [p.lon, p.lat])
}
/** 丸が離れている時、行き帰りに余分にかかる時間 */
export const approach = (from, to, { center, radius }, mode) =>
  Math.max(0, estimate(from, center, mode) + estimate(center, to, mode) - estimate(from, to, mode) - 2 * radius * 1.4 / (SPEED[mode] / 3.6))

/** 原点から線分までの距離 */
function toSegment(ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(ax + t * dx, ay + t * dy)
}

const legsOf = (order, times) => {
  const path = [0, ...order, 1]
  return path.slice(1).map((n, i) => times[path[i]][n])
}
const sum = a => a.reduce((x, y) => x + y, 0)
const insertions = (order, n) => Array.from({ length: order.length + 1 }, (_, i) => order.toSpliced(i, 0, n))

/** 道を調べる前の目安。地点を直線で結び、前の直線のすぐそばをもう一度通る割合 */
function doubling(order, times, places) {
  const all = [0, ...order, 1].map(i => i < 2 ? times.points[i] : places[i - 2]), k = Math.cos(all[0].lat * Math.PI / 180)
  const xy = all.map(p => [p.lon * k, p.lat]), size = Math.max(...[0, 1].map(d => Math.max(...xy.map(p => p[d])) - Math.min(...xy.map(p => p[d]))))
  let total = 0, again = 0
  for (let j = 1; j < xy.length; j++) {
    const long = Math.hypot(xy[j][0] - xy[j - 1][0], xy[j][1] - xy[j - 1][1])
    for (let n = 0; n < 10; n++) {
      const t = (n + .5) / 10, x = xy[j - 1][0] + (xy[j][0] - xy[j - 1][0]) * t, y = xy[j - 1][1] + (xy[j][1] - xy[j - 1][1]) * t
      total += long
      for (let i = 1; i < j; i++) if (toSegment(xy[i - 1][0] - x, xy[i - 1][1] - y, xy[i][0] - x, xy[i][1] - y) < size * .08) { again += long; break }
    }
  }
  return total ? again / total : 0
}

/** 滞在しない（stays[i]が0の）場所は、閉まっていてもよい */
export function closed(places, legs, stays, now) {
  let t = now
  return places.some((p, i) => {
    const arrive = new Date(+t + legs[i] * 1000)
    t = new Date(+arrive + stays[i] * 1000)
    const at = h => new Date(arrive).setHours(h, 0, 0, 0)
    return stays[i] > 0 && ((p.daytime && (arrive < at(9) || t > at(17))) || (p.night && arrive < at(17)) || (p.weekend && arrive.getDay() % 6 !== 0))
  })
}

/** 収まるなら滞在時間、収まらなければ null。passing は滞在しない場所 */
export function stayFor(places, legs, now, budget, passing = []) {
  const staying = places.filter(p => !passing.includes(p)).length, spare = budget - sum(legs)
  if (!staying) return spare >= 0 ? 0 : null
  const share = spare / staying
  if (!(share >= MIN_STAY)) return null
  // 閉まる時間にかかるなら、10分ずつ短くして、間に合う一番長い滞在にする
  for (let s = Math.min(share, longest(budget)); ; s = Math.max(MIN_STAY, s - 600)) {
    if (!closed(places, legs, places.map(p => passing.includes(p) ? 0 : s), now)) return s
    if (s === MIN_STAY) return null
  }
}

/**
 * places[i] は times の i+2 番目。0 が出発地、1 が行き先。
 * 戻り値 { stops: [{ place, travel, stay }], finalTravel }。作れなければ null。
 */
export function plan(places, times, { ride, now, budget, gap, skip = [], most = MAX_RIDE_POINTS }) {
  const far = (order, n) => {
    const near = i => i === 0 || i === 1 ? times.points[i] : places[i - 2]
    return [0, 1, ...order].every(i => distance(near(i), places[n - 2]) >= gap)
  }
  const nodes = places.map((_, i) => i + 2).filter(n => far([], n) && !skip.includes(places[n - 2]))
  let order = []
  // まだ入っていない種類を先に選ぶ
  // 時間に、来た道を戻る分を上乗せして比べる
  const back = o => doubling(o, times, places), cost = o => sum(legsOf(o, times)) * (1 + 2 * back(o))
  const fresh = n => !order.some(i => places[i - 2].theme === places[n - 2].theme)
  if (ride) {
    // 少しずつ輪を広げ、選んだ時間をほぼ走って使い切る
    for (let k = 0; k < most; k++) {
      if (k >= RIDE_POINTS && sum(legsOf(order, times)) >= budget * .9) break
      const share = [0.65, 0.85][k] ?? 1
      const all = nodes.filter(n => !order.includes(n) && far(order, n)).map(n =>
        insertions(order, n).map(o => ({ o, t: sum(legsOf(o, times)) })).filter(x => x.t <= budget).sort((x, y) => cost(x.o) - cost(y.o))[0]).filter(Boolean)
      if (!all.length) break
      const mixed = all.filter(x => fresh(x.o.find(n => !order.includes(n)))), options = mixed.length ? mixed : all
      const miss = x => Math.abs(x.t - share * budget) / budget + (order.length ? back(x.o) : 0)
      order = options.reduce((x, y) => miss(y) < miss(x) ? y : x).o
    }
  } else {
    // 1周目は新しい種類、2周目は何でも、3周目は1か所しかない時だけ、道が重なっても足す
    for (const [n, round] of [1, 2, 3].flatMap(r => nodes.map(n => [n, r]))) {
      if (order.length === stopsFor(budget)) break
      if (order.includes(n) || (round === 1 && !fresh(n)) || (round === 3 && order.length > 1) || !far(order, n)) continue
      const best = insertions(order, n).sort((x, y) => cost(x) - cost(y)).find(o => stayFor(o.map(i => places[i - 2]), legsOf(o, times), now, budget) != null)
      if (best && (!order.length || round === 3 || back(best) <= .3)) order = best
    }
  }
  if (!order.length) return null
  const chosen = order.map(i => places[i - 2]), legs = legsOf(order, times)
  const stay = ride ? 0 : stayFor(chosen, legs, now, budget)
  return { stops: chosen.map((place, i) => ({ place, travel: legs[i], stay })), finalTravel: legs.at(-1) }
}

/** コーヒーを飲んで休む時間 */
export const coffeeBreak = budget => budget < 2 * 3600 ? MIN_STAY : 30 * 60
/** atに着いてrest秒いる間、開いているか。営業時間が分からない店は、8時から18時とみなす */
export function opens({ open = [8, 18] }, at, rest) {
  const h = at.getHours() + at.getMinutes() / 60, to = open[1] > open[0] ? open[1] : open[1] + 24
  return [h, h + 24].some(x => x >= open[0] && x + rest / 3600 <= to)
}
/** 道順 points（出発地、寄る場所…、到着地）の途中に入れるカフェを1軒選ぶ。遠回りが少なく、真ん中に近いほど良い。
 * staysは寄る場所の滞在。戻り値の i は「points[i] の前に入れる」。本当の道は目安より遅く着くことが多いので、閉店まで余裕のある店にする。ちょうどよい店がなければ null */
export function coffee(points, cafes, { mode, now, rest, stays = [], taken = [] }) {
  const legs = points.slice(1).map((p, i) => estimate(points[i], p, mode)), total = sum(legs) + sum(stays)
  let best = null, at = 0
  legs.forEach((leg, n) => {
    for (const place of cafes) {
      const go = estimate(points[n], place, mode), extra = go + estimate(place, points[n + 1], mode) - leg
      const cost = extra + Math.abs((at + go) / total - .5) * total * .3
      if (extra <= total * .2 && !(best?.cost <= cost) && !taken.includes(place) && opens(place, new Date(+now + (at + go) * 1000), rest + (at + go) * .4)) best = { i: n + 1, place, cost }
    }
    at += leg + (stays[n] ?? 0)
  })
  return best
}

/** 同じ場所を使わないコースを、作れるだけ作る */
export function plans(places, times, options) {
  const found = [], skip = []
  for (let c; (c = plan(places, times, { ...options, skip })); skip.push(...c.stops.map(x => x.place))) found.push(c)
  return found
}

/** 道の線と、始めと終わりを結んだ線が囲む広さ。細長いコースほど小さい */
export const spread = path => Math.abs(path.reduce((t, a, i) => { const b = path[(i + 1) % path.length]; return t + (a[0] - path[0][0]) * (b[1] - path[0][1]) - (b[0] - path[0][0]) * (a[1] - path[0][1]) }, 0)) / 2

/** 道の線 [[lon, lat], ...] のうち、前に通った道をもう一度通る割合。行って戻るだけなら約0.5。交差するだけの所は数えない */
export function retrace(path) {
  const STEP = 25, NEAR = 35, kx = 111320 * Math.cos((path[0]?.[1] ?? 0) * Math.PI / 180), dots = []
  let left = 0
  for (let i = 1; i < path.length; i++) {
    const [ax, ay, bx, by] = [path[i - 1][0] * kx, path[i - 1][1] * 111320, path[i][0] * kx, path[i][1] * 111320]
    const long = Math.hypot(bx - ax, by - ay)
    if (!long) continue
    const ux = (bx - ax) / long, uy = (by - ay) / long
    for (; left < long; left += STEP) dots.push([ax + ux * left, ay + uy * left, ux, uy])
    left -= long
  }
  const grid = new Map(), cell = v => Math.floor(v / NEAR)
  let again = 0
  dots.forEach(([x, y, ux, uy], i) => {
    const cx = cell(x), cy = cell(y)
    if ([-1, 0, 1].some(a => [-1, 0, 1].some(b => grid.get(`${cx + a},${cy + b}`)?.some(j => {
      const [px, py, vx, vy] = dots[j]
      return i - j > 8 && Math.hypot(px - x, py - y) < NEAR && Math.abs(ux * vx + uy * vy) > .8
    })))) again++
    const key = `${cx},${cy}`
    grid.has(key) ? grid.get(key).push(i) : grid.set(key, [i])
  })
  return dots.length ? again / dots.length : 0
}

/** 種類ごとの一覧から1つずつ交互に取る */
export const interleave = lists =>
  Array.from({ length: Math.max(0, ...lists.map(l => l.length)) }, (_, i) => lists.flatMap(l => l[i] ?? [])).flat()

const flat = path => { const kx = 111320 * Math.cos(path[0][1] * Math.PI / 180); return { kx, xy: path.map(([lon, lat]) => [lon * kx, lat * 111320]) } }
const between = (xy, i, j) => Math.hypot(xy[i][0] - xy[j][0], xy[i][1] - xy[j][1])
const lengths = xy => { const run = [0]; for (let i = 1; i < xy.length; i++) run.push(run[i - 1] + between(xy, i - 1, i)); return run }

/** 寄る場所が、それぞれ線の何番目の点に当たるか。順番を守り、ずれの合計が最も小さい組み合わせ */
export function along(path, places) {
  const { kx, xy } = flat(path)
  let cost = xy.map(() => 0)
  const from = places.map(p => {
    let best = 0
    const back = []
    cost = cost.map((c, i) => { if (c < cost[best]) best = i; back.push(best); return cost[best] + Math.hypot(xy[i][0] - p.lon * kx, xy[i][1] - p.lat * 111320) })
    return back
  })
  let k = cost.reduce((b, c, i) => c < cost[b] ? i : b, 0)
  return places.map(() => 0).reduceRight((out, _, n) => { out[n] = k; k = from[n][k]; return out }, [])
}

/** 線のうち、別の線otherが通っていない（near mより離れている）区間。shareは全体に占める割合、atは区間の真ん中の点（長い順） */
export function misses(path, other, near = 150) {
  const { kx, xy } = flat(path), to = other.map(([lon, lat]) => [lon * kx, lat * 111320]), run = lengths(xy), found = []
  const met = xy.map(([x, y]) => to.some((q, j) => j && toSegment(to[j - 1][0] - x, to[j - 1][1] - y, q[0] - x, q[1] - y) < near))
  for (let i = 0; i < met.length; i++) {
    if (met[i]) continue
    const a = Math.max(0, i - 1)
    while (i + 1 < met.length && !met[i]) i++
    if (run[i] - run[a] > 300) found.push({ long: run[i] - run[a], at: run.findIndex(x => x >= (run[a] + run[i]) / 2) })
  }
  return { share: found.reduce((t, x) => t + x.long, 0) / (run.at(-1) || 1), at: found.sort((a, b) => b.long - a.long).map(x => x.at) }
}

/** Googleマップへ渡す経由地。寄る場所の間に、線の上の点を足して、別の道を選ばせない。
 * stops は [{ place, stay }]。止まらない場所は、線の上の点にする。
 * keep は steer で確かめた点の番号。残りの枠は線の曲がり角で埋める（全部で9つまで）。
 * steerの見込みが0%でも、点が4つだけだと本物のGoogleマップは別の大通りを選んだ */
export function guide(path, stops, mode, keep) {
  if (path.length <= stops.length + 2) return stops.map(x => x.place) // 道の線を引けなかった時
  const marks = [{ i: 0 }, ...along(path, stops.map(x => x.place)).map((i, n) => ({ i, stop: stops[n] })), { i: path.length - 1 }]
  if (keep) marks.splice(1, marks.length - 2, ...[...marks.slice(1, -1), ...keep.map(i => ({ i }))].sort((a, b) => a.i - b.i))
  corners(path, marks, mode, 11 - marks.length) // 両端を除いて9つまで
  return marks.slice(1, -1).map(({ i, stop }) => stop?.stay ? stop.place : { lat: +path[i][1].toFixed(6), lon: +path[i][0].toFixed(6) })
}
function corners(path, marks, mode, left) {
  const { xy } = flat(path), run = lengths(xy), known = new Map(), far = mode === 'walk' || mode === 'bicycle' ? 80 : 200
  // Uターンや行き止まりで往復が重なる所は、点を置いても道が決まらないので使わない
  const doubled = i => {
    if (!known.has(i)) known.set(i, xy.some(([x, y], j) => j && (run[j] < run[i] - 150 || run[j - 1] > run[i] + 150) &&
      toSegment(xy[j - 1][0] - xy[i][0], xy[j - 1][1] - xy[i][1], x - xy[i][0], y - xy[i][1]) < 60))
    return known.get(i)
  }
  for (; left > 0; left--) {
    let top = { off: far }
    for (let m = 1; m < marks.length; m++) {
      const a = marks[m - 1].i, b = marks[m].i, [ax, ay] = xy[a]
      for (let i = a + 1; i < b; i++) {
        const off = toSegment(ax - xy[i][0], ay - xy[i][1], xy[b][0] - xy[i][0], xy[b][1] - xy[i][1])
        if (off > top.off && !doubled(i)) top = { off, i, m, b }
      }
    }
    if (!top.i) break
    // 交差点の真上だと向きがあいまいなので、曲がった先へ少し進めた所にする
    let i = top.i, gone = 0
    while (i + 1 < top.b && gone < far / 2) gone += between(xy, i, ++i)
    marks.splice(top.m, 0, { i: i < top.b && !doubled(i) ? i : top.i })
  }
}

/** 丸の中を一周する輪の上に、出発地から順に点を並べる。tiltは輪の向き、sizeは輪の大きさ（1を超えると丸いっぱいにふくらむ）。
 * 輪の近くにある寄り道の場所を2つまで入れ、残りは道だけを決める点 { lat, lon } にする。takenはなるべく使わない場所 */
export function around(o, { center: c, radius }, places, tilt, size, taken = []) {
  const ky = 111320 / radius, kx = ky * Math.cos(c.lat * Math.PI / 180), full = 2 * Math.PI
  const xy = p => [(p.lon - c.lon) * kx, (p.lat - c.lat) * ky], [ox, oy] = xy(o)
  const start = Math.hypot(ox, oy) > .35 ? Math.atan2(oy, ox) : tilt // 出発地が真ん中に近ければ、どの向きからでも始められる
  const wide = t => Math.min(.97, size / Math.hypot(Math.cos(t + start - tilt), Math.sin(t + start - tilt) / .6))
  const near = places.map(place => {
    const [x, y] = xy(place), t = ((Math.atan2(y, x) - start) % full + full) % full
    return { place, t, off: Math.abs(Math.hypot(x, y) - wide(t)) }
  }).filter(p => p.t > .5 && p.t < full - .5).sort((a, b) => taken.includes(a.place) - taken.includes(b.place) || a.off - b.off)
  const stops = near.slice(0, 1)
  for (const p of near.slice(1)) if (stops.length < 2 && p.off < .3 && !taken.includes(p.place) && Math.abs(p.t - stops[0].t) > 1) stops.push(p)
  const fill = [.7, 1.7, 2.7, 3.6, 4.6, 5.6].filter(t => stops.every(s => Math.abs(s.t - t) > .5))
    .map(t => ({ t, lat: c.lat + wide(t) * Math.sin(t + start) / ky, lon: c.lon + wide(t) * Math.cos(t + start) / kx }))
  return [...stops, ...fill].sort((a, b) => a.t - b.t).map(({ place, lat, lon }) => place ? { place } : { lat, lon })
}

/** 出発地から到着地まで、丸の中でふくらんで進む線の上に、順に点を並べる。sizeは0でまっすぐ、1で丸のふちまでふくらむ。
 * lean＝ふくらむ向き（度）。0は丸の真ん中の側、180はその反対側。返すものはaroundと同じ。その向きに広さがない時は空 */
export function across(o, dest, { center: c, radius }, places, lean, size, taken = []) {
  const ky = 111320 / radius, kx = ky * Math.cos(c.lat * Math.PI / 180), EDGE = .95
  const xy = p => [(p.lon - c.lon) * kx, (p.lat - c.lat) * ky], a = xy(o), b = xy(dest), dot = (p, q) => p[0] * q[0] + p[1] * q[1]
  const go = [b[0] - a[0], b[1] - a[1]], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  // 進む向きの真横のうち、真ん中に近い側。出発地と到着地がほぼ同じ所なら、真ん中の向き
  const side = Math.hypot(...go) > .15 ? [-go[1], go[0]] : Math.hypot(...mid) > .05 ? mid : [0, 1]
  const turn = Math.atan2(side[1], side[0]) + (dot(side, mid) > 0 ? Math.PI : 0) + lean * Math.PI / 180
  const up = [Math.cos(turn), Math.sin(turn)], room = Math.sqrt(Math.max(0, EDGE ** 2 - dot(mid, mid) + dot(mid, up) ** 2)) - dot(mid, up)
  if (room < .4) return []
  // 2か所が近いほど、行きと帰りの間が空くように、輪の形へ近づける
  const high = size * room, along = dot(go, [-up[1], up[0]]), wide = Math.max(0, .4 * high - Math.abs(along) / 2) * (along < 0 ? -1 : 1), flat = Math.min(1, Math.abs(along) / (.8 * high))
  const on = f => {
    const s = Math.sin(Math.PI * f), h = high * (flat * s + (1 - flat) * s * s), w = -wide * Math.sin(2 * Math.PI * f)
    const p = [a[0] + go[0] * f + up[0] * h - up[1] * w, a[1] + go[1] * f + up[1] * h + up[0] * w], r = Math.hypot(...p)
    return r > EDGE ? p.map(v => v * EDGE / r) : p
  }
  const line = Array.from({ length: 41 }, (_, i) => on(i / 40))
  const near = places.map(place => {
    const [x, y] = xy(place), gaps = line.map(p => Math.hypot(p[0] - x, p[1] - y)), off = Math.min(...gaps)
    return { place, f: gaps.indexOf(off) / 40, off }
  }).filter(p => p.f > .1 && p.f < .9).sort((p, q) => taken.includes(p.place) - taken.includes(q.place) || p.off - q.off)
  const stops = near.slice(0, 1)
  for (const p of near.slice(1)) if (stops.length < 2 && p.off < .15 && !taken.includes(p.place) && Math.abs(p.f - stops[0].f) > .25) stops.push(p)
  if (!stops.length) return []
  const fill = [.17, .34, .5, .66, .83].filter(f => stops.every(p => Math.abs(p.f - f) > .1)).map(f => { const [x, y] = on(f); return { f, lat: c.lat + y / ky, lon: c.lon + x / kx } })
  return [...stops, ...fill].sort((p, q) => p.f - q.f).map(({ place, lat, lon }) => place ? { place } : { lat, lon })
}

/** 脇道に入って同じ所へ戻るだけの部分を、線から取り除く。寄る場所の600m以内へ行くための往復は残す */
export function tidy(path, stops) {
  if (path.length < 3) return path
  const pts = []
  for (let i = 1; i < path.length; i++) { // 点の間をそろえて、途中で戻っている所も見つける
    const [a, b] = [path[i - 1], path[i]], n = Math.ceil(distance({ lon: a[0], lat: a[1] }, { lon: b[0], lat: b[1] }) / 40) || 1
    for (let m = 0; m < n; m++) pts.push([a[0] + (b[0] - a[0]) * m / n, a[1] + (b[1] - a[1]) * m / n])
  }
  pts.push(path.at(-1))
  const { kx, xy } = flat(pts), run = lengths(xy), all = run.at(-1), area = [0], [x0, y0] = xy[0], out = []
  const cross = (i, j) => ((xy[i][0] - x0) * (xy[j][1] - y0) - (xy[j][0] - x0) * (xy[i][1] - y0)) / 2
  for (let i = 1; i < xy.length; i++) area.push(area[i - 1] + cross(i - 1, i))
  const nearest = (list, p) => Math.min(...list.map(([x, y]) => Math.hypot(x - p.lon * kx, y - p.lat * 111320)))
  for (let i = 0; i < xy.length; i++) {
    out.push(pts[i])
    let back = 0
    for (let j = i + 8; j < xy.length && run[j] - run[i] < all * .3; j++) {
      const long = run[j] - run[i]
      // 長さのわりに囲む広さがほとんどなければ、同じ道の往復
      if (long > 300 && between(xy, i, j) < 70 && Math.abs(area[j] - area[i] + cross(j, i)) / (long / 2) < 90) back = j
    }
    if (back && stops.every(p => nearest(xy.slice(i, back), p) > 600 || nearest([...xy.slice(0, i + 1), ...xy.slice(back)], p) < 600)) i = back
  }
  return out
}
export const long = path => path.length ? lengths(flat(path).xy).at(-1) : 0
/** 線全体の時間を、寄る場所までの区間に割り振る */
export function split(path, stops, time) {
  const run = lengths(flat(path).xy), cut = [0, ...along(path, stops).map(i => run[i]), run.at(-1)].map(x => x / (run.at(-1) || 1) * time)
  return cut.slice(1).map((x, i) => x - cut[i])
}

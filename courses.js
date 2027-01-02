// 候補の場所から、同じ道をなるべく戻らないコースを選ぶ。
import { plans, shortlist, retrace, along, misses, around, across, spread, estimate, tidy, long, split, distance, closed, coffee, coffeeBreak, opens, MAX_RIDE_POINTS } from './planner.js?v=8a5a396f63'
import { timeTable, travel, line, drive, mustAvoid, noHighway, Trouble } from './services.js?v=8a5a396f63'

const FEW = 0.2, MANY = 0.35 // 同じ道を通る割合。FEWまでなら気にせず、MANYを超えたら他にない時だけ出す

export const SAME = 0.08 // Googleマップで違う道になりそうな割合の上限。超えるコースは、ほかにない時だけ断り書き付きで出す

/** Googleマップでも同じ道になるよう、経由地に足す点（線の何番目か）を決める。
 * 道の選び方が違う相手に経由地だけを渡して引かせ、線から外れた所に点を足す。経路のサービスは1回10地点まで */
export async function steer(path, stops, mode, avoid, round = false) {
  if (path.length <= stops.length + 2) return {}
  const at = along(path, stops.map(x => x.place)), keep = [], near = mode === 'car' || mode === 'motorcycle' ? 150 : 80
  avoid = mustAvoid(mode, avoid, { lon: path[0][0], lat: path[0][1] })
  // 本物のGoogleマップは、バイクでも車の早い道に近い選び方をした。自転車は徒歩の案内になる
  const rivals = { car: [['car', true]], motorcycle: [['car', false], ['car', true]], bicycle: [['walk', false]], walk: [['walk', true]] }[mode]
  // 一周するコースは、Googleマップで開く乗りもの（バイクは車、自転車は徒歩）の道で引いてあるので、それと比べる
  if (round && mode !== 'bicycle' && mode !== 'walk') rivals.splice(0, 2, ['car', false])
  let miss = 1
  try {
    for (;;) {
      const points = [0, ...[...at, ...keep].sort((a, b) => a - b), path.length - 1].map(i => ({ lon: path[i][0], lat: path[i][1] }))
      const found = []
      for (const [as, shortest] of rivals) {
        const other = await line(points, as, avoid, shortest)
        found.push(other.length ? misses(path, other, near) : { share: 1, at: [] })
      }
      miss = Math.max(...found.map(x => x.share))
      const more = [...new Set(found.flatMap(x => x.at))].filter(i => !keep.includes(i)).slice(0, 8 - at.length - keep.length)
      if (!more.length) return { keep, miss }
      keep.push(...more)
    }
  } catch { return keep.length ? { keep, miss } : {} } // 確かめられない時は、曲がり角を渡す（guide）
}

const FULL = 0.85 // 選んだ時間のこれ以上を使えば、足りているとみなす

/** 一周するコースを引く時の乗りもの。Googleマップで開くものに合わせる */
/** タイのバイクは、車の道で引くと高速が混ざるので、高速に入れない原付の道のまま引く */
const opened = (mode, o) => noHighway(mode, o) ? mode : ({ motorcycle: 'car', bicycle: 'walk' })[mode] ?? mode
/** 点を足しても別の道を選ばれる時は、選ばれる方の道にコースを引き直す */
async function settle(c, o, dest, mode, avoid) {
  if (!(c.miss > SAME) || !c.keep) return c
  const at = along(c.path, c.stops.map(x => x.place)), all = [...at, ...c.keep].sort((a, b) => a - b), points = all.map(i => ({ lon: c.path[i][0], lat: c.path[i][1] }))
  const path = await line([o, ...points, dest], opened(mode, o), mustAvoid(mode, avoid, o)).catch(() => [])
  const more = path.length ? long(path) / long(c.path) : 0, again = path.length ? retrace(path) : 1
  if (!more || again > FEW || c.used * more > 1.1) return c
  const legs = split(path, c.stops.map(x => x.place), c.used * more * c.budget), on = along(path, points)
  return { ...c, path, again, used: c.used * more, keep: on.filter((_, n) => !at.includes(all[n])), miss: 0, stops: c.stops.map((x, i) => ({ ...x, travel: legs[i] })), finalTravel: legs.at(-1) }
}

/** 寄れる場所をつなぐだけでは時間が余る時に、丸の中を大きく一周するコースを作る。輪の大きさを変えて、時間に合わせる。
 * 別のところへ行く時（straight＝まっすぐ行く時間）は、丸の中を回り込んで到着地へ向かう */
async function* rounds(places, { o, dest, mode, avoid, area, budget, turn, cup, until, straight = 0 }) {
  const taken = [], base = Math.min(.9, straight / budget)
  const ways = straight ? [0, 180, 30, -30, 60, -60].map(lean => lean + (turn && turn / 3 - 30)) : [0, 60, 120, 30, 90, 150]
  const shape = (way, size) => straight ? across(o, dest, area, places, way, size, taken) : around(o, area, places, (way + turn) * Math.PI / 180, size, taken)
  const guess = seq => seq.map(p => p.place ?? p).concat(dest).reduce(([t, a], b) => [t + estimate(a, b, mode), b], [0, o])[0]
  let size = 1
  for (const way of ways) {
    let best
    if (straight) size = [1, .8, .6, .45, .3, .2].find(x => { const seq = shape(way, x); return seq.length && guess(seq) < budget }) ?? .1 // 道を調べる前に、だいたいの大きさを決める
    for (let n = 0; n < 4; n++) {
      if (Date.now() > until) return // 待たせすぎない
      const seq = shape(way, size), stops = seq.filter(p => p.place).map(p => p.place)
      if (!stops.length) break
      const mid = cup([o, ...seq.map(p => p.place ?? p), dest])
      if (mid) { seq.splice(mid.i - 1, 0, { place: mid.place, stop: true }); stops.splice(0, stops.length, ...seq.filter(p => p.place).map(p => p.place)) }
      const { path: raw, time } = await drive([o, ...seq.map(p => p.place ? { ...p.place, thru: !p.stop } : { ...p, thru: true }), dest], opened(mode, o), mustAvoid(mode, avoid, o), false, true)
      if (!raw.length) break
      const path = tidy(raw, stops), real = mode === 'bicycle' ? long(path) / (14 / 3.6) : time * long(path) / long(raw), used = real / budget, off = x => Math.abs(x.used - .97)
      const made = { path, stops, time: real, used, mid }
      if (used <= 1.05 && (!best || off(made) < off(best))) best = made
      if (used > .9 && used <= 1.03) break
      const next = Math.min(1.7, Math.max(straight ? .05 : .2, size * Math.min(1.6, (.97 - base) / Math.max(.05, used - base))))
      if (next === size) break
      size = next
    }
    if (!best) continue
    taken.push(...best.stops); cup.used(best.mid)
    const legs = split(best.path, best.stops, best.time), again = retrace(best.path)
    yield { stops: best.stops.map((place, i) => ({ place, travel: legs[i], stay: place === best.mid?.place ? best.mid.stay : 0 })), finalTravel: legs.at(-1), used: best.used, budget, path: best.path, again, rank: again, round: true }
  }
}

/** paceは、目安の時間に対する本当の時間の割合（高速を使う遠出では小さい）。tellには、どこまで進んだかを0〜1で知らせる。cafesがあれば、各コースの途中に1軒ずつ入れ、そこで休む時間を先に取っておく */
export async function courses(places, { o, dest, mode, ride, avoid, detour, now, area, count, turn = 0, pace = 1, cafes = [], tell = () => {} }) {
  const stay = coffeeBreak(detour), cups = []
  cafes = cafes.filter(p => [.2, .35, .5, .65, .8].some(x => opens(p, new Date(+now + x * detour * 1000), stay)))
  const pause = cafes.length ? stay : 0
  const cup = (points, stays) => { const c = pause && coffee(points, cafes, { mode, now, rest: stay, stays, taken: cups }); return c ? { ...c, stay } : null }
  cup.used = c => { if (c) cups.push(c.place) }
  const loop = area && distance(o, dest) < 50, ring = ride && loop, turnable = area && (ride || mode === 'walk'), began = Date.now()
  // 経路のサービスは1回10地点までなので、候補を8か所ずつ3組に分ける
  let pool = places, direct
  const same = c => !(c.miss > SAME), fair = c => c.used > .7, full = c => same(c) && c.used > FULL, list = []
  /** 丸の中を大きく回るコースを、足りない分だけ足す */
  const lap = async () => {
    try {
      tell(.3 + .7 * list.filter(full).length / count)
      for await (const c of rounds(places, { o, dest, mode, avoid, area, budget: direct + detour - pause, turn, cup, until: began + (loop ? 45000 : 25000), straight: loop ? 0 : direct })) {
        if (c.again > (loop ? MANY : FEW) || list.some(x => full(x) && misses(c.path, x.path).share < .2)) continue // 出すコースと似すぎ
        list.push(await settle({ ...c, ...await steer(c.path, c.stops, mode, avoid, true) }, o, dest, mode, avoid))
        if (list.filter(full).length >= count) break
        tell(.3 + .7 * list.filter(full).length / count)
      }
    } catch (e) { if (!loop) return; if (!list.length) throw e }
  }
  const sweep = turnable && ride && !loop // 別のところへ走りに行く時は、行き来するより、先に丸の中を広く回る道を探す
  if (sweep) {
    direct = await travel(o, dest, mode, avoid)
    if (!Number.isFinite(direct)) direct = undefined
    else if (detour > .2 * (direct + detour)) await lap() // まっすぐ行くだけでほとんど終わる時は、ふくらむ余裕がない
    list.sort((a, b) => spread(b.path) - spread(a.path)) // 広く回るものから出す
    if (list.filter(full).length >= count) return { direct, list: list.filter(full).slice(0, count) }
    pool = places.filter(p => !list.some(c => c.stops.some(x => x.place === p)))
  }
  const made = [], good = () => made.filter(c => c.rank <= FEW)
  const enough = () => good().length >= count || made.length >= count * 3 // 待たせすぎない
  for (let i = 0; i < (ring ? 1 : 3) && !enough(); i++) {
    const set = shortlist(pool, o, dest, { mode, ride, detour: detour / pace, ...(area && { reach: area.share ?? .9, spread: true }) })
    if (!set.length) break
    pool = pool.filter(p => !set.includes(p))
    const times = await timeTable([o, dest, ...set], mode, avoid).catch(e => { if (made.length || list.length) return null; throw e })
    if (!times) break
    // 表では空なのに、道を引くとつながることがある
    direct ??= Number.isFinite(times[0][1]) ? times[0][1] : await travel(o, dest, mode, avoid)
    if (!Number.isFinite(direct)) throw new Trouble('到着地までの道が見つかりませんでした。移動手段か到着地を変えてお試しください。')
    // 本当の道を引いてみて、どれくらい戻るかを測る
    for (const c of plans(set, times, { ride, now, budget: direct + detour - pause * 1.2, gap: mode === 'walk' || area ? 150 : 500, most: MAX_RIDE_POINTS - !!pause })) { // 経路のサービスに一度に渡せる数を超えないよう、カフェの分を空けておく。時間も、カフェまでの遠回りの分を少し多めに空ける
      if (enough()) break
      tell(.3 * Math.min(1, Math.max(good().length / count, made.length / (count * 3))))
      let points = [o, ...c.stops.map(x => x.place), dest], path = []
      const mid = cup(points, c.stops.map(x => x.stay))
      if (mid) {
        const stops = c.stops.toSpliced(mid.i - 1, 0, { place: mid.place, stay }), via = stops.map(x => x.place)
        const way = await drive([o, ...via, dest], mode, avoid).catch(() => ({ path: [] })), legs = way.path.length ? split(way.path, via, way.time) : []
        // カフェに寄ると次の場所が閉まるなら、寄らない
        if (legs.length && !closed(via, legs, stops.map(x => x.stay), now)) { c.stops = stops.map((x, i) => ({ ...x, travel: legs[i] })); c.finalTravel = legs.at(-1); path = way.path; points = [o, ...via, dest]; cup.used(mid) }
      }
      if (!path.length) path = await line(points, mode, avoid).catch(() => [])
      if (!path.length && noHighway(mode, o)) continue // 高速を通らないと確かめられないコースは出さない
      const again = path.length ? retrace(path) : FEW
      // 時間がだいぶ余るコースは後回し
      const used = c.stops.reduce((t, x) => t + x.travel + x.stay, c.finalTravel) / (direct + detour), short = used < .8
      made.push({ ...c, used, path: path.length ? path : points.map(p => [p.lon, p.lat]), again, rank: Math.max(again, FEW) + (short ? 1 - used : 0) })
    }
  }
  made.sort((a, b) => a.rank - b.rank)
  const fine = made.filter(c => c.again <= MANY)
  // 良い順に、Googleマップでも同じ道になるかを確かめ、なるものだけを出す
  for (const c of (fine.length ? fine : made.slice(0, 1)).slice(0, count * 2)) {
    tell(.3 + (ring ? .2 : .7) * Math.min(1, list.filter(same).length / count))
    list.push({ ...c, ...await steer(c.path, c.stops, mode, avoid) })
    if (list.filter(same).length >= count) break
  }
  // 徒歩は、寄れる場所が少ない辺りでも、近所を一周するコースで補う
  if (turnable && !sweep && list.filter(full).length < count) await lap()
  // 同じ道になっても時間がまるで足りないなら、時間の合う中で一番近いものを1つだけ（画面で断る）
  const ok = list.filter(c => same(c) && fair(c)).sort((a, b) => full(b) - full(a)).slice(0, count), rest = list.filter(fair)
  return { direct, list: ok.length ? ok : (rest.length ? rest : list).sort((a, b) => (a.miss ?? 0) - (b.miss ?? 0)).slice(0, 1) }
}

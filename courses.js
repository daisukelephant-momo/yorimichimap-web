// 候補の場所から、同じ道をなるべく戻らないコースを選ぶ。
import { plans, shortlist, retrace, along, misses } from './planner.js'
import { timeTable, travel, line, mustAvoid, Trouble } from './services.js'

const FEW = 0.2, MANY = 0.35 // 同じ道を通る割合。FEWまでなら気にせず、MANYを超えたら他にない時だけ出す

export const SAME = 0.08 // Googleマップで違う道になりそうな割合の上限。超えるコースは、ほかにない時だけ断り書き付きで出す

/** Googleマップでも同じ道になるよう、経由地に足す点（線の何番目か）を決める。
 * 道の選び方が違う相手に経由地だけを渡して引かせ、線から外れた所に点を足す。経路のサービスは1回10地点まで */
export async function steer(path, stops, mode, avoid) {
  if (path.length <= stops.length + 2) return {}
  const at = along(path, stops.map(x => x.place)), keep = [], near = mode === 'car' || mode === 'motorcycle' ? 150 : 80
  avoid = mustAvoid(mode, avoid, { lon: path[0][0], lat: path[0][1] })
  // 本物のGoogleマップは、バイクでも車の早い道に近い選び方をした。自転車は徒歩の案内になる
  const rivals = { car: [['car', true]], motorcycle: [['car', false], ['car', true]], bicycle: [['walk', false]], walk: [['walk', true]] }[mode]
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

export async function courses(places, { o, dest, mode, ride, avoid, detour, now, area, count }) {
  // 経路のサービスは1回10地点までなので、候補を8か所ずつ3組に分ける
  let pool = places, direct
  const made = [], good = () => made.filter(c => c.rank <= FEW)
  const enough = () => good().length >= count || made.length >= count * 3 // 待たせすぎない
  for (let i = 0; i < 3 && !enough(); i++) {
    const set = shortlist(pool, o, dest, { mode, ride, detour, ...(area && { reach: .9, spread: true }) })
    if (!set.length) break
    pool = pool.filter(p => !set.includes(p))
    const times = await timeTable([o, dest, ...set], mode, avoid).catch(e => { if (made.length) return null; throw e })
    if (!times) break
    // 表では空なのに、道を引くとつながることがある
    direct ??= Number.isFinite(times[0][1]) ? times[0][1] : await travel(o, dest, mode, avoid)
    if (!Number.isFinite(direct)) throw new Trouble('行き先までの道が見つかりませんでした。移動手段か行き先を変えてお試しください。')
    // 本当の道を引いてみて、どれくらい戻るかを測る
    for (const c of plans(set, times, { ride, now, budget: direct + detour, gap: mode === 'walk' || area ? 150 : 500 })) {
      if (enough()) break
      const points = [o, ...c.stops.map(x => x.place), dest]
      const path = await line(points, mode, avoid).catch(() => [])
      const again = path.length ? retrace(path) : FEW
      // 時間がだいぶ余るコースは後回し
      const used = c.stops.reduce((t, x) => t + x.travel + x.stay, c.finalTravel) / (direct + detour), short = used < .8
      made.push({ ...c, used, path: path.length ? path : points.map(p => [p.lon, p.lat]), again, rank: Math.max(again, FEW) + (short ? 1 - used : 0) })
    }
  }
  made.sort((a, b) => a.rank - b.rank)
  const fine = made.filter(c => c.again <= MANY), list = []
  // 良い順に、Googleマップでも同じ道になるかを確かめ、なるものだけを出す
  const same = c => !(c.miss > SAME), long = c => c.used > .7
  for (const c of (fine.length ? fine : made.slice(0, 1)).slice(0, count * 2)) {
    list.push({ ...c, ...await steer(c.path, c.stops, mode, avoid) })
    if (list.filter(same).length >= count) break
  }
  // 同じ道になっても時間がまるで足りないなら、時間の合う中で一番近いものを1つだけ（画面で断る）
  const ok = list.filter(c => same(c) && long(c)), rest = list.filter(long)
  return { direct, list: ok.length ? ok : (rest.length ? rest : list).sort((a, b) => (a.miss ?? 0) - (b.miss ?? 0)).slice(0, 1) }
}

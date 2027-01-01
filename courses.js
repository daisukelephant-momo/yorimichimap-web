// 候補の場所から、同じ道をなるべく戻らないコースを選ぶ。
import { plans, shortlist, retrace } from './planner.js'
import { timeTable, travel, line, Trouble } from './services.js'

const FEW = 0.2, MANY = 0.35 // 同じ道を通る割合。FEWまでなら気にせず、MANYを超えたら他にない時だけ出す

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
  const best = made.sort((a, b) => a.rank - b.rank).slice(0, count)
  const fine = best.filter(c => c.again <= MANY)
  return { direct, list: fine.length ? fine : best.slice(0, 1) }
}

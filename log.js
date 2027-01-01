// 行ったコースとお気に入りの一覧。このスマホの中だけに残す
const MAX = 50 // お気に入り以外を残す数
const point = p => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`
const spot = ({ name, local, id, group, lat, lon }) => ({ name, local, id, group, lat, lon })

/** 残す形にする。出発した場所に戻るコースでは、自宅などの場所を残さないようdestを入れない。自分で選んだ出発地（from）は残す */
export const record = ({ mode, avoid, loop, from, stops, dest, time, way }) =>
  ({ mode, avoid, loop: !!loop, time, stops: stops.map(x => spot(x.place ?? x)), dest: loop ? null : spot(dest), from: from ? spot(from) : null, ...(way?.length && { way: way.map(({ lat, lon }) => ({ lat, lon })) }) })
export const same = (a, b) => key(a) === key(b)
const key = r => [r.mode, ...r.stops.map(point), r.dest ? point(r.dest) : '', ...(r.way ?? []).map(point)].join()

/** 1件を足すか書き換える。行ってもいない（at）、お気に入りでもない（fav）ものは残さない */
export function put(list, r, change) {
  const old = list.find(x => same(x, r)), item = { ...old, ...r, ...change }
  const all = [...(item.at || item.fav ? [item] : []), ...list.filter(x => x !== old)].sort((a, b) => (b.at ?? 0) - (a.at ?? 0))
  let n = 0
  return all.filter(x => x.fav || ++n <= MAX)
}

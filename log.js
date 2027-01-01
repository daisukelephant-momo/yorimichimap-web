// 作ったコースとお気に入りの一覧（履歴）。このスマホの中だけに残す
const MAX = 50 // お気に入り以外を残す数
const point = p => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`
const spot = ({ name, local, id, group, lat, lon }) => ({ name, local, id, group, lat, lon })

/** 残す形にする。出発した場所に戻るコースでは、自宅などの場所を残さないようdestを入れない。自分で選んだ出発地（from）は残す */
export const record = ({ mode, avoid, loop, from, stops, dest, time, way, shape }) =>
  ({ mode, avoid, loop: !!loop, time, stops: stops.map(x => spot(x.place ?? x)), dest: loop ? null : spot(dest), from: from ? spot(from) : null, ...(way?.length && { way: way.map(({ lat, lon }) => ({ lat, lon })) }), ...(shape && { shape }) })
/** 最後に作ったか、行った時 */
export const when = r => Math.max(r.at ?? 0, r.made ?? 0)
export const same = (a, b) => key(a) === key(b)
const key = r => [r.mode, ...r.stops.map(point), r.dest ? point(r.dest) : '', ...(r.way ?? []).map(point)].join()

/** 小さな絵にする道の形。0〜100の枠に縮めた形だけで、どこかは分からない（自宅などの場所を残さない） */
export function shape(path, stops) {
  const all = [...path, ...stops], k = Math.cos(all[0][1] * Math.PI / 180), xs = all.map(p => p[0] * k), ys = all.map(p => -p[1])
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, size = Math.max(w, h) || 1
  const put = ([lon, lat]) => [Math.round((lon * k - x0 + (size - w) / 2) / size * 100), Math.round((-lat - y0 + (size - h) / 2) / size * 100)]
  const step = Math.max(1, path.length / 80)
  return { line: path.filter((_, i) => i === path.length - 1 || Math.floor(i / step) !== Math.floor((i - 1) / step)).map(put), dots: stops.map(put) }
}

/** 1件を足すか書き換える。作っても（made）行っても（at）いない、お気に入りでもない（fav）ものは残さない */
export function put(list, r, change) {
  const old = list.find(x => same(x, r)), item = { ...old, ...r, ...change }
  const all = [...(item.made || item.at || item.fav ? [item] : []), ...list.filter(x => x !== old)].sort((a, b) => when(b) - when(a))
  let n = 0
  return all.filter(x => x.fav || ++n <= MAX)
}

// 無料の公開サービスとのやり取り。どれも登録・鍵なしで、好意で動いているので回数を抑える。
import { distance, interleave } from './planner.js'

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
const VALHALLA = 'https://valhalla1.openstreetmap.de/'
export class Trouble extends Error {}

async function getJSON(url, options = {}, seconds = 25) {
  try {
    const r = await fetch(url, { ...options, signal: AbortSignal.timeout(seconds * 1000) })
    if (r.ok) return await r.json()
    if (r.status === 400) return null // 道がつながらないなど
  } catch { /* 下でまとめて伝える */ }
  throw new Trouble('地図の無料サービスが混み合っています。少し待ってから、もう一度お試しください。')
}

/** ひらがなで打っている途中や、中点・空白の違いでも一致させる */
export const plain = s => s.normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96)).replace(/[\s・･\-]/g, '')

export const nameOf = t => (t['name:ja'] || t['name:en'] || t.name || '').split(';')[0].trim()

/** 行き先を名前で探す。日本語名に強い方、だめなら広く拾う方 */
export async function search(text, near) {
  // タイのお寺は「ワット・○○」で登録されていて、続けて書くと見つからない
  if (near?.lon < 110) text = text.replace(/^ワット(?=[ァ-ヶ])/, 'ワット ')
  const box = near ? `&viewbox=${near.lon - 1},${near.lat + 1},${near.lon + 1},${near.lat - 1}` : ''
  const a = await getJSON(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=ja,en&q=${encodeURIComponent(text)}${box}`)
  if (a?.length) return a.map(x => ({ name: x.name || x.display_name.split(',')[0], address: x.display_name, lat: +x.lat, lon: +x.lon }))
  return suggest(text, near)
}

/** 途中まで打った文字でも探せる方。日本の外では、読めるように英語の名前で受け取る */
export async function suggest(text, near) {
  const b = await getJSON(`https://photon.komoot.io/api/?limit=6&q=${encodeURIComponent(text)}${near ? `&lat=${near.lat}&lon=${near.lon}` : ''}${near?.lon < 122 ? '&lang=en' : ''}`)
  return (b?.features ?? []).map(({ properties: p, geometry: g }) => ({
    name: p.name || p.street || text, address: [p.district, p.city, p.state, p.country].filter(Boolean).join('、'),
    lat: g.coordinates[1], lon: g.coordinates[0],
  }))
}

// [種類の見出し, 条件]
const KINDS = {
  water: ['[natural=beach][name]', '[waterway=waterfall][name]', '[natural=water][name][wikidata]', '[amenity=ferry_terminal][name]', '[leisure=marina][name]'],
  view: ['[tourism=viewpoint][name]', '[leisure~"^(park|garden|nature_reserve)$"][name][wikidata]', '[natural=peak][name][wikidata]'],
  town: ['[amenity=place_of_worship][name][wikidata]', '[amenity=marketplace][name]', '[historic][name][wikidata]', '[tourism=attraction][name][wikidata]'],
  // 行き先の候補
  popular: ['[tourism~"^(attraction|museum)$"][name][wikidata]', '[amenity=place_of_worship][name][wikidata]', '[amenity=marketplace][name][wikidata]', '[shop=mall][name][wikidata]', '[leisure=park][name][wikidata]'],
}
const groupOf = t => t.amenity === 'place_of_worship' ? 'worship' : t.amenity === 'marketplace' ? 'market' : t.shop === 'mall' ? 'mall'
  : t.amenity === 'ferry_terminal' ? 'pier' : t.natural || t.waterway || (t.tourism === 'viewpoint' ? 'viewpoint' : t.leisure) || 'sight'
// 歓楽街
const SKIP = /patpong|พัฒน์พงษ์|nana plaza|soi cowboy|歌舞伎町/i
const NIGHT = /night|กลางคืน|ナイト|夜市/i

/** 有名さの目安。多くの言語で書かれ、百科事典に載っている場所ほど高い */
const fame = t => Object.keys(t).filter(k => k.startsWith('name:')).length + (t.wikidata ? 3 : 0) + (t.wikipedia ? 3 : 0)

export function toPlaces(elements) {
  const seen = new Set(), groups = {}
  const all = elements.flatMap(({ tags: t, lat, lon, center }) => {
    const name = nameOf(t ?? {})
    if (!name || SKIP.test(Object.values(t).join(' ')) || /^(private|no)$/.test(t.access) || t.disused || t.abandoned) return []
    return [{
      name, alias: [t['name:ja'], t['name:en'], t.name].join(' '), lat: lat ?? center?.lat, lon: lon ?? center?.lon, group: groupOf(t),
      // 毎回同じ顔ぶれにならないよう、少しだけ揺らす
      score: fame(t) + Math.random() * 4,
      daytime: (t.amenity === 'place_of_worship' && t.religion !== 'shinto') || !!t.historic?.match(/castle|palace/) || t.leisure === 'garden',
      weekend: /weekend|ウィークエンド/i.test(`${name} ${t['name:en'] ?? ''}`),
      night: NIGHT.test(`${t.name} ${t['name:en'] ?? ''}`),
    }]
  }).filter(p => p.lat != null).sort((a, b) => b.score - a.score)
  for (const p of all) {
    if (seen.has(p.name)) continue
    seen.add(p.name);
    (groups[p.group] ??= []).push(p)
  }
  return interleave(Object.values(groups))
}

const asked = new Map()
export async function spots(theme, center, radius) {
  // 現在地の細かいゆれで聞き直さないよう、約100m単位に丸める
  const around = `(around:${Math.round(radius)},${center.lat.toFixed(3)},${center.lon.toFixed(3)})`
  const data = `[out:json][timeout:20];(${KINDS[theme].map(k => `nwr${k}${around};`).join('')});out center tags 1500;`
  if (asked.has(data)) return toPlaces(asked.get(data))
  let error
  for (const url of OVERPASS) {
    try {
      const r = await getJSON(url, { method: 'POST', body: new URLSearchParams({ data }) })
      // 時間切れでも200で返り、remarkに理由が入る
      if (r && !(r.remark && !r.elements.length)) {
        asked.set(data, r.elements)
        return toPlaces(r.elements)
      }
    } catch (e) { error = e }
  }
  throw error ?? new Trouble('場所を調べられませんでした。少し待ってから、もう一度お試しください。')
}

function costing(mode, avoid) {
  const off = { use_highways: 0, use_tolls: 0 }
  if (mode === 'walk') return { costing: 'pedestrian' }
  if (mode === 'bicycle') return { costing: 'bicycle' }
  // 高速を使わないバイクは、原付の道の選び方にする
  if (mode === 'motorcycle' && avoid) return { costing: 'motor_scooter', costing_options: { motor_scooter: { top_speed: 60, use_tolls: 0 } } }
  const name = mode === 'car' ? 'auto' : 'motorcycle'
  return { costing: name, ...(avoid && { costing_options: { [name]: off } }) }
}
const ask = (what, body) => getJSON(`${VALHALLA}${what}?json=${encodeURIComponent(JSON.stringify(body))}`)
const at = p => ({ lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5) })

/** 全地点どうしの移動時間を1回で聞く */
export async function timeTable(points, mode, avoid) {
  const list = points.map(at)
  const r = await ask('sources_to_targets', { sources: list, targets: list, ...costing(mode, avoid) })
  if (!r) throw new Trouble('ここからの道が見つかりませんでした。移動手段か行き先を変えてお試しください。')
  const m = r.sources_to_targets
  // つながっているのに片方向だけ空で返ることがあるので、逆向きの時間で補う
  const times = m.map((row, i) => row.map((c, j) => distance(points[i], points[j]) < 50 ? 0 : c.time ?? m[j][i].time ?? Infinity))
  return Object.assign(times, { points })
}

/** 地図に引く道の線 [[lon, lat], ...] */
export async function line(points, mode, avoid) {
  const r = await ask('route', { locations: points.map(at), directions_type: 'none', ...costing(mode, avoid) })
  return (r?.trip.legs ?? []).flatMap(l => decode(l.shape))
}

export function decode(s) {
  const out = []
  let i = 0, lat = 0, lon = 0
  const next = () => {
    let shift = 0, v = 0, b
    do { b = s.charCodeAt(i++) - 63; v |= (b & 31) << shift; shift += 5 } while (b >= 32)
    return v & 1 ? ~(v >> 1) : v >> 1
  }
  while (i < s.length) { lat += next(); lon += next(); out.push([lon / 1e6, lat / 1e6]) }
  return out
}

/** Googleマップの自転車案内はタイで使えず、車の道になってしまう（おおよその枠で判定） */
export const noBikeGuide = p => p.lat > 5.5 && p.lat < 20.6 && p.lon > 97.3 && p.lon < 105.7

/** Googleマップで案内を始めるリンク。料金も鍵もいらない
 * shortcut: 経由地はアプリなら9つまで、アプリのないスマホのブラウザでは3つまで。観光で4つ寄る時に困る人が出たら減らす */
export function mapsLink(to, via, mode, avoid) {
  const p = x => `${x.lat},${x.lon}`
  if (mode === 'bicycle' && noBikeGuide(to)) mode = 'walk'
  const q = new URLSearchParams({
    api: 1, destination: p(to),
    travelmode: { car: 'driving', motorcycle: 'two-wheeler', bicycle: 'bicycling', walk: 'walking' }[mode],
  })
  if (via.length) q.set('waypoints', via.map(p).join('|'))
  if (avoid && (mode === 'car' || mode === 'motorcycle')) q.set('avoid', 'tolls,highways')
  return `https://www.google.com/maps/dir/?${q}`
}

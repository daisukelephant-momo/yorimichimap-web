// 無料の公開サービスとのやり取り。どれも登録・鍵なしで、好意で動いているので回数を抑える。
import { distance, interleave } from './planner.js?v=a0cf73e80e'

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

export const nameOf = (t, japan = false) => (t['name:ja'] || ((japan || /[ぁ-ヿ]/.test(t.name ?? '')) && t.name) || t['name:en'] || t.name || '').split(';')[0].trim()

/** 到着地を名前で探す。日本語名に強い方、だめなら広く拾う方 */
/** 日本の住所。番地まで分かる、国土地理院の検索で探す。住所らしくない言葉なら空 */
export async function address(text) {
  if (!/[都道府県市区町村郡].*([0-9０-９]|丁目|番)/.test(text)) return []
  const a = await getJSON(`https://msearch.gsi.go.jp/address-search/AddressSearch?q=${encodeURIComponent(text)}`, {}, 10).catch(() => [])
  return (a ?? []).slice(0, 5).map(x => ({ name: x.properties.title, address: '住所', lat: x.geometry.coordinates[1], lon: x.geometry.coordinates[0] }))
}
export async function search(text, near) {
  const homes = await address(text)
  if (homes.length) return homes
  // タイのお寺は「ワット・○○」で登録されていて、続けて書くと見つからない
  if (near?.lon < 110) text = text.replace(/^ワット(?=[ァ-ヶ])/, 'ワット ')
  const box = near ? `&viewbox=${near.lon - 1},${near.lat + 1},${near.lon + 1},${near.lat - 1}` : ''
  const a = await getJSON(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=ja,en&q=${encodeURIComponent(text)}${box}`)
  if (a?.length) return a.map(x => ({ name: x.name || x.display_name.split(',')[0], address: x.display_name, lat: +x.lat, lon: +x.lon, box: x.boundingbox && [2, 0, 3, 1].map(i => +x.boundingbox[i]) }))
  return suggest(text, near)
}

/** 場所の住所。［通りや町だけ, 全体］。分からなければ null */
export async function addressOf({ lat, lon }) {
  const ask = async zoom => (await getJSON(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=${zoom}&accept-language=ja,en&lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}`, {}, 10))?.address
  let a = await ask(18)
  if (a && !(a.country_code === 'jp' ? a.neighbourhood ?? a.hamlet ?? a.quarter : a.road ?? a.residential)) { // 建物の名前だけで、通りや町が付いていない
    await new Promise(ok => setTimeout(ok, 1100)) // 1秒に1回まで
    a = await ask(17).catch(() => null) ?? a
  }
  return a ? addressText(a) : null
}
export function addressText(a) {
  const town = a.city ?? a.town ?? a.village ?? a.administrative ?? a.municipality, area = a.suburb ?? a.city_district
  if (a.country_code === 'jp') {
    const block = a.neighbourhood ?? a.hamlet ?? a.quarter, spot = block && block + (a.house_number ?? '')
    return [spot ?? area ?? town ?? '', [a['ISO3166-2-lvl4'] === 'JP-13' ? '東京都' : a.province ?? a.state, a.county, town, area, spot].filter(Boolean).join('')]
  }
  const road = a.road ?? a.residential, street = road && [a.house_number, road].filter(Boolean).join(' ')
  const all = [...new Set([street, area ?? a.quarter, town ?? a.county, a.province ?? a.state].filter(Boolean))]
  return [all[0] ?? '', all.join('、')]
}

/** 途中まで打った文字でも探せる方。boxは場所の広さ［西・南・東・北］、wideは市や県など。日本の外では、読めるように英語の名前で受け取る */
export async function suggest(text, near) {
  const b = await getJSON(`https://photon.komoot.io/api/?limit=6&q=${encodeURIComponent(text)}${near ? `&lat=${near.lat}&lon=${near.lon}` : ''}${near?.lon < 122 ? '&lang=en' : ''}`)
  return (b?.features ?? []).map(({ properties: p, geometry: g }) => ({
    name: p.name || p.street || text, address: [p.district, p.city, p.state, p.country].filter(Boolean).join('、'),
    lat: g.coordinates[1], lon: g.coordinates[0], box: p.extent && [0, 3, 2, 1].map(i => p.extent[i]), wide: ['city', 'county', 'state', 'country'].includes(p.type),
  }))
}

// [種類の見出し, 条件]
const KINDS = {
  water: ['[natural=beach][name]', '[waterway=waterfall][name]', '[natural=water][name][wikidata]', '[amenity=ferry_terminal][name]', '[leisure=marina][name]'],
  view: ['[tourism=viewpoint][name]', '[leisure~"^(park|garden|nature_reserve)$"][name][wikidata]', '[natural=peak][name][wikidata]'],
  town: ['[amenity=place_of_worship][name][wikidata]', '[amenity=marketplace][name]', '[historic][name][wikidata]', '[tourism=attraction][name][wikidata]'],
  temple: ['[amenity=place_of_worship][name][wikidata]'],
  history: ['[historic~"^(castle|palace|monument|ruins|archaeological_site|fort|city_gate|temple|building)$"][name][wikidata]'],
  art: ['[tourism~"^(museum|gallery)$"][name]', '[tourism=artwork][name][wikidata]'],
  market: ['[amenity=marketplace][name]', '[shop=mall][name][wikidata]'],
  play: ['[tourism~"^(zoo|aquarium|theme_park)$"][name]', '[leisure=water_park][name]'],
  bath: ['[amenity=public_bath][name]', '[natural=hot_spring][name]', '[shop=massage][name]'],
  sights: ['[tourism~"^(attraction|museum)$"][name][wikidata]', '[amenity=place_of_worship][name][wikidata]', '[historic][name][wikidata]', '[amenity=marketplace][name][wikidata]'],
  // 飲食店を除いた人気の場所。到着地の候補にも使う
  popular: ['[tourism~"^(attraction|museum|zoo|aquarium|theme_park|viewpoint)$"][name][wikidata]', '[amenity=place_of_worship][name][wikidata]', '[amenity=marketplace][name][wikidata]', '[shop=mall][name][wikidata]', '[leisure=park][name][wikidata]'],
  // 名所のない住宅街などで「おまかせ」の時に使う、近所の立ち寄り先
  cafe: ['[amenity=cafe][name][cuisine!~"bubble_tea|ice_cream|dessert"]'],
  near: ['[leisure~"^(park|playground|nature_reserve)$"][name]', '[amenity=place_of_worship][name]', '[amenity~"^(marketplace|library|cafe)$"][name]', '[natural=water][name]', '[historic][name]', '[tourism~"^(attraction|artwork|viewpoint|museum|gallery|picnic_site)$"][name]', '[shop~"^(mall|bakery|books)$"][name]'],
}
const groupOf = t => t.amenity === 'place_of_worship' ? 'worship' : t.amenity === 'marketplace' ? 'market' : t.shop === 'mall' ? 'mall'
  : /^(cafe|library)$/.test(t.amenity) ? t.amenity : /^(bakery|books)$/.test(t.shop) ? t.shop
  : t.amenity === 'ferry_terminal' ? 'pier' : t.natural || t.waterway || (t.tourism === 'viewpoint' ? 'viewpoint' : t.leisure) || (t.amenity === 'public_bath' && 'bath') || (t.shop === 'massage' && 'massage') || 'sight'
// 歓楽街と治療院、コンビニの中のコーヒー売り場、不動産屋
const SKIP = /整骨|接骨|整体|鍼灸|patpong|พัฒน์พงษ์|nana plaza|soi cowboy|歌舞伎町|\ball caf[eé]|estate_agent/i
const NIGHT = /night|กลางคืน|ナイト|夜市/i

/** 毎日同じ営業時間なら ['8:00', '18:00']。曜日で変わるような書き方は、間違えて伝えないよう使わない */
const hoursOf = t => t.opening_hours?.trim() === '24/7' ? ['0:00', '24:00'] : t.opening_hours?.trim().match(/^(?:Mo-Su )?0?(\d+:\d\d)-0?(\d+:\d\d)$/)?.slice(1)
/** 有名さの目安。多くの言語で書かれ、百科事典に載っている場所ほど高い */
const fame = t => Object.keys(t).filter(k => k.startsWith('name:')).length + (t.wikidata ? 3 : 0) + (t.wikipedia ? 3 : 0)

/** everyなら、同じ名前の店（チェーン店）も全部残す */
export function toPlaces(elements, famousFirst = false, every = false) {
  const seen = new Set(), groups = {}
  const all = elements.flatMap(({ tags: t, lat, lon, center }) => {
    const x = lon ?? center?.lon, y = lat ?? center?.lat, name = nameOf(t ?? {}, x > 122 && y > 24)
    if (!name || SKIP.test(Object.values(t).join(' ')) || /^(private|no)$/.test(t.access) || t.disused || t.abandoned) return []
    return [{
      name, local: t.name || name, id: /^Q\d+$/.test(t.wikidata ?? '') ? t.wikidata : null, alias: [t['name:ja'], t['name:en'], t.name].join(' '), lat: lat ?? center?.lat, lon: lon ?? center?.lon, group: groupOf(t), hint: hint(t), open: hoursOf(t)?.map(x => { const [h, m] = x.split(':'); return +h + m / 60 }),
      // 毎回同じ顔ぶれにならないよう、少しだけ揺らす
      score: fame(t) + Math.random() * 4,
      daytime: (t.amenity === 'place_of_worship' && t.religion !== 'shinto') || !!t.historic?.match(/castle|palace/) || t.leisure === 'garden' || /^(museum|gallery|zoo|aquarium|theme_park)$/.test(t.tourism ?? ''),
      weekend: /weekend|ウィークエンド/i.test(`${name} ${t['name:en'] ?? ''}`),
      night: NIGHT.test(`${t.name} ${t['name:en'] ?? ''}`),
    }]
  }).filter(p => p.lat != null).sort((a, b) => b.score - a.score)
  for (const p of all) {
    if (!every && seen.has(p.name)) continue
    seen.add(p.name);
    (groups[p.group] ??= []).push(p)
  }
  // 日本語でも英字でも読めない名前は後回し
  const hard = p => !/[ぁ-ヿ一-鿿a-z]/i.test(p.name)
  const list = famousFirst ? Object.values(groups).flat().sort((a, b) => b.score - a.score) : interleave(Object.values(groups))
  return list.sort((a, b) => hard(a) - hard(b))
}

const WIKI = 'format=json&origin=*'
/** 有名な50か所を、Wikipedia（日本語と英語）の直近30日の閲覧数で並べ直す */
async function byViews(places) {
  const top = [...places].sort((a, b) => b.score - a.score).filter(p => p.id).slice(0, 50)
  if (!top.length) return places
  const r = await getJSON(`https://www.wikidata.org/w/api.php?action=wbgetentities&props=sitelinks&sitefilter=enwiki|jawiki&ids=${top.map(p => p.id).join('|')}&${WIKI}`)
  const views = {}
  await Promise.all(['ja', 'en'].map(async lang => {
    const titles = top.map(p => r?.entities?.[p.id]?.sitelinks?.[`${lang}wiki`]?.title).filter(Boolean)
    if (!titles.length) return
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&prop=pageviews&pvipdays=30&titles=${encodeURIComponent(titles.join('|'))}&${WIKI}`
    // 1回で全部は返らないので、続きを聞く
    for (let more = {}, i = 0; more && i < 6; i++) {
      const d = await getJSON(`${url}&${new URLSearchParams(more)}`)
      for (const p of Object.values(d?.query?.pages ?? {})) if (p.pageviews) views[lang + p.title] = Object.values(p.pageviews).reduce((a, b) => a + b, 0)
      more = d?.continue
    }
  }))
  const count = p => ['ja', 'en'].reduce((n, l) => n + (views[l + r?.entities?.[p.id]?.sitelinks?.[`${l}wiki`]?.title] ?? 0), 0)
  return top.map(p => ({ ...p, views: count(p) })).sort((a, b) => b.views - a.views)
}

const KIND = { worship: 'お寺・神社・教会など', market: '市場', mall: 'ショッピングモール', pier: '船着き場', viewpoint: '展望スポット', park: '公園', playground: '遊び場のある公園', cafe: 'カフェ', library: '図書館', bakery: 'パン屋さん', books: '本屋さん', garden: '庭園', nature_reserve: '自然保護区', marina: 'マリーナ', beach: 'ビーチ', waterfall: '滝', water: '池・湖', peak: '山', hot_spring: '温泉', bath: '温泉・銭湯', massage: 'マッサージ' }
const FAITH = { buddhist: '仏教のお寺', christian: 'キリスト教の教会', muslim: 'イスラム教のモスク', hindu: 'ヒンドゥー教の寺院', shinto: '神社', taoist: '道教のお寺', confucian: '孔子をまつる所', sikh: 'シク教の寺院', jewish: 'ユダヤ教の会堂' }
const SIGHT = { museum: '博物館・美術館', gallery: 'ギャラリー', attraction: '観光スポット', zoo: '動物園', aquarium: '水族館', theme_park: '遊園地', castle: 'お城', palace: '宮殿', monument: '記念碑', memorial: '記念碑', ruins: '遺跡', archaeological_site: '遺跡', statue: '像', sculpture: '彫刻', mural: '壁画' }
/** 地図のデータに書いてあることだけで作る、ひとこと。百科事典に説明がない場所で使う */
export function hint(t) {
  const names = [t.name, t['name:en'], t['name:th']].join(' ')
  const market = () => /ตลาดน้ำ|floating/i.test(names) ? '水上マーケット' : NIGHT.test(names) ? '夜に開く市場' : /ตลาดนัด/.test(names) ? '決まった日に店が並ぶ市（タラートナット）'
    : /ตลาดสด|fresh|wet market/i.test(names) ? '肉や魚、野菜などの生鮮市場' : t.building === 'roof' ? '屋根付きの市場' : '食べ物や日用品の店が集まる市場'
  const what = t.amenity === 'marketplace' ? market() : t.amenity === 'place_of_worship' ? FAITH[t.religion] : SIGHT[t.artwork_type] ?? SIGHT[t.historic] ?? SIGHT[t.tourism] ?? (t.tourism === 'artwork' ? 'アート作品' : '')
  const open = hoursOf(t), hours = open?.[1] === '24:00' && open[0] === '0:00' ? '24時間' : open?.join('〜')
  return [what || KIND[groupOf(t)], hours && `営業 ${hours}`].filter(Boolean).join(' ・ ')
}
/** 場所に短い説明と、あれば日本語の名前を付ける。取れなければ種類だけ */
export async function describe(places) {
  for (const p of places) p.about ??= p.hint || (KIND[p.group] ?? '')
  const some = places.filter(p => p.id).slice(0, 20)
  if (!some.length) return
  const r = await getJSON(`https://www.wikidata.org/w/api.php?action=wbgetentities&props=labels|descriptions|sitelinks&languages=ja&sitefilter=jawiki&ids=${some.map(p => p.id).join('|')}&${WIKI}`, {}, 8)
  const title = p => r?.entities?.[p.id]?.sitelinks?.jawiki?.title
  for (const p of some) {
    const e = r?.entities?.[p.id], label = e?.labels?.ja?.value
    if (label && !/[ぁ-ヿ一-鿿]/.test(p.name)) p.name = label
    p.about = e?.descriptions?.ja?.value || p.about
  }
  const titles = some.map(title).filter(Boolean)
  if (!titles.length) return
  const d = await getJSON(`https://ja.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&exlimit=20&titles=${encodeURIComponent(titles.join('|'))}&${WIKI}`, {}, 8)
  const text = Object.fromEntries(Object.values(d?.query?.pages ?? {}).map(x => [x.title, x.extract]))
  for (const p of some) {
    const about = brief(text[title(p)])
    if (about) { p.about = about; p.wiki = `https://ja.wikipedia.org/wiki/${encodeURIComponent(title(p))}` }
  }
}
/** 読みがなや外国語の入ったかっこを外し、最初の1〜2文だけにする */
export function brief(text = '') {
  let s = text, before
  do { before = s; s = s.replace(/[（(][^（()）]*[）)]/g, '') } while (s !== before)
  const parts = s.replace(/\s+/g, ' ').trim().match(/[^。]+。?/g) ?? []
  const out = parts[0] && (parts[0].length + (parts[1]?.length ?? 99) <= 90) ? parts[0] + parts[1] : parts[0] ?? ''
  return out.length > 110 ? `${out.slice(0, 108)}…` : out
}

const BY_FAME = new Set(['popular', 'sights', 'temple', 'history', 'art'])
const asked = new Map()
/** 選んだ種類ごとに調べ、かわるがわる並べる。人気順だけは閲覧数で並べ直し、取れなければ有名な順のまま */
export async function spots(themes, center, radius) {
  if (!themes.length) themes = ['all']
  const found = await nearby(themes, center, radius), seen = new Set()
  const lists = await Promise.all(themes.map(async (theme, i) => {
    const places = toPlaces(found[i], BY_FAME.has(theme), theme === 'cafe')
    return (theme === 'popular' ? await byViews(places).catch(() => places) : places).map(p => ({ ...p, theme }))
  }))
  // 名前違いの二重登録もあるので、百科事典の番号でも見分ける
  return interleave(lists).filter(p => p.theme === 'cafe' || ![p.local, p.id].some(k => k && seen.has(k)) && seen.add(p.local).add(p.id))
}
/** 種類ごとの結果。無料サービスに頼む回数を増やさないよう1回で聞き、間に入れた件数（count）で区切る */
async function nearby(themes, center, radius) {
  // 現在地の細かいゆれで聞き直さないよう、約100m単位に丸める
  const around = `(around:${Math.round(radius)},${[center].flat().map(p => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`).join()})` // centerが2点なら、その間の線の近く
  const data = `[out:json][timeout:20];${themes.map(theme => `(${(KINDS[theme] ?? [...KINDS.water, ...KINDS.view, ...KINDS.town]).map(k => `nwr${k}${around};`).join('')});out center tags 1500;out count;`).join('')}`
  if (asked.has(data)) return asked.get(data)
  let error
  for (const url of OVERPASS) {
    try {
      const r = await getJSON(url, { method: 'POST', body: new URLSearchParams({ data }) })
      // 時間切れでも200で返り、remarkに理由が入る
      if (r && !(r.remark && !r.elements.some(e => e.type !== 'count'))) {
        const lists = themes.map(() => [])
        let i = 0
        for (const e of r.elements) e.type === 'count' ? i++ : lists[i].push(e)
        asked.set(data, lists)
        return lists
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
// 一度に頼むと断られるので1つずつ順番に。だめなら少し待って1回だけやり直す
let queue = Promise.resolve()
const ask = (what, body) => {
  const go = () => getJSON(`${VALHALLA}${what}?json=${encodeURIComponent(JSON.stringify(body))}`)
  const mine = queue.then(() => go().catch(() => new Promise(ok => setTimeout(ok, 1500)).then(go)))
  queue = mine.catch(() => {})
  return mine
}
const at = p => ({ lat: +p.lat.toFixed(5), lon: +p.lon.toFixed(5) })

/** タイのバイクは高速道路を走れないので、選択にかかわらず使わない */
export const noHighway = (mode, p) => mode === 'motorcycle' && inThailand(p)
export const mustAvoid = (mode, avoid, p) => avoid || noHighway(mode, p)

/** 全地点どうしの移動時間を1回で聞く */
export async function timeTable(points, mode, avoid) {
  avoid = mustAvoid(mode, avoid, points[0])
  const list = points.map(at)
  const r = await ask('sources_to_targets', { sources: list, targets: list, ...costing(mode, avoid) })
  if (!r) throw new Trouble('ここからの道が見つかりませんでした。移動手段か到着地を変えてお試しください。')
  const m = r.sources_to_targets
  // つながっているのに片方向だけ空で返ることがあるので、逆向きの時間で補う
  const times = m.map((row, i) => row.map((c, j) => distance(points[i], points[j]) < 50 ? 0 : c.time ?? m[j][i].time ?? Infinity))
  return Object.assign(times, { points })
}

/** 2地点の移動時間。道がなければ Infinity */
export async function travel(from, to, mode, avoid) {
  const r = await ask('route', { locations: [from, to].map(at), directions_type: 'none', ...costing(mode, mustAvoid(mode, avoid, from)) })
  return r?.trip.summary.time ?? Infinity
}

/** ほかの道とつながっていない細い道のそばに立てた旗を、1km以内の、行ける道の上へ移す。なければ null */
export async function onRoad(from, to, mode, avoid) {
  const r = await ask('route', { locations: [at(from), { ...at(to), radius: 1000 }], directions_type: 'none', ...costing(mode, mustAvoid(mode, avoid, from)) })
  if (!r) return null
  const [lon, lat] = decode(r.trip.legs.at(-1).shape).at(-1)
  return { lat, lon, time: r.trip.summary.time }
}

/** 地図に引く道の線 [[lon, lat], ...]。shortestは、早さを気にせず一番短い道 */
export async function line(points, mode, avoid, shortest = false) {
  return (await drive(points, mode, avoid, shortest)).path
}
/** 道の線と時間。thruが付いた点は止まらずに通り、車とバイクでは細い路地ではなく大きめの道に、wideなら山道や遊歩道ではなく車も通る道に合わせる */
export async function drive(points, mode, avoid, shortest = false, wide = false) {
  avoid = mustAvoid(mode, avoid, points[0])
  const way = costing(mode, avoid), motor = mode === 'car' || mode === 'motorcycle'
  if (shortest) way.costing_options = { [way.costing]: { ...way.costing_options?.[way.costing], shortest: true } }
  const locations = points.map(p => ({ ...at(p), ...(p.thru && { type: 'through', ...((motor || wide) && { search_filter: { min_road_class: motor ? 'tertiary' : 'residential', max_road_class: 'primary' } }) }) }))
  const r = await ask('route', { locations, directions_type: 'none', ...way })
  // 避ける指定は「なるべく」でしかなく、高速や有料の道が混ざって返ることがある。走ってはいけないなら、道なしとして扱う
  if (noHighway(mode, points[0]) && (r?.trip.summary?.has_highway || r?.trip.summary?.has_toll)) return { path: [], time: 0 }
  return { path: (r?.trip.legs ?? []).flatMap(l => decode(l.shape)), time: r?.trip.summary?.time ?? 0 }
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

/** タイのおおよその枠。Googleマップのバイクの案内は、日本で使えない（2027-01の対応表） */
export const inThailand = p => p.lat > 5.5 && p.lat < 20.6 && p.lon > 97.3 && p.lon < 105.7

/** 写真と口コミはGoogleマップで見てもらう（件数や点数を取り込むのは有料） */
export const reviewLink = p => `https://www.google.com/maps/search/?${new URLSearchParams({ api: 1, query: p.local ?? p.name })}`

/** Googleマップで案内を始めるリンク。料金も鍵もいらない
 * shortcut: 経由地はアプリなら9つまで、アプリのないスマホのブラウザでは3つまで。アプリのない人が困ったら減らす */
/** Googleマップで実際に開く乗りもの。自転車はタイが対象外で、京都でも道を出せなかった（2027-01に確認）。徒歩なら同じ道で出る */
export const mapsMode = (mode, to) => mode === 'bicycle' ? 'walk' : mode === 'motorcycle' && !inThailand(to) ? 'car' : mode

/** Appleマップで案内を始めるリンク。車だけ。徒歩と自転車は、寄り道が1つでもあると道が出ない（2027-01に確認）。
 * バイクは、高速を避ける指定をしても高速の道が候補に出る。タイでは走れず事故になるので、絶対に作らない */
export function appleLink(to, via, mode, avoid, from) {
  if (mode !== 'car') return null
  const p = x => `${x.lat},${x.lon}`
  const q = new URLSearchParams({ destination: p(to), mode: 'driving' })
  if (from) q.set('source', p(from))
  for (const x of via) q.append('waypoint', p(x))
  if (mustAvoid(mode, avoid, to)) q.set('avoid', 'tolls,highways')
  return `https://maps.apple.com/directions?${q}`
}

export function mapsLink(to, via, mode, avoid, from) {
  const p = x => `${x.lat},${x.lon}`
  avoid = mustAvoid(mode, avoid, to)
  mode = mapsMode(mode, to)
  const q = new URLSearchParams({
    api: 1, destination: p(to),
    travelmode: { car: 'driving', motorcycle: 'two-wheeler', walk: 'walking' }[mode],
  })
  if (from) q.set('origin', p(from))
  if (via.length) q.set('waypoints', via.map(p).join('|'))
  if (avoid && (mode === 'car' || mode === 'motorcycle')) q.set('avoid', 'tolls,highways')
  return `https://www.google.com/maps/dir/?${q}`
}

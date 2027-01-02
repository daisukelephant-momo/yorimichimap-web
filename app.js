import { dress, drop as letGo, goal as finishLine, hop, play, rest, tally } from './jump.js?v=2e4824a095'
import { radius, buffer, estimate, distance, circle, oneWay, approach, guide, offset, hold, ringLine } from './planner.js?v=2e4824a095'
import { courses, steer, SAME } from './courses.js?v=2e4824a095'
import { pack, unpack } from './share.js?v=2e4824a095'
import { record, same, put, shape, when } from './log.js?v=2e4824a095'
import { search, suggest, address, plain, spots, describe, line, travel, onRoad, mapsLink, appleLink, mapsMode, reviewLink, mustAvoid, noHighway, Trouble, addressOf } from './services.js?v=2e4824a095'

const THEMES = { popular: '人気', sights: '観光名所', view: '眺めと自然', water: '水辺', town: '町歩き', temple: 'お寺・神社', history: '歴史', art: 'アート', market: '市場・買物', play: '遊び場', bath: '温泉・癒し' }
const MODES = { car: '車', motorcycle: 'バイク', bicycle: '自転車', walk: '徒歩' }
// 出すコースの数だけ、地図で見分けやすい色
const MAX_FEELINGS = 3
// 丸の中で「おまかせ」の時は、いろいろな種類を混ぜる
const AREA_THEMES = ['sights', 'view', 'water', 'art', 'market', 'play']
const COLORS = ['#cc4919', '#2563c9', '#8b3fc4']
const TOKYO = { lat: 35.6812, lon: 139.7671 }, BANGKOK = { lat: 13.7466, lon: 100.5347 }
const HOME = Intl.DateTimeFormat().resolvedOptions().timeZone === 'Asia/Tokyo' ? TOKYO : BANGKOK
const $ = id => document.getElementById(id)
const load = (k, d) => { try { return JSON.parse(localStorage[k]) ?? d } catch { return d } }
const save = (k, v) => { try { localStorage[k] = JSON.stringify(v) } catch { /* 保存できなくても使える */ } }

// 初めて開いた時の状態。fromが空なら今いる場所から出発、destが空なら出発した場所に戻ってくる
const FRESH = { from: null, hours: 2, timed: false, feelings: [], coffee: [], mode: 'motorcycle', ride: true, avoid: true, dest: null, center: null, course: null, courses: [] } // apart＝別のところに行く（destが空なら、まだ決めていない）
const { feeling: old, v, ...settings } = load('settings', {}) // 1つだけ選べた頃の設定も引き継ぐ
if (v !== 2) delete settings.ride // 「通るだけ」が最初の設定になる前（2027-01-01）のものは、選び直したことにしない
const s = {
  ...FRESH, maps: 'google', feelings: old ? [old] : [], ...settings,
  page: 'start', results: [], start: null, used: [], trip: load('trip', null), log: load('log', []), busy: '', error: '', trouble: false,
}
// お試し用: ?from=緯度,経度 で出発地を決める
const from = new URLSearchParams(location.search).get('from')?.split(',').map(Number)
if (from?.length === 2 && from.every(Number.isFinite)) s.start = { lat: from[0], lon: from[1] }

/** 文字は必ず文字として入れる（地図のデータをHTMLとして解釈しない） */
function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props)
  for (const [k, v] of Object.entries(props.attrs ?? {})) e.setAttribute(k, v)
  e.append(...kids.flat().filter(k => k != null && k !== false))
  return e
}
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), use = document.createElementNS(svg.namespaceURI, 'use')
  svg.setAttribute('class', 'icon'); svg.setAttribute('aria-hidden', 'true')
  use.setAttribute('href', `#i-${name}`); svg.append(use)
  return svg
}
// pics.webpの並び（横6×縦4）
const PICS = ['car', 'motorcycle', 'bicycle', 'walk', 'camera', 'road', 'shuffle', 'popular', 'sights', 'view', 'water', 'town', 'temple', 'history', 'art', 'market', 'play', 'bath', 'here', 'search', 'flag', 'loop', 'log', 'help']
function pic(name) {
  const i = PICS.indexOf(name), e = el('i', { className: 'pic', attrs: { 'aria-hidden': 'true' } })
  if (i < 0) { e.style.background = `url(${name}.webp) center / contain no-repeat`; return e }
  e.style.backgroundPosition = `${i % 6 * 20}% ${Math.floor(i / 6) * 100 / 3}%`
  return e
}
const clock = (d, from = d) => `${new Date(d).toDateString() === new Date(from).toDateString() ? '' : '翌日 '}${new Date(d).toLocaleTimeString('ja-JP', { hour: 'numeric', minute: '2-digit' })}` // 12時間までなので、日をまたぐのは1回だけ
const minutes = t => {
  const m = Math.round(t / 60)
  return m < 60 ? `${m}分` : `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ''}`
}
/** ボタンの言葉に付けるアイコン。同じ言葉には、どの画面でも同じものが付く。絵（pic）は設定の項目だけに使う */
const SIGNS = { 'これでOK': 'check', 'ここにする': 'flag', 'ここから出発': 'pin', '今いる場所から出発': 'pin', '地図にピンを立てる': 'flag', 'このエリアにする': 'ring',
  'この条件でコースを作る': 'route', '自分でコースを作る': 'route', 'やめる': 'close', '作らずに戻る': 'back', '再生成する': 'redo', '消す': 'trash', '履歴から消す': 'trash', '編集する': 'pencil', '戻る': 'back', '条件を変更する': 'tune', '選び直す': 'tune', 'はじめる': 'check', '友達に送る': 'send', 'このアプリを友達に教える': 'send' }
/** 「|」の所で2行にする言葉。ほかでは折り返さない */
const words = text => el('span', {}, text.split('|').flatMap((x, i) => i ? [el('wbr'), x] : [x]))
const signed = label => { const sign = SIGNS[label.replaceAll('|', '')]; return [sign && icon(sign), words(label)].filter(Boolean) }
const quiet = (label, onclick) => el('button', { type: 'button', className: 'quiet', onclick }, signed(label))
/** ボタンの色は役割で決める。進む＝緑の塗り（main）、戻る・直す＝薄い緑（quiet）、取り返しがつかない＝薄い赤（red） */
const red = (label, onclick) => { const b = quiet(label, onclick); b.classList.add('red'); return b }
/** 重ねた画面の決定。緑の線だけのボタン */
const outline = (label, onclick) => el('button', { type: 'button', className: 'quiet wide', onclick }, signed(label))
const main = (label, onclick, disabled = false) => el('button', { type: 'button', className: 'main', onclick, disabled }, signed(label))
const note = (text, className = 'note') => el('p', { className }, text)
const link = (label, className, href, onclick) => el('a', { className, href, target: '_blank', rel: 'noopener', onclick }, label)

const saveSettings = () => save('settings', { v: 2, hours: s.hours, timed: s.timed, feelings: s.feelings, coffee: s.coffee, mode: s.mode, ride: s.ride, avoid: s.avoid, maps: s.maps })
/** maxを渡すと、その数まで選べる。値が空の選択肢は「何も選ばない」 */
function choice(title, options, key, max, then) {
  const id = `c-${key}`, now = s[key]
  const on = v => !max ? now === v : v ? now.includes(v) : !now.length
  const pick = v => !max ? v : !v ? [] : now.includes(v) ? now.filter(x => x !== v) : [...now, v]
  return el('div', { attrs: { role: 'group', ...title ? { 'aria-labelledby': id } : { 'aria-label': options[0][1] } } }, title && el('h2', { id }, title),
    el('div', { className: options.length > 5 ? 'choice many' : 'choice' }, options.map(([value, label, i]) =>
      el('button', {
        type: 'button', className: i ? 'tall' : '', disabled: !!max && !!value && now.length >= max && !on(value), attrs: { 'aria-pressed': on(value), 'data-key': `${key}-${value}` },
        onclick: () => {
          s[key] = pick(value); s.error = ''
          saveSettings()
          if (then) return then()
          draw()
        },
      }, i && (i.nodeType ? i : pic(i)), label))))
}

// ---- 地図 ----
let map, markers = [], pathData = { type: 'FeatureCollection', features: [] }
function startMap() {
  const c = s.start ?? HOME
  try {
    map = new maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/liberty', center: [c.lon, c.lat], zoom: 12, attributionControl: { compact: true }, locale: { 'AttributionControl.ToggleAttribution': '地図の出典', 'Map.Title': '地図' },
      transformCameraUpdate: ({ center: c }) => { // 出発地と到着地が、輪から出ないようにする
        const at = { lat: c.lat, lon: c.lng }, zoning = !set && placing() && document.body.hasAttribute('data-drag') // 指で輪を合わせている
        if (!zoning) return {}
        const to = catchEdge(at)
        return to === at ? {} : { center: new maplibregl.LngLat(to.lon, to.lat) }
      } })
  } catch { set = true; $('map').append(note('地図を表示できませんでした。')); return }
  $('map').append(
    el('div', { id: 'ring' }, el('button', { id: 'area', type: 'button', onclick: () => go('plan') })),
    el('div', { id: 'aim', attrs: { 'aria-hidden': 'true' } }, el('div', { className: 'pin goal' }, icon('flag'))))
  if (s.start) showMe(s.start)
  // 地図の出典は起動画面で見せるので、地図の上では初めからⓘに畳む。起動画面を飛ばした時だけ、5秒見せてから畳む
  const fold = () => {
    const open = document.querySelector('.maplibregl-compact-show')
    if (!open) return
    map.off('sourcedata', fold); map.off('styledata', fold)
    const close = () => open.classList.remove('maplibregl-compact-show')
    document.documentElement.classList.contains('uncredited') ? setTimeout(close, 5000) : close()
  }
  map.on('sourcedata', fold); map.on('styledata', fold)
  // 指で動かした時（離した後に滑っている間も）だけ、そこを丸の場所として覚える。時間や乗りものを変えても戻らないように
  map.on('moveend', () => { flying = false; heading = null; if (glide) { glide = null; ringNow = reach(); drawRing() } })
  map.on('move', e => { if (e.originalEvent && placing()) { if (set) looked = true; else { keepCenter(); placed = true } } if (e.originalEvent) moved(); checkGoal(); drawRing() })
  // 丸を合わせる画面では、地図に触れた瞬間に下の画面を下げ、全部の指が離れたら戻す
  let tagged = false // 緑の札を押した。押した後に丸が動くことがあるので、触れた時に見ておく
  const onTag = e => {
    const { clientX: x, clientY: y } = e.touches?.[0] ?? e, tag = $('area').getBoundingClientRect()
    return placing() && getComputedStyle($('area')).visibility === 'visible' && x >= tag.left - 6 && x <= tag.right + 6 && y >= tag.top - 9 && y <= tag.bottom + 9
  }
  const touch = e => { tagged = onTag(e.originalEvent); if (glide) map.jumpTo(glide.to); if (Date.now() - opened < 500) return; clearTimeout(rising); document.body.toggleAttribute('data-drag', placing()); drawZone() }
  const leave = e => { if (!e.touches?.length) { clearTimeout(rising); rising = setTimeout(settle, set ? 50 : placed ? 1000 : 2000) } } // 続けて動かせるように、少し待ってから上げる
  map.on('touchstart', touch); map.on('mousedown', touch)
  map.on('dblclick', e => { if (Date.now() - opened < 500) e.preventDefault() }) // 「このエリアにする」の2回押しで、地図が拡大しないように
  for (const type of ['touchend', 'touchcancel', 'mouseup', 'blur']) addEventListener(type, leave)
  carryThings()
  map.on('moveend', e => { if (e.originalEvent && placing()) drawNav() })
  map.on('load', () => {
    // 地名を日本語、なければ英語にする
    for (const l of map.getStyle().layers)
      if (l.type === 'symbol' && JSON.stringify(l.layout?.['text-field'] ?? '').includes('name'))
        map.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:ja'], ['get', 'name:en'], ['get', 'name']])
    map.addSource('area', { type: 'geojson', data: areaData, tolerance: 0 })
    map.addLayer({ id: 'area', type: 'fill', source: 'area', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#0d7466', 'fill-opacity': .14 } })
    map.addLayer({ id: 'area-line', type: 'line', source: 'area', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0d7466', 'line-width': 4 } })
    map.addSource('path', { type: 'geojson', data: pathData })
    const round = { 'line-cap': 'round', 'line-join': 'round' }
    map.addLayer({ id: 'edge', type: 'line', source: 'path', filter: ['get', 'on'], layout: round, paint: { 'line-color': '#fff', 'line-width': 10 } })
    map.addLayer({ id: 'path', type: 'line', source: 'path', layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'on'], 5.5, 3.5], 'line-opacity': ['case', ['get', 'on'], 1, .55] } })
  })
  map.on('click', e => {
    if (s.busy || s.shared) return
    if (s.course) { // 線を触ったら、そのコースにする
      const { x, y } = e.point, hit = map.getLayer('path') && map.queryRenderedFeatures([[x - 12, y - 12], [x + 12, y + 12]], { layers: ['path'] })[0]
      if (hit) { s.course = s.courses[hit.properties.index]; keepMade(s.course); draw() }
      return
    }
    if (searching()) return lowerSearch()
    if (s.page === 'pick') { moved(); map.easeTo({ center: e.lngLat }) }
    if (tagged && placing()) { rise(); go('plan') } // 触れた時に下げかけた画面は、そのままに。 札の上からも地図を動かせるよう、札は素通しにしてある
  })
}
function choosePoint({ lat, lng }) {
  const p = { name: PIN, lat, lon: lng }
  if (found && distance(found, p) < 30) p.name = found.name
  s.results = []
  if (s.end === 'where') return arrive(p)
  startFrom(me && distance(me, p) < 50 ? null : p)
}

// ---- 走る辺りの丸 ----
// 丸は、出発地と到着地が決まった後に置く。中心はs.center、大きさは時間と乗りもので決まる。合わせている間は、いつも地図の真ん中に出す
const byWay = hours => oneWay(hours * 3600, s.mode, (s.mode === 'car' || s.mode === 'motorcycle') && !mustAvoid(s.mode, s.avoid, nearby()))
const ROOM = 1.15 // 丸は、時間から出した大きさより少し広くして、余裕を持たせる
const ACROSS = .6 // 直径は、片道で行ける一番遠い直線距離の6割。町の中や水路の多い所は、直線の1.5倍以上かかるので、8つの町で実際の道を測って、端から端でも着く大きさにした
/** 丸の半径。別のところへ行く時は、片道で着ける大きさ。出発地と到着地がもっと離れていたら、両方が入るまで広げる（1割は、丸を動かすための余裕） */
const reach = () => s.dest ? Math.max(byWay(s.hours) * ACROSS / 2, leaving() ? distance(leaving(), s.dest) * .55 : 0) : ROOM * circle(s.hours * 3600, s.mode, s.ride)
/** 輪の真ん中。動かしていなければ、出発地と到着地の間 */
const hub = () => s.center ?? (s.dest && leaving() ? { lat: (leaving().lat + s.dest.lat) / 2, lon: (leaving().lon + s.dest.lon) / 2 } : leaving())
let road = {} // 前に調べた、到着地までまっすぐ行く時間。rough＝サービスが混んでいて、直線の長さから見積もったもの
const sameRoad = (o = leaving()) => !!(road.o && o && s.dest) && road.mode === s.mode && road.avoid === s.avoid && distance(road.o, o) < 150 && distance(road.dest, s.dest) < 1
/** 出発地から到着地まで、寄り道せずに行く時間（秒） */
async function straightTime(o = leaving()) {
  const { dest, mode, avoid } = s
  if (sameRoad(o) && !road.rough) return road.time
  let time = await travel(o, dest, mode, avoid)
  if (time === Infinity) {
    const p = await onRoad(o, dest, mode, avoid)
    if (p) { dest.lat = p.lat; dest.lon = p.lon; time = p.time }
  }
  road = { o: { ...o }, dest: { ...dest }, mode, avoid, time }
  return time
}
const SLACK = 1200 // 選んだ時間から前後20分は誤差なので、止めも知らせもしない
const tooFar = time => time > s.hours * 3600 + SLACK
/** 選んだ時間では着けない時に、着ける時間。4つのボタンで足りなければ、30分きざみの「時間指定」で。着けるなら0 */
function enough() {
  if (!sameRoad() || !tooFar(road.time)) return 0
  const h = HOURS.find(([h]) => h * 3600 >= road.time)?.[0] ?? Math.ceil(road.time / 1800) / 2
  return h <= 12 ? h : 0
}
/** その時の、上の赤い知らせ。時間を変えられる画面で、着ける時間を選ぶまで出しておく */
function drawFar() {
  const name = (h, timed) => h === 5 && !timed ? '半日（5時間）' : hoursText(h, timed)
  const h = !s.busy && !s.course && !s.shared && (s.page === 'plan' && !first() || s.page === 'start' && set) && enough()
  const text = h ? `この距離は${name(s.hours, s.timed)}では到着しません。|${name(h)}に変更しますか？` : ''
  if ($('far').dataset.text !== text) { $('far').dataset.text = text; $('far').replaceChildren(words(text)) }
  $('far').hidden = !text
}
/** 選んだ時間で到着地に着けるか確かめる */
async function fits() {
  if (!s.dest || !leaving()) return true
  const { page, dest, mode } = s, gap = distance(leaving(), dest), most = byWay(1e6)
  for (const b of document.querySelectorAll(':is(#bottom, #over) .main, #over .wide')) { b.disabled = true; b.textContent = '確かめています' }
  if (gap <= most) await straightTime().catch(() => { road = { o: { ...leaving() }, dest: { ...dest }, mode, avoid: s.avoid, time: gap / byWay(1) * 3600, rough: true } })
  if (s.page !== page || s.dest !== dest || s.mode !== mode) return false // 待つ間に、ほかの画面へ移った
  if (gap <= most && !tooFar(road.time)) return true
  if (gap > most) s.error = `${MODES[mode]}で行けるのは、直線で約${Math.round(most / 1000)}kmまでです。到着地を近くにしてください。`
  else if (!enough()) s.error = '到着地まで行ける道がありません。到着地か乗りものを変えてください。'
  draw()
  return false
}
/** 到着地を決めて、時間内に着けるなら次へ進む。空なら、出発した所に戻る。着けない時は、時間を変える画面を下から出す */
async function arrive(p) {
  const was = s.dest
  s.dest = p
  if (await fits()) return settled()
  if (s.dest !== p) return
  if (enough()) go('plan'); else s.dest = was
}
/** 出発地と到着地が決まった。次は、緑の丸。設定から選び直した時は、設定へ戻る */
function settled() {
  recenter(); asked = true
  go('start'); if (!set) sheet('down')
}
/** 今の出発地。選んでいなければ今いる場所 */
const leaving = () => s.from ?? me ?? s.start
const both = () => [leaving(), s.dest].filter(Boolean)
/** 出発地と到着地のピンの先が、どちらも丸の外に出ない場所を返す。外なら、先がちょうどふちに重なる所 */
const keepIn = c => hold(c, both(), reach())
/** 前に置いた丸に、出発地と到着地が入らなくなったら、2つの真ん中に置き直す */
const recenter = () => { if (s.center && keepIn(s.center) !== s.center) s.center = null }
/** 指で動かしている間、ピンの先がふちに来たら、そこで止める */
function catchEdge(c) {
  const kept = keepIn(c)
  document.body.toggleAttribute('data-edge', kept !== c)
  return kept
}
/** 到着地の旗が、まだ出発地の上にある（そのまま決めると、出発地に戻るコース） */
function home() {
  const at = heading?.center ? maplibregl.LngLat.convert(heading.center) : map.getCenter()
  return !!leaving() && distance(leaving(), spotOf(at)) < Math.max(50, 12 * meters(at.lat, map.getZoom()))
}
const goalNote = () => map && home() ? 'このままなら、出発地に戻るコースになります' : 'この場所へ向かうコースになります'
/** 到着地を決めている間の、出発地のピン。到着地の旗と同じ所や、すぐ近くにある時は、名札を下へ出して、両方読めるようにする */
let hung
function pinStart() {
  const o = leaving()
  if (!o) return
  const a = map.project(map.getCenter()), b = map.project([o.lon, o.lat]), low = Math.abs(a.x - b.x) < 110 && a.y - b.y < 34 && b.y - a.y < 64
  if (low === hung) return
  hung = low
  pins([{ ...o, kind: low ? 'from named hang' : 'from named', mark: named(true), hang: low }]); fitted = fitKey(shown[0]) // 地図は動かさない
}
/** 旗が出発地を離れたり、戻ったりした時に、説明とピンだけを替える */
function checkGoal() {
  if (map && document.body.dataset.base === 'pick' && s.end === 'where') pinStart()
  const e = $('goalNote')
  if (e && e.textContent !== goalNote()) e.textContent = goalNote()
}
let rising
const rise = () => { clearTimeout(rising); document.body.removeAttribute('data-drag'); document.body.removeAttribute('data-edge'); drawZone() }
// placed＝丸を動かして、まだ「このエリアにする」を押していない
// set＝エリアを決めた後。輪は地図に固定し、地図は自由に見て回れる。looked＝その間に地図を動かした
let lost = false // 位置情報が許可されていない
let found = null, heading = null // found＝検索で飛んだお店など。heading＝旗の画面で、地図が動いている間の行き先
/** 旗の画面で地図を動かす。途中で画面の高さが変わっても（キーボードが閉じた時など）、行き先まで動かす */
const aimAt = to => map[to.fly ? 'flyTo' : 'easeTo'](heading = to)
let still = false // 旗を、まだ動かしていない（出発地の上にある）
let asked = false // 出発地と到着地を決めた後
let agreed = false // オプション設定も済んで、確認の画面にいる
let fixing = null // 確認の画面の「変更」で、範囲かオプションの画面に来ている間。範囲は、やめた時に戻す丸の場所も入る
let set = false, looked = false, placed = false, deciding = false, pad = 0, head = 0
/** 旗を立ててもらう。出発地、到着地の順。その後に、緑の丸を置く */
// deciding＝旗を立てて決めている間だけ入る（'from'か'where'）
function decide(end = 'from') { deciding = end; placed = false; s.end = end; plant() }
/** 旗の画面を開く。出発地は今の出発地（初めは今いる場所）から、到着地は前に決めた所か、出発地の上から動かす。細かい所に立てやすいよう、地図を拡大する */
function plant() { go('pick', true); toPin() }
const CLOSE = 14 // 旗の画面の大きさ。通りの名前が読めて、細かい所に立てられる
function toPin() {
  const p = s.end === 'where' ? s.dest ?? leaving() : leaving()
  if (p && map) aimAt({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), CLOSE), duration: SLOW.matches ? 0 : 900 })
  checkGoal()
}
/** 出発地が決まったら、次は到着地。空なら今いる場所 */
function startFrom(p) { setFrom(p); if (set) go('start'); else decide('where') }
/** 丸を動かした後は、「このエリアにする」を押すまで、下の画面を下げておく */
function settle() {
  if (placing() && document.body.hasAttribute('data-drag')) {
    if (map.isMoving()) return map.once('moveend', settle) // 滑り終わるのを待つ
    if (set) sheet('down')
  }
  if (!set && placed && s.page === 'start' && placing() && step !== 'down') sheet('down')
  rise()
}
/** エリアが決まったら、下の画面を出す */
function expand() {
  s.center ??= hub() ?? null; fixing = null; set = true; draw(); raise()
}
/** コースを作る。着けない時間なら、その場で変えてもらう */
const build = async () => { if (await fits()) find(); else if (enough()) go('plan') }
/** 確認の画面を出す */
function review() { agreed = true; fixing = null; set = true; draw(); raise() }
/** 確認の画面の「変更」。決めたら（やめても）、確認の画面に戻る */
const CHANGE = {
  plan: () => go('plan'),
  from: () => { s.end = 'from'; plant() },
  where: () => { s.end = 'where'; plant() },
  area: () => { fixing = { center: s.center }; unpick() },
  option: () => { fixing = {}; agreed = false; draw() },
}
/** 確認の画面まで一度来た。看板のどの番号へも行ける */
const complete = () => agreed || !!fixing
/** 看板の番号を押した時。確認まで済んでいれば「変更」と同じで、決めたら確認に戻る。まだなら、そこまで戻って順番に通る */
function jump(nth) {
  const key = Object.keys(CHANGE)[nth - 1]
  if (complete()) {
    if (fixing?.center) s.center = fixing.center
    agreed = set = true; fixing = null
    if (s.page !== 'start' && nth > 3) go('start')
    return key ? CHANGE[key]() : review()
  }
  if (key === 'area') return unpick()
  set = false
  if (key !== 'plan') return decide(key)
  deciding = asked = false; go('plan')
}
/** オプション設定から、1つ前の、エリアを決める所へ */
const unpick = () => { set = false; framed = 'again'; draw(); sheet('down') }
/** エリアを決めている間。下の画面は少しだけ出して、「このエリアにする」を見せる */
const lowered = () => placing() && (step === 'down' || document.body.hasAttribute('data-drag'))
const zoning = () => !set && lowered()
/** 下げた画面に出すもの。決める前は「このエリアにする」、決めた後は設定のまとめ */
// data-lift＝下げた所から指で上げている間。上がってくる中身と見出しが二重にならないよう、まとめは先に消す
const drawZone = () => lowered() && !document.body.hasAttribute('data-lift') ? $('bottom').dataset.zone = set ? 'ready' : 'area' : delete $('bottom').dataset.zone
/** 下の画面を出す */
function raise() {
  placed = false; set = true; opened = Date.now()
  const hidden = step === 'down'
  rise(); if (hidden) sheet(steps.at(-2))
}
/** 旗の画面から、1つ前へ */
const quit = () => { if (deciding === 'where') return decide(); deciding = asked = false; go('plan') } // 基本設定に戻ったら、もう一度1つずつ通る。決めた場所と丸は残す
const placing = () => document.body.dataset.base === 'start'
const meters = (lat, zoom) => 40075017 * Math.cos(lat * Math.PI / 180) / 512 / 2 ** zoom // 1ピクセルの長さ
let areaData = { type: 'FeatureCollection', features: [] }, framed = ''
/** 輪・出発地・到着地を長押しすると、地図はそのままで、それだけを指で動かせる */
/** ピンを持っている間の輪。大きさは、離すまで変えない（2つが入りきらない時だけ広げる） */
const carried = () => Math.max(carry.size, s.dest ? distance(leaving(), s.dest) * .55 : 0)
let carry = null // end＝つかんだもの（ring・from・goal）、at・size＝輪の真ん中と大きさ、dx・dy＝つかんだ所から、それの場所までの長さ、was＝つかむ前
function carryThings() {
  let wait, from
  const middle = () => hub() ?? spotOf(map.getCenter())
  /** 指の下にあるピン。名札とピンの先の、どちらをつかんでもよい */
  const pinAt = (x, y) => [...document.querySelectorAll('#map .pin.named:not(.both)')].map(e => {
    const r = e.getBoundingClientRect(), dx = Math.abs(x - r.x - r.width / 2), dy = Math.abs(y - r.y - r.height / 2)
    return { end: e.classList.contains('goal') ? 'goal' : 'from', far: dx + dy, hit: dx < r.width / 2 + 8 && dy < r.height / 2 + 24 }
  }).filter(p => p.hit).sort((a, b) => a.far - b.far)[0]?.end
  const drop = async e => {
    clearTimeout(wait)
    if (!carry || e.touches?.length) return
    const { end, at, was } = carry
    document.body.removeAttribute('data-carry'); map.dragPan.enable()
    s.center = at; framed = 'again'; carry = null
    if (end === 'ring' && !set) placed = true
    if (end === 'from' && me && distance(me, s.from) < 50) s.from = null
    if (end === 'goal' && distance(leaving(), s.dest) < Math.max(50, 12 * meters(s.dest.lat, map.getZoom()))) s.dest = null // 出発地に重ねたら、戻ってくるコース
    draw(); frame() // 輪を画面の真ん中へ、地図ごと寄せる
    if (end === 'ring') return
    const { from, dest } = s, ok = await fits()
    if (s.page !== 'start' || s.from !== from || s.dest !== dest) return
    if (ok) draw()
    else if (enough()) go('plan') // 着けない時は、時間を変えてもらう
    else { Object.assign(s, was); framed = 'again'; draw(); frame() }
  }
  const grab = end => {
    if (!placing() || glide || s.busy) return
    const at = middle(), p = end === 'ring' ? at : end === 'goal' && s.dest || leaving(), { x, y } = map.project([p.lon, p.lat])
    map.dragPan.disable(); document.body.dataset.carry = end
    carry = { end, at, size: reach(), dx: x - from.x, dy: y - from.y, was: { from: s.from, dest: s.dest, center: s.center } }
  }
  map.on('touchstart', e => {
    clearTimeout(wait); from = e.point
    if (e.points.length !== 1 || !placing()) return
    const r = map.getContainer().getBoundingClientRect(), end = pinAt(r.x + from.x, r.y + from.y) ?? (distance(middle(), spotOf(e.lngLat)) < reach() && 'ring')
    if (end) wait = setTimeout(grab, 450, end)
  })
  map.on('touchmove', e => {
    if (!carry) { if (Math.hypot(e.point.x - from.x, e.point.y - from.y) > 8) clearTimeout(wait); return }
    const p = spotOf(map.unproject([e.point.x + carry.dx, e.point.y + carry.dy]))
    if (carry.end === 'ring') carry.at = catchEdge(p)
    else { s[carry.end === 'goal' ? 'dest' : 'from'] = { name: PIN, ...p }; carry.at = hold(carry.at, both(), carried()); pins(ends()) } // 輪は、ピンに押されて付いてくる
    drawRing()
  })
  map.on('touchend', drop); map.on('touchcancel', drop)
}
/** 名札を下に出すピン。2つが近い時は、両方読めるように南の方を。丸の上のふちに来た時は、看板や時間の札に隠れないように */
let lows = ''
function lowNames(c, now, half) {
  if (!s.dest || !leaving()) return ''
  const [a, b] = both().map(p => offset(c, p).map(m => m / now * half))
  if (Math.abs(a[0] - b[0]) < 110 && Math.abs(a[1] - b[1]) < 120) return a[1] > b[1] ? 'goal' : 'from'
  return [a[1] > half * .5 && 'from', b[1] > half * .5 && 'goal'].filter(Boolean).join(' ')
}
const spotOf = ({ lat, lng }) => ({ lat, lon: lng })
// ringNow＝今見えている輪の大きさ（m）
let ringNow = 0, flying = false // flying＝コースの全体が見えるように、地図を動かしている間
// 地図を拡大・縮小している間だけ入る。from＝前の輪の大きさ、p＝輪の進み（0〜1）、to＝地図の行き先
let glide = null
function drawRing() {
  const css = $('map').style, c = carry?.at ?? glide?.at ?? (set && hub())
  const now = carry ? carried() : glide ? glide.from * (reach() / glide.from) ** glide.p : reach()
  if (glide || carry) ringNow = now
  const half = now / meters((c || map.getCenter()).lat, map.getZoom())
  const last = glide ? ringSize() / 2 : half // 札の上下は、動き終わった後の大きさで決める。途中で行ったり来たりしないように
  const low = placing() ? lowNames(c || spotOf(map.getCenter()), now, last) : lows
  if (low !== lows) { lows = low; pins(ends()) }
  $('ring').toggleAttribute('data-flip', ends().filter(p => !p.hang).some(p => { // ピンが上のふちに来たら、時間の札を下へよける
    const [dx, dy] = offset(c || spotOf(map.getCenter()), p).map(m => m / now * last)
    return dy > last - (innerHeight > 700 ? 60 : 90) - (together() ? 30 : 0) && Math.abs(dx) < 140
  }))
  css.setProperty('--ring', `${2 * half}px`)
  if (!c) { css.removeProperty('--rx'); css.removeProperty('--ry'); return } // 決める前は、いつも真ん中
  const { x, y } = map.project([c.lon, c.lat])
  css.setProperty('--rx', `${x}px`); css.setProperty('--ry', `${y}px`)
}
function showArea(on) {
  const c = on && s.center
  const ring = c && ringLine(c, reach())
  areaData = { type: 'FeatureCollection', features: ring ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }] : [] }
  map?.getSource('area')?.setData(areaData)
}
/** 丸がちょうど収まる所へ。自分で動かした後は、大きさが変わるまで触らない */
const keepCenter = () => { const c = map.getCenter(); s.center = { lat: c.lat, lon: c.lng }; framed = view() }
const view = () => [s.from?.lat, s.from?.lon, document.body.dataset.base, reach(), s.center?.lat, s.center?.lon, s.dest?.lat, s.dest?.lon, placing() && !!me, pad, head].join()
const SLOW = matchMedia('(prefers-reduced-motion: reduce)') // 動きを減らす設定
/** 画面での丸の大きさ（px）。徒歩などの狭いエリアでも小さくならないよう、地図の方を拡大する。広いほど丸も少し大きく見せて、違いが分かるようにする */
function ringSize() {
  const { clientWidth: w, clientHeight } = map.getContainer(), h = clientHeight - pad - head
  const most = Math.min(w * .8, (h - 16) * .92)
  if (panorama) return most * Math.min(1, (reach() / circle(43200, 'car', false)) ** .3) // 最初の画面では、設定で丸がどれだけ変わるかが見えるように、違いを大きく付ける（一番広い時に、ちょうど収まる）
  return most * Math.min(1, .9 * (reach() / circle(7200, 'car', false)) ** .16)
}
function frame() {
  if (!map) return
  if (placing() && s.center) s.center = keepIn(s.center) // 丸が小さくなった時
  const key = view()
  if (placing() && key !== framed) {
    const c = hub() ?? s.center ?? HOME, { clientWidth: w, clientHeight } = map.getContainer(), h = clientHeight - pad - head
    const to = { center: [c.lon, c.lat], zoom: Math.log2(40075017 * Math.cos(c.lat * Math.PI / 180) / 512 / (2 * reach() / ringSize())) }, p = map.project(to.center)
    if (framed && !SLOW.matches && Math.hypot(p.x - w / 2, p.y - h / 2) < 2 * h) { // 遠くへ移る時は、途中の地図を読み込まないよう、すぐに替える
      map.stop(); glide = { from: ringNow || reach(), p: 0, at: c, to }
      // 輪が先に大きさを変え、地図が後から追いかける
      map.easeTo({ ...to, duration: 650, easing: t => { if (glide) glide.p = 1 - (1 - t) ** 4; return 1 - (1 - t) ** 3 } })
    } else { glide = null; map.jumpTo(to) }
  }
  framed = key
  if (!glide) ringNow = reach()
  drawRing()
}

// ---- 現在地 ----
let me, meMarker, watching
function showMe(p) {
  const first = !me
  me = p; lost = false
  if (!map) return
  meMarker ??= new maplibregl.Marker({ element: el('div', { className: 'me', attrs: { role: 'img', 'aria-label': '現在地' } }) })
  meMarker.setLngLat([p.lon, p.lat]).addTo(map)
  if (set && placing()) drawRing()
  if (!first) return
  if (s.page === 'pick' && deciding === 'from' && still) { draw(); toPin() } // 出発地を聞いている間に分かった
  if (placing()) frame(); else if (shown[0].length) { fitted = ''; fit() } else if (s.page !== 'pick') map.jumpTo({ center: [p.lon, p.lat], zoom: 13 })
}
const spot = p => ({ lat: p.coords.latitude, lon: p.coords.longitude, at: Date.now() })
function watch() {
  if (s.start || watching != null || !navigator.geolocation) return
  watching = navigator.geolocation.watchPosition(p => { if (!s.start) showMe(spot(p)) },
    e => { if (e.code === e.PERMISSION_DENIED) { navigator.geolocation.clearWatch(watching); watching = null; if (!me) { lost = true; if (placing() || s.page === 'pick') draw() } } },
    { enableHighAccuracy: true, maximumAge: 30000 })
}
/** 旗の画面で、ピンをpへ動かす。決めるのは、下の緑のボタン */
function pinTo(p) { found = null; aimAt({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), CLOSE), duration: SLOW.matches ? 0 : 900 }) }
/** ランダム。道の上の1か所。遠くなりすぎないよう、出発地は今いる場所から丸の半径まで、到着地は出発地からその2倍まで */
async function anywhere(button) {
  const { end, hours } = s, from = end === 'from', o = from ? me ?? nearby() : leaving(), most = circle(hours * 3600, s.mode, s.ride) * (from ? 1 : 2)
  button.disabled = true
  for (let i = 0; i < 4; i++) { // 海や川、道のない所に当たったら、選び直す
    const [lon, lat] = ringLine(o, most * (.3 + .7 * Math.random()))[Math.floor(Math.random() * 128)]
    const p = await onRoad(o, { lat, lon }, s.mode, s.avoid).catch(() => null)
    if (s.page !== 'pick' || s.end !== end) return
    if (p && p.time < hours * 2700) { button.disabled = false; moved(); return pinTo(p) } // 遠回りの分の時間を、4分の1は残す
    await new Promise(ok => setTimeout(ok, 800))
  }
  s.error = 'うまく選べませんでした。もう一度「ランダム」を押してください。'; draw()
}
async function locate() {
  s.start = null
  try {
    const p = await here()
    showMe(p); watch()
    if (set && placing()) { looked = true; map.easeTo({ center: [p.lon, p.lat] }); return }
    if (placing()) { s.center = keepIn({ lat: p.lat, lon: p.lon }); draw(); return }
    if (s.page === 'pick') { if (s.from || s.end === 'where') moved(); return pinTo(p) }
    map.easeTo({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), 14) })
  } catch (e) { s.error = e.message; draw() }
}
// 選んだ線を一番上に描く
const drawn = lines => ({
  type: 'FeatureCollection',
  features: lines.map(({ path, color, on }, index) => ({ type: 'Feature', properties: { index, color, on }, geometry: { type: 'LineString', coordinates: path } }))
    .filter(f => f.geometry.coordinates.length > 1).sort((a, b) => a.properties.on - b.properties.on),
})
let shown = [[], []], fitted = ''
// 何本も出ている間は、選び直しても地図を動かさない
const fitKey = (list, lines = []) => JSON.stringify([lines.length > 1 ? [] : list.map(p => [p.lat, p.lon]), lines.map(l => l.path.length)])
function pins(list, lines = []) {
  if (!map) return
  shown = [list, lines]
  markers.forEach(m => m.remove())
  markers = list.map(p => new maplibregl.Marker({ element: el('div', { className: `pin ${p.kind}` }, ...[p.mark ?? icon('flag')].flat()), ...p.mark?.length === 2 ? { anchor: p.hang ? 'top' : 'bottom', offset: [0, p.hang ? 18 : -18] } : { anchor: 'center' } }).setLngLat([p.lon, p.lat]).addTo(map))
  pathData = drawn(lines)
  map.getSource('path')?.setData(pathData)
}
/** 印と線が全部見える所へ。シートの高さが決まってから呼ぶ */
/** 地図の枠の大きさが変わった時だけ、地図を作り直す。作り直すと絵が一度消えるので、続けてpaint()で描く */
function refit() {
  const box = map.getContainer(), old = map.getCanvas()
  if (old.clientWidth === box.clientWidth && old.clientHeight === box.clientHeight) return false
  map.resize()
  return true
}
const paint = () => { try { map.redraw() } catch { /* 地図が描いている途中なら、そのまま続きで描かれる */ } }
function fit() {
  if (!map) return
  if (refit()) paint()
  const [list, lines] = shown
  const all = [...list.map(p => [p.lon, p.lat]), ...lines.flatMap(l => l.path)]
  const key = fitKey(list, lines), first = !fitted // 開いた時は、遠くから飛ばずにすぐ合わせる
  if (key === fitted) return
  fitted = key
  if (!all.length || placing()) return // 場所を選ぶ画面では、丸に合わせる（frame）
  if (list.length === 1 && me) all.push([me.lon, me.lat])
  const h = map.getContainer().clientHeight - pad
  const b = all.reduce((x, p) => x.extend(p), new maplibregl.LngLatBounds(all[0], all[0]))
  const move = !first && !SLOW.matches
  map.stop(); flying = move
  map.fitBounds(b, { padding: { top: Math.min(110, h * .36), bottom: Math.min(85, h * .2), left: 45, right: 45 }, maxZoom: 14, animate: move, linear: true, duration: 650 })
}

// ---- 動き ----
let job = 0
class Stopped extends Error {}
/** 待っている間に「やめる」が押されていたら、結果を使わない */
const unless = mine => { if (mine !== job) throw new Stopped() }
// コース作りの進み具合（%）。実際に進んだ所atまで上げ、次の区切りtoの手前までは、待つ間に少しずつ増やす。戻ることはない
let percent = 0, goal = 0
function progress(at, to = at) {
  percent = Math.max(percent, at); goal = Math.max(goal, to)
  $('percent').textContent = `${Math.floor(percent)}%`
}
setInterval(() => { if (s.busy && goal) progress(percent + (goal - percent) * .04) }, 250)
const stop = () => { job++; s.busy = ''; draw() }
// コイン取りの記録。スマホの中だけに残し、スタート画面に小さく出す。押すと、最高と累計が入れ替わる
const coins = { best: 0, total: 0, ...load('coins', {}) }, coinsButton = $('coins')
let whole = false
const showCoins = () => { coinsButton.hidden = !coins.total; coinsButton.replaceChildren(el('i'), whole ? '累計取得 ' : '最高取得 ', el('b', {}, `${(whole ? coins.total : coins.best).toLocaleString()}枚`), icon('swap')) } // 1枚も取っていない人には、何の数か分からないので出さない
const bank = run => { if (run.most) { save('coins', Object.assign(coins, tally(coins, run))); showCoins() } }
coinsButton.onclick = () => { whole = !whole; showCoins() }
showCoins()
// 跳ねて遊んでいた勢いで次の画面を押さないよう、calmの時刻までは何も押せない。まだ押し続けていたら、手が止まるまで延ばす（長くてもcalmestまで）
let calm = 0, calmest = 0
const settleDown = () => { const left = calm - Date.now(); if (left > 0) setTimeout(settleDown, left); else $('page').inert = !!s.busy }
document.addEventListener('pointerdown', () => { if (Date.now() < calm) calm = Math.min(calmest, Date.now() + 600) }, true)
async function run(label, work) {
  if (s.busy) return
  const mine = ++job
  percent = goal = 0
  s.busy = label; s.error = ''; s.trouble = false
  draw()
  try { await work(mine) } catch (e) {
    if (mine !== job) return
    if (!(e instanceof Trouble)) console.error(e)
    s.error = e instanceof Trouble ? e.message : 'うまくいきませんでした。もう一度お試しください。'
  }
  if (mine !== job) return
  if ($('busy').hasAttribute('data-think')) { calm = Date.now() + 700; calmest = calm + 3000; settleDown() }
  s.busy = ''
  draw()
}
function here() {
  if (s.start) return Promise.resolve(s.start)
  if (me && Date.now() - me.at < 60000) return Promise.resolve(me)
  return new Promise((ok, no) => {
    const fail = () => { s.trouble = true; no(new Trouble('現在地を使えません。位置情報を許可するか、地図を動かして出発地を決めてください。')) }
    if (!navigator.geolocation) return fail()
    navigator.geolocation.getCurrentPosition(p => ok(spot(p)), fail, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 })
  })
}
const onlyRide = () => s.ride && s.mode !== 'walk'

const find = (more = false) => run('コースを最大3つ作っています', async mine => {
  const step = (at, to) => { unless(mine); progress(at, to) }
  step(0, 5)
  $('busy').toggleAttribute('data-think', true); play(s.mode, undefined, coins)
  const o = s.from ?? await here(), dest = s.dest ?? { name: '出発した場所', ...o }
  if (s.center) s.center = hold(s.center, [o, dest], reach()) // 置いた後に、現在地が動いていた
  if (map && !s.center) s.center = { lat: o.lat, lon: o.lon } // 丸を動かしていなければ、出発地が中心
  const { mode, avoid } = s, ride = onlyRide(), want = s.hours * 3600, now = new Date()
  const center = { lat: (o.lat + dest.lat) / 2, lon: (o.lon + dest.lon) / 2 }
  const wide = !!s.dest, gap = distance(o, dest), area = s.center && { center: s.center, radius: reach(), ...(wide && !ride && { share: .6 }) }, extra = !wide && area ? approach(o, dest, area, mode) : 0
  step(5, 20)
  // 別のところに行く時は、まっすぐ行く時間を引いた残りを寄り道に使う。全部で、選んだ時間になる。遠い時は、自然と一直線に近くなる
  const straight = wide ? await straightTime(o) : 0
  if (tooFar(straight)) throw new Trouble(straight === Infinity ? '到着地までの道が見つかりませんでした。移動手段か到着地を変えてお試しください。' : `まっすぐ行くだけで、約${minutes(Math.ceil(straight / 600) * 600)}かかります。時間を長くするか、到着地を近くにしてください。`)
  const most = Math.max(gap * 1.03, gap + byWay((want + SLACK - straight) / 3600)) // 寄り道先までと、そこから到着地までの直線の合計
  const within = async themes => wide ? (await spots(themes, [o, dest], Math.min(40000, Math.sqrt(most ** 2 - gap ** 2) / 2))).filter(p => distance(o, p) + distance(p, dest) <= most && !(area && distance(p, area.center) > area.radius)) : (await spots(themes, area.center, area.radius)).filter(p => distance(p, area.center) <= area.radius)
  const kinds = [...s.feelings.length ? s.feelings : area ? AREA_THEMES : ['all'], ...s.coffee], cafe = p => s.coffee.length && p.group === 'cafe'
  const all = area ? await within(kinds).then(async a => s.feelings.length || a.filter(p => !cafe(p)).length >= 6 ? a // 名所が少ない辺りの「おまかせ」は、近所の公園やお寺、カフェなども入れる
    : [...a, ...(await within(['near']).catch(e => { if (a.length) return []; throw e })).filter(p => !a.some(q => q.local === p.local))]) : await spots(kinds, center, radius(want, mode, ride))
  const places = all.filter(p => !cafe(p)), cafes = all.filter(cafe)
  let detour = wide ? Math.max(want - straight, Math.min(want + SLACK - straight, 600), 300) : want + extra // 時間を使い切る遠さでも、誤差の中で少しは寄り道する
  const pace = wide ? Math.max(.4, Math.min(1, straight / estimate(o, dest, mode))) : 1
  step(20, 30)
  if (area && !places.length) throw new Trouble(wide ? '到着地までの間に、寄れる場所が見つかりませんでした。緑の丸を動かすか、時間を長くするか、「寄りたい所」を変えてみてください。' : '緑の丸の中に、寄れる場所が見つかりませんでした。丸を別の辺りに動かすか、「寄りたい所」を変えてみてください。')
  const turn = more ? Math.random() * 180 : 0 // 「別の案」では、一周する輪の向きも変える
  const make = used => courses(places.filter(p => !used.includes(p.local)), { o, dest, mode, ride, avoid, detour, now, area, count: COLORS.length, turn, pace, cafes, tell: x => step(20 + 70 * x, Math.min(90, 40 + 70 * x)) })
  let used = more ? [...s.used, ...s.courses.flatMap(c => c.stops.map(x => x.place.local))] : []
  let { direct, list } = await make(used)
  if (!list.length && used.length) ({ direct, list } = await make(used = [])) // 一巡したら最初から
  if (!list.length && wide && detour < 1800) { detour = 1800; ({ direct, list } = await make(used)) } // 少し長くなっても、止めずに出す
  if (!list.length && wide) throw new Trouble('寄り道できるコースを作れませんでした。時間を長くするか、「寄りたい所」を変えてお試しください。夜は閉まっている場所もあります。')
  if (!list.length && area) throw new Trouble('この丸の中は、この時間では回れませんでした。時間を長くするか、丸を近くに動かしてください。夜は閉まっている場所もあります。')
  if (!list.length && !ride && (now.getHours() < 7 || now.getHours() > 15)) throw new Trouble(`この時間は閉まっている場所が多く、コースを作れませんでした。${mode === 'walk' ? '' : `「楽しみ方」で「${OUTING[mode]}のみ」を選ぶか、`}「寄りたい所」を変えてお試しください。`)
  if (!list.length) throw new Trouble('近くに寄れる場所が見つかりませんでした。時間や「寄りたい所」を変えると、見つかることがあります。')
  step(90, 98); finishLine()
  await Promise.all([describe(list.flatMap(c => c.stops.map(x => x.place))).catch(() => {}), // 説明がなくてもコースは使える
    new Promise(ok => setTimeout(ok, 1800))]) // ゴールを見て、押すのをやめる間
  step(100)
  await new Promise(ok => setTimeout(ok, 350)) // 100%が見えてから開く
  unless(mine)
  const dry = s.coffee.length && list.filter(c => !c.stops.some(x => cafe(x.place))).length // カフェを入れられなかったコースの数
  s.sent = dry ? `開いているカフェが近くになく、${dry < list.length ? 'カフェに寄らないコースもあります' : 'カフェなしのコースにしました'}` : list.length < COLORS.length ? `${COLORS.length}つ作れず、${list.length}つだけになりました。緑の丸を動かすか、時間や「寄りたい所」を変えると、増えることがあります` : more ? 'コースを再生成しました' : ''
  s.used = used
  s.courses = list.map((c, i) => ({ ...c, extra, hours: s.hours, timed: s.timed, plan: want, from: s.from, dest, loop: !s.dest, ride, mode, avoid, color: COLORS[i], madeAt: +now, arriveBy: +now + (wide ? want : direct + detour + buffer(direct)) * 1000 }))
  s.course = s.courses[0]; keepMade(s.course)
})

const lookup = () => {
  const text = $('q').value.trim()
  if (!text) return
  s.text = text
  $('q').blur() // キーボードを閉じて、見つかった場所を広く見せる
  return run('検索しています', async mine => {
    const c = map?.getCenter()
    const found = await search(text, c && { lat: c.lat, lon: c.lng })
    unless(mine)
    s.results = found
    if (!s.results.length) throw new Trouble('見つかりませんでした。英語の名前で試すか、地図で選んでください。')
  })
}

// ---- 到着地の候補 ----
const kept = () => $('body').querySelector('.lead, .which, .named') // 下の画面を縮めても残す所。旗の画面の見出し、コースの一覧、履歴のコースの名前
const searching = () => document.body.dataset.screen === 'search'
let popular = [], loading, typed = 0, timer
const nearby = () => { const c = map?.getCenter(); return s.from ?? me ?? s.start ?? (c ? { lat: c.lat, lon: c.lng } : HOME) }
/** 近くの有名な場所。1週間は覚えておき、サービスに何度も聞かない */
async function loadPopular() {
  const near = nearby(), old = load('popular', null)
  if (old && Date.now() - old.at < 7 * 864e5 && distance(old.near, near) < 5000) { popular = old.places; return }
  if (loading) return
  loading = true
  try {
    popular = (await spots(['popular'], near, 10000)).slice(0, 60).map(({ name, alias, lat, lon }) => ({ name, alias, lat, lon }))
    save('popular', { at: Date.now(), near, places: popular })
  } catch { /* 候補が出ないだけで、検索はできる */ }
  loading = false
  if (searching()) showHints()
}
/** 出発地を変える。丸の中なら、丸はそのまま */
// ---- 住所 ----
const PIN = '地図のピン' // 地図で選んだ場所の名前。画面には出さず、代わりに住所を出す
const isPin = p => p.name === PIN
const homes = new Map(), spotKey = p => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`
let asking = Promise.resolve()
/** 住所を出す所。まだなら調べて、届いたら文字だけ入れ替える（全部を描き直すと、指の動きが途切れる）。full＝県や市から全部 */
function addressLine(p, full, or = '') {
  const key = spotKey(p)
  if (!homes.has(key)) { homes.set(key, null); asking = asking.then(() => askAddress(key, p)) }
  return el('span', { attrs: { 'data-spot': key, ...full && { 'data-full': '' } } }, homes.get(key)?.[full ? 1 : 0] || or)
}
/** 無料のサービスなので、1秒に1回まで。同じ場所は1度だけ */
async function askAddress(key, p) {
  const shown = () => document.querySelectorAll(`[data-spot="${key}"]`)
  if (!shown().length) return homes.delete(key) // 待っている間に、ほかの場所に変わった
  const found = await addressOf(p).catch(() => null)
  homes.set(key, found)
  if (found) for (const e of shown()) e.textContent = found['full' in e.dataset ? 1 : 0]
  await new Promise(ok => setTimeout(ok, 1100))
}
const shortName = p => isPin(p) ? addressLine(p, false, '地図で選んだ場所') : p.name
const setFrom = p => { s.from = p; recenter() }
/** 検索した所へ、地図を動かすだけ。場所を決めるのは、ピンの画面のボタン */
function flyTo(p) {
  s.results = []; s.text = ''
  const { name, alias, address, lat, lon, box } = p
  save('recent', [{ name, alias, address, lat, lon, box }, ...load('recent', []).filter(x => x.name !== name)].slice(0, 5))
  if (!map) return s.end === 'where' ? arrive(p) : startFrom(p)
  go('pick', false)
  const zoom = Math.max(7, Math.min(16, box && map.cameraForBounds(box)?.zoom || 16)) // 県なら県の全体、お店なら周りの道が見える大きさ
  found = zoom > 14 ? { name, lat, lon } : null
  aimAt({ center: [lon, lat], zoom, duration: 1600, fly: true })
}
const result = p => el('button', { type: 'button', className: 'result', onclick: () => flyTo(p) }, el('b', {}, p.name),
  el('small', {}, [me && `${(distance(me, p) / 1000).toLocaleString('ja', { maximumFractionDigits: distance(me, p) < 1e5 ? 1 : 0 })}km`, p.address].filter(Boolean).join(' ・ ')))
function showHints(found = s.results, state) {
  const key = plain($('q').value), hit = p => plain(`${p.name} ${p.alias ?? ''}`).includes(key), names = new Set()
  const fresh = list => list.filter(p => !names.has(p.name) && names.add(p.name))
  const recent = fresh(load('recent', []).filter(hit)).slice(0, 3), famous = fresh(popular.filter(hit)).slice(0, key ? 5 : 8), more = fresh(found)
  const part = (title, list) => list.length ? [el('h2', {}, title), ...list.map(result)] : []
  $('hints').replaceChildren(...part('最近選んだ場所', recent), ...part('近くの有名な場所', famous), ...part('見つかった場所', more),
    ...!key && loading ? [note('近くの有名な場所を調べています')] : state && !names.size ? [note(state)] : [])
}
const lowerSearch = () => go('pick')
/** 検索の箱を押した時は、すぐ打てるようにする。指で上げただけの時（type＝false）は、キーボードを出さない */
function openSearch(type = true) {
  s.text = ''; s.results = []
  go('search')
  if (type) $('q').focus({ preventScroll: true }) // せり上がる途中の位置に合わせて、画面ごと上へずらされないように
  loadPopular()
  showHints()
}
/** 打つ手が止まってから聞く */
function typing() {
  s.text = $('q').value; s.results = []
  const text = s.text.trim(), mine = ++typed
  showHints()
  clearTimeout(timer)
  if (text.length < 2) return
  showHints([], '探しています')
  timer = setTimeout(async () => {
    const near = nearby(), homes = await address(text).catch(() => []), found = homes.length ? [] : await suggest(text, near).catch(() => [])
    const close = found.filter(p => p.wide || distance(near, p) < 200000)
    if (mine === typed && searching()) showHints([...homes, ...close.length ? close : found], '見つかりません。「検索」を押すと、もっと広く探します')
  }, 400)
}

// ---- 友達に送る ----
const PAGE = location.origin + location.pathname
let hash = '' // 今見ているコースのリンク
async function send(text, url) {
  s.sent = ''
  if (navigator.share) return navigator.share({ title: '遠回りナビ', text, url }).catch(() => {}) // 途中でやめた時も来る
  try { await navigator.clipboard.writeText(`${text}\n${url}`); s.sent = 'リンクをコピーしました。メッセージに貼り付けて送れます。' } catch { s.sent = `このリンクを送ってください：${url}` }
  draw()
}
const sendCourse = c => send(`寄り道コース：${[...c.stops.map(x => x.place.name), ...(c.loop ? [] : [isPin(c.dest) ? homes.get(spotKey(c.dest))?.[0] || '到着地' : c.dest.name])].join(' → ')}`, `${PAGE}#c=${pack({ ...c, way: wayOf(c) })}`)
/** 送られてきたリンクで開いた時 */
function receive() {
  hash = location.hash
  const code = location.hash.match(/^#c=(.+)/)?.[1]
  if (!code) return
  const got = unpack(code)
  if (!got) { s.error = '送られてきたコースを読めませんでした。リンクが途中で切れているかもしれません。'; return draw() }
  const { places, mode, toDest, way } = got
  open(record({ mode, avoid: true, loop: !toDest, stops: toDest ? places.slice(0, -1) : places, dest: places.at(-1), way }))
}
/** 送られてきたコースか、自分の履歴（mine）を開く。made＝もう分かっている道・渡す地点・到着地（地図アプリに送ったばかりのコース） */
function open(rec, mine = false, made) {
  const back = rec.from ?? me ?? s.start, dest = made?.dest ?? rec.dest ?? (mine && back ? { lat: back.lat, lon: back.lon, name: rec.from?.name ?? '今いる場所に戻る' } : null) // 出発地を選んでいなければ、今いる場所に戻る
  const way = made || noHighway(rec.mode, rec.stops[0]) ? null : rec.way // タイのバイクは、前に作ったコースの点が高速の上かもしれないので使わず、引き直す
  const places = [...rec.stops, ...(dest ? [dest] : [])], first = rec.from ?? (rec.dest ? null : dest), route = way ? [...way, ...(dest ? [dest] : [])] : places, points = first ? [first, ...route] : route
  const view = s.shared = { rec, mine, places, mode: rec.mode, toDest: !!dest, way, route, path: points.map(p => [p.lon, p.lat]), color: COLORS[0], rough: !made, ...made } // rough＝道の線をまだ調べている。場所をまっすぐつないだ線は、間違ったコースに見えるので出さない
  s.error = ''; s.sent = ''
  draw()
  const update = () => { if (s.shared === view) draw() }
  if (!made) line(points, rec.mode, rec.avoid).then(async path => {
    view.rough = false
    if (!path.length) return update()
    view.path = path; update()
    if (way) return // 道を決める点は、もう分かっている
    view.keep = (await steer(path, places.slice(0, -1).map(place => ({ place })), rec.mode, rec.avoid)).keep; update()
  }).catch(() => { view.rough = false; update() })
  describe(rec.stops).then(update).catch(update)
}
const closeShared = () => { const { mine } = s.shared; s.shared = null; setTrip(null); hash = ''; history.replaceState(null, '', PAGE + location.search); go(!untold() || s.course ? 'start' : 'plan'); if (!mine) toAdd() }

// ---- 履歴とお気に入り ----
const courseTime = c => c.stops.reduce((t, x) => t + x.travel + x.stay, c.finalTravel)
const courseRecord = c => record({ ...c, time: courseTime(c), way: wayOf(c), shape: c.path?.length ? shape(c.path, c.stops.map(x => [x.place.lon, x.place.lat])) : undefined })
/** 作って画面に出したコースを、履歴に残す */
const keepMade = c => setLog(put(s.log, courseRecord(c), { made: c.madeAt }))
/** 一周するコースは、寄る場所だけでは同じ道にならないので、道を決める点も残す。自宅などが分からないよう、出発地の近くの点は入れない */
const wayOf = c => c.round ? guide(c.path, c.stops.map(x => ({ place: x.place })), c.mode, c.keep).filter(p => distance(p, c.dest) > 500) : undefined
const setLog = list => { s.log = list; save('log', list) }
const logged = rec => s.log.find(x => same(x, rec))
const ride = rec => { setLog(put(s.log, rec, { at: Date.now() })); navigator.storage?.persist?.().catch(() => {}) }
/** ブックマークのボタン（お気に入り） */
function bookmark(rec, i = '') {
  const on = !!logged(rec)?.fav
  return el('button', { type: 'button', className: 'bookmark', attrs: { 'aria-label': 'お気に入り', 'aria-pressed': on, 'data-key': `bookmark${i}` }, onclick: () => {
    setLog(put(s.log, rec, { fav: !on })); s.error = ''; s.sent = on ? 'お気に入りから外しました' : 'お気に入りに保存しました'; draw()
  } }, icon('bookmark'))
}
/** 履歴のページの看板。「|」の所で2段にする */
function viewing(rec) {
  const { made, at } = logged(rec) ?? {}
  return made || at ? `${made ? '作った' : '出かけた'}コースの履歴|${day(made ?? at)}` : 'お気に入りのコース'
}
const day = at => new Date(at).toLocaleString('ja-JP', { month: 'long', day: 'numeric', weekday: 'short', ...new Date(at).getFullYear() === new Date().getFullYear() ? { hour: 'numeric', minute: '2-digit' } : { year: 'numeric' } })
/** 履歴の小さな絵。道の形と、寄る場所の点 */
function thumb(r) {
  const at = p => [p.lon, p.lat], { line, dots } = r.shape ?? shape((r.way ?? r.stops).map(at), r.stops.map(at)) // 絵を残す前の履歴は、場所をつないだ線にする
  const svg = (tag, attrs) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e }
  const box = svg('svg', { viewBox: '-16 -16 132 132', class: 'thumb', 'aria-hidden': true })
  for (const c of ['edge', 'way']) box.append(svg('polyline', { points: line.join(' '), class: c }))
  box.append(...dots.map(([cx, cy]) => svg('circle', { cx, cy, r: 8 })))
  return box
}
const gist = r => [MODES[r.mode], r.time && minutes(r.time)].filter(Boolean).join(' ・ ')
function logView() {
  const row = r => el('div', { className: 'result log' }, el('button', { type: 'button', onclick: () => open(r, true) }, thumb(r), el('span', {}, el('b', {}, r.stops.map(p => p.name).join(' → ')),
    el('small', {}, gist(r)), (r.made || r.at) && el('small', {}, day(r.made || r.at)))), bookmark(r, s.log.indexOf(r)))
  const part = (name, list) => list.length > 0 && el('div', {}, el('h2', {}, name), list.map(row))
  return { body: [title('お気に入りと履歴', !s.log.length && 'コースを作ると、ここに残ります'),
    part('お気に入り', s.log.filter(r => r.fav)), part('履歴', s.log.filter(r => !r.fav))] }
}

const setTrip = t => { s.trip = t; save('trip', t) }
/** 地図アプリに送る。戻ってきたら、そのコースの履歴のページが出ている。その間にページが閉じられても同じ所を開けるよう、コースを残しておく */
function depart() {
  const c = s.course, rec = courseRecord(c), made = { path: c.path, via: guide(c.path, c.stops, c.mode, c.keep), color: c.color, dest: c.loop ? { ...c.dest, name: `${c.dest.name}に戻る` } : c.dest }
  ride(rec)
  setTrip({ rec, made, courses: s.courses, i: s.courses.indexOf(c), center: s.center })
  setTimeout(() => open(rec, true, made), 100) // リンクが開くのを待ってから画面を替える
}
/** 地図アプリから戻ったら、送るたびに1回だけ知らせる */
function welcomeBack() {
  if (document.hidden || $('hello') || !s.trip || s.trip.told) return
  setTrip({ ...s.trip, told: true })
  setTimeout(() => { if (s.trip) { s.sent = KEPT; drawSay() } }, 500) // アプリが切り替わる動きが終わってから下ろす
}
/** 終わったら、開いた時の絵（#hello）に戻る。その後は、開いた時と同じ流れ */
const hello = $('hello')
function splash() {
  if (toAdd()) return // スマホのブラウザで見ている人には、終わった時にも案内を出す
  set = placed = asked = agreed = false; fixing = null; opened = Date.now()
  document.documentElement.className = ''; document.body.prepend(hello) // 入れ直すと、絵の動きも最初から始まる
  go('start'); sheet('down')
}
/** 同じコースは履歴から開き直せる */
const finish = () => { setTrip(null); s.course = s.center = s.dest = s.from = null; splash() }
/** 1か所の滞在する・しないを変えたコース。着く時刻もその分ずらす */
function toggleStay(c, i) {
  const x = c.stops[i], stay = x.stay ? 0 : x.was ?? 1800
  return { ...c, stops: c.stops.with(i, { ...x, stay, was: x.stay || x.was }), arriveBy: c.arriveBy + (stay - x.stay) * 1000 }
}

// ---- 戻る・やり直す ----
const go = (page, fresh) => {
  if (page === 'pick') { opened = Date.now(); still = !!map && fresh !== false && (fresh || home()) }
  if (page === 'start') deciding = fromPlan = false
  s.page = page; s.error = ''; s.sent = ''; draw()
}
/** 前の画面に戻る時、今の画面を右へすべらせる。画面の端から指で戻る時は、iPhoneが自分で動かすので使わない */
function slide(go) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return go()
  document.startViewTransition(go).ready.catch(() => {}) // 動きを飛ばされても、画面は替わっている
}
/** 地図のコースが消える前に、履歴に残すか聞く。見たコースは自動で履歴に入っているので（急に閉じられても残るように）、「保存せず」では外す */
function parting(action, verb) {
  const held = s.log.find(x => same(x, courseRecord(s.course)))
  if (held?.fav || held?.at) return action()
  const drop = () => { const made = s.courses.map(courseRecord); setLog(s.log.filter(x => x.fav || x.at || !made.some(r => same(x, r)))); action() }
  sure('このルートを|履歴に保存しますか？', '右上のブックマークから、いつでも開けます', `履歴に保存して|${verb}`, () => { keepMade(s.course); action() }, `保存せず|${verb}`, drop)
}
const again = () => parting(() => slide(() => { s.course = null; go('start') }), '選び直す')
/** 一番最初の画面（時間と乗りもの）。戻るボタンも✕も置かず、外側を押しても閉じない。画面の端から指で戻った時は、スタート画面へ */
const untold = () => !set && (deciding ? deciding === 'from' : !asked) // 出発地も到着地も、まだ決めていない
const first = () => s.page === 'plan' && untold()
/** 時間と乗りものを選ぶ画面。後ろの地図は、選んだ条件で緑の丸がどう変わるかを見せるためだけに使う（ピンと看板は出さない） */
const picking = () => s.page === 'plan'
let fromPlan = false // その画面から、履歴を開いた。閉じたら、そこへ戻る
/** 1つ前に戻る動き。戻る先がない画面ではnull */
function backward() {
  if (s.shared) return closeShared
  if (s.course) return again
  if (first()) return finish
  if (s.page === 'search') return lowerSearch
  if (deciding && s.page === 'pick') return quit
  if (deciding && s.page === 'plan') return plant // 着ける時間を選ばずに、到着地の旗へ戻る
  if (s.page === 'guide') return endGuide
  return s.page === 'start' ? null : () => go(s.page === 'help' ? 'settings' : untold() || s.page === 'log' && fromPlan ? 'plan' : 'start')
}
/** 取り返しがつかないことの前に、真ん中で確かめる。左も何かをするボタン（other）の時は、やめるための✕を付ける。yes には、押すと別のアプリが開くリンクも渡せる */
function sure(ask, about, yes, action, no = 'やめる', other) {
  $('askTitle').replaceChildren(...ask.split('|').flatMap((x, i) => i ? [el('br'), x] : [x])); $('askText').replaceChildren(...[about].flat())
  const shut = f => () => { $('ask').close(); f?.() }, go = typeof yes === 'string' ? main(yes, shut(action)) : yes, not = quiet(no, shut(other))
  for (const [b, label] of [[go, yes], [not, no]]) b.classList.toggle('red', /^(消す|保存せず)/.test(label))
  $('ask').querySelector('.pair').replaceChildren(not, go)
  $('ask').querySelector('.shut').hidden = !other
  $('ask').classList.toggle('off', go === yes) // 送り出す時だけ、絵を出す
  $('ask').showModal()
}
/** お知らせは、どの画面でも一番上に下りてきて、読み終わる頃に自分で上へ戻る */
let saying = '', hushing
/** 言葉の中にブックマークの絵を入れて見せるお知らせ */
const KEPT = '作成したコースは|に保存されました'
function hushSay() { s.error = ''; s.sent = ''; drawSay() }
function drawSay() {
  const text = s.busy || !$('far').hidden || document.body.dataset.screen === 'search' ? '' : s.error || s.sent, box = $('say')
  if (text === saying) return
  saying = text; clearTimeout(hushing)
  document.body.removeAttribute('data-say')
  if (!text) return
  const stay = Math.min(12000, 1800 + text.length * 90) // 長い文ほど、長く出す
  box.className = s.error ? 'bad' : ''
  box.style.setProperty('--stay', `${stay}ms`)
  const [a, b] = text === KEPT ? KEPT.split('|') : []
  box.replaceChildren(el('span', {}, b ? [el('span', { className: 'whole' }, a, el('img', { src: 'bookmark.webp', alt: '右上のブックマーク' })), el('wbr'), el('span', { className: 'whole' }, b)] : text))
  void box.offsetWidth // 続けて出す時も、下りてくる動きを最初から
  document.body.setAttribute('data-say', b ? 'kept' : '')
  hushing = setTimeout(hushSay, stay)
}
/** 看板と、選ぶ画面の✕。戻るボタンは地図の上には置かず、一番下の左（stepBack）だけ */
const STEPS = ['基本', '出発地', '到着地', 'エリア', 'オプション', '確認']
function drawNav() {
  const back = backward(), home = placing(), rec = s.shared?.mine && s.shared.rec
  $('back').hidden = !back || !document.body.hasAttribute('data-over') || s.page === 'help' || first()
  $('back').onclick = back
  // 今、何をしている所か
  const area = home && step === 'down' && !set
  const basic = home && untold() && ['plan', 'log'].includes(s.page) // 一番最初の画面と、そこから開いた履歴
  const steps = STEPS, nth = basic ? 1 : area ? 4 : home ? agreed ? 6 : 5 : ['pick', 'search'].includes(s.page) ? s.end === 'from' ? 2 : 3 : 0 // 今、何番目の画面か
  const now = !basic && (home && untold() || picking()) ? '' : nth ? 'steps' : s.shared ? (rec ? viewing(rec) : '届いたコース') : s.course ? 'プレビュー中' : ''
  $('state').hidden = !now
  const before = $('state').dataset.now, key = nth ? `${nth}/${complete()}` : now
  $('state').classList.toggle('steps', !!nth); $('state').classList.toggle('two', now.includes('|'))
  if ($('state').dataset.key !== key) $('state').replaceChildren(nth ? el('ol', { attrs: { 'aria-label': `全部で${steps.length}つのうち${nth}つ目` } }, steps.map((x, i) => { // 何をする順番かと、今どこにいるか。済んだ所は押すと行ける
    const here = i + 1 === nth, done = !here && (i + 1 < nth || complete())
    return el('li', { className: done ? 'done' : '', attrs: here ? { 'aria-current': 'step' } : {} }, el(done ? 'button' : 'div', done ? { type: 'button', onclick: () => jump(i + 1) } : {}, el('i', {}, done ? icon('check') : `${i + 1}`), el('span', {}, x)))
  })) : el('b', {}, ...now.split('|').flatMap((x, i) => i ? [el('br'), x] : [x])))
  $('state').dataset.key = key
  $('state').dataset.now = now
  if (now !== before) { // 看板が変わる時は、上から揺れながら下りてくる
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) $('state').animate([{ transform: 'translateY(-70px) rotate(-12deg)', opacity: 0 }, { transform: 'rotate(8deg)', opacity: 1, offset: .45 }, { transform: 'rotate(-4deg)', offset: .7 }, { transform: 'none' }], { duration: 750, easing: 'ease-out' })
  }
  if (back && !history.state?.inside) history.pushState({ inside: true }, '') // 画面の端から指を滑らせても戻れるように
}

// ---- 画面 ----
/** nth＝看板と同じ、何番目の画面か。見出しの頭に付ける */
const numbered = nth => nth ? { 'data-nth': nth } : {}
/** 決めていく画面の見出し。頭に、出発地・エリア・到着地・確認の絵を付ける */
const stepTitle = (name, nth, text, id = '') => el('h1', { id, className: 'step', attrs: numbered(nth) }, text, pic(`step-${name === 'from' ? 'leave' : name}`))
for (const name of ['step-basic', 'step-leave', 'step-area', 'step-where', 'step-option', 'step-check', 'send-off']) new Image().src = `${name}.webp` // 画面が変わった時に、絵が遅れて出ないように
const title = (text, sub) => el('div', {}, el('h1', { id: 'title' }, text), sub && note(sub))
/** 乗りものごとの、出かけ方の呼び名 */
const OUTING = { car: 'ドライブ', motorcycle: 'ツーリング', bicycle: 'サイクリング', walk: 'お散歩' }
const HOURS = [[1, '1時間'], [2, '2時間'], [3, '3時間'], [5, '半日']]
// 最初の画面に重ねて出す画面。設定は歯車のボタンから広がり、履歴は右から、ほかは下から出す
const MODALS = { plan: planView, settings: settingsView, guide: () => guideView(), help: () => helpView(), log: logView }
const SIDES = { settings: 'pop', help: 'pop', log: 'right' }
/** 出発地と到着地のピン */
const ends = () => untold() || picking() || set && !agreed ? [] /* オプション設定は地図が狭いので、丸だけ */ : [leaving() && { ...leaving(), end: 'from', kind: startKind(), mark: startMark() }, s.dest && { ...s.dest, end: 'goal', kind: 'goal named', mark: named() }].filter(Boolean)
  .map(p => lows.includes(p.end) ? { ...p, kind: `${p.kind} hang`, hang: true } : p)
const START = { kind: 'from', mark: '発' }, named = from => [icon(from ? 'pin' : 'flag'), from ? '出発地' : '到着地'] // 旗は到着地だけ。同じ形だと見分けにくい
/** 出発と到着が同じところなら、1つのピンに「出発地」「到着地」を縦に並べる */
const together = () => !s.dest
const startKind = () => together() ? 'from named both' : 'from named'
const startMark = () => together() ? [el('div', { className: 'pin named from' }, ...named(true)), el('div', { className: 'pin named goal' }, ...named())] : named(true)
const option = (i, name, onclick, on) => el('button', { type: 'button', className: 'option', onclick, attrs: on == null ? {} : { 'aria-pressed': on } }, pic(i), el('span', {}, el('b', {}, name)))
function settingsView() {
  return { body: [title('設定'), el('div', { className: 'options' },
    option('help', '使い方', () => go('help'))),
  APPLE && el('div', {}, choice('コースを送る地図アプリ', [['google', 'Googleマップ', icon('google')], ['apple', 'Appleマップ', icon('apple')]], 'maps'),
    note('Appleマップは車だけです')),
  el('p', { className: 'note' }, '地図の出典：', ...[['OpenFreeMap', 'https://openfreemap.org/'], ['© OpenMapTiles', 'https://openmaptiles.org/'], ['© OpenStreetMap', 'https://www.openstreetmap.org/copyright'], ['住所検索は国土地理院', 'https://www.gsi.go.jp/']].flatMap(([name, href]) => [link(name, '', href), ' ']))] }
}
/** 選んだ時間の呼び方。「時間指定」で決めた時は、数字で */
const hoursText = (h, timed) => (!timed && HOURS.find(([x]) => x === h)?.[1]) || minutes(h * 3600)
/** 時間の4択と、「時間指定」で下に出る12時間までのゲージ。動かしている間は描き直さない（指が離れてしまう） */
function hoursChoice() {
  const box = choice('どれぐらい時間をかけて遠回りしたいですか？', HOURS, 'hours', 0, () => { s.timed = false; saveSettings(); draw() }), row = box.lastChild, call = enough(), set4 = HOURS.findIndex(([h]) => h === call)
  if (set4 >= 0) row.children[set4].classList.add('call') // 着ける時間。これを選べばよいと分かるように、点滅させる
  if (s.timed) for (const b of row.children) b.ariaPressed = 'false'
  row.append(el('button', { type: 'button', className: call && set4 < 0 ? 'call' : '', attrs: { 'aria-pressed': !!s.timed, 'data-key': 'timed' }, onclick: () => { s.timed = true; if (call && set4 < 0) s.hours = call; s.error = ''; saveSettings(); draw() } }, el('span', {}, '時間', el('wbr'), '指定')))
  if (!s.timed) return box
  const out = el('output', {}, minutes(s.hours * 3600)), bar = el('input', { type: 'range', min: .5, max: 12, step: .5, value: s.hours, attrs: { 'aria-label': '出かける時間', 'data-key': 'gauge' } })
  const show = () => { bar.style.setProperty('--p', `${(bar.value - .5) / 11.5 * 100}%`); bar.setAttribute('aria-valuetext', out.value = minutes(bar.value * 3600)) }
  bar.oninput = () => { s.hours = +bar.value; show() }
  bar.onchange = () => { saveSettings(); draw() }
  show()
  box.append(el('div', { className: 'gauge' }, out, bar, el('div', { attrs: { 'aria-hidden': 'true' } }, ['30分', '3', '6', '9', '12時間'].map(x => el('span', {}, x)))))
  return box
}
const planChoices = () => [hoursChoice(),
  choice('何で出かけますか？', Object.entries(MODES).map(([k, v]) => [k, v, k]), 'mode')]
/** 緑の札を押した時の小さな画面。時間と乗りものだけ */
/** 決定のボタンの下に置く短い説明 */
/** 一番下の1段。どの画面でも、左が戻る、右が進む */
const duo = (left, right) => el('div', { className: 'duo' }, left, right)
/** 1つ前に戻る、小さなボタン。続けて押して、2つ戻らないように */
const backTo = action => el('button', { type: 'button', className: 'quiet back', onclick: () => { if (Date.now() - opened > 400) { opened = Date.now(); action() } } }, signed('戻る'))
const stepBack = () => backTo(() => (s.trip ? slide : f => f())(backward()))
/** そのさらに下。ふつうは文字だけの「終了してスタート画面に戻る」、重ねて開いた画面では短い説明 */
const ANYTIME = 'この設定は、いつでも変えられます'
const homeLink = (action = finish) => el('button', { type: 'button', className: 'under link', onclick: () => { if (Date.now() - opened > 400) action() } }, '終了してスタート画面に戻る')
function planView() {
  const begin = first(), line = !begin && !deciding, ok = (line ? outline : main)('これでOK', async () => {
    if (Date.now() - opened <= 400) return
    opened = Date.now()
    if (begin) return decide()
    if (await fits()) deciding ? settled() : go('start') // 着けない時間のままなら、この画面で変えてもらう
  })
  return { body: [stepTitle('basic', begin && 1, '基本設定', 'title'), ...planChoices()], bottom: begin ? [note(ANYTIME, 'note any'), ok, homeLink()] : line ? [ok] : [duo(stepBack(), ok)] }
}
const FIND = '住所・地名・お店の名前'
const searchView = () => ({
  body: [pinTitle(), el('form', { className: 'search', onsubmit: e => { e.preventDefault(); lookup() } }, icon('search'),
    el('input', { id: 'q', name: 'search', type: 'search', placeholder: FIND, value: s.text ?? '', enterKeyHint: 'search', autocomplete: 'off', oninput: typing, attrs: { 'aria-label': s.end === 'from' ? '出発地' : '到着地', 'data-key': 'q' } }),
    el('button', { className: 'quiet' }, '検索')),
  s.error && note(s.error, 'note bad'), s.error && main('地図にピンを立てる', () => go('pick')), el('div', { id: 'hints' })],
  bottom: [homeLink()], // 戻るボタンは置かない。下の画面を下げると、旗の画面に戻る
})

/** 旗を少しでも動かしたら、ボタンの言葉を変える。全部を描き直すと、指の動きが途切れてしまう */
const moved = () => { if (still && s.page === 'pick') { still = false; if (s.end === 'where') return; const b = $('bottom').querySelector('.main'); b.replaceChildren(...signed('ここから出発')); b.disabled = false } }
/** 検索の箱の下の、灰色の小さなボタン */
const tags = () => el('div', { className: 'tags' }, [['今いる場所', 'here', locate], s.end === 'where' ? ['出発地', 'pin', () => { moved(); pinTo(leaving()) }] : s.dest && ['到着地', 'flag', () => { moved(); pinTo(s.dest) }], ['ランダム', 'shuffle', anywhere]].filter(Boolean)
  .map(([name, sign, go]) => el('button', { type: 'button', onclick: e => go(e.currentTarget) }, icon(sign), name)))
const pinTitle = id => stepTitle(s.end, s.end === 'from' ? 2 : 3, `${s.end === 'from' ? '出発地' : '到着地'}を決めてください`, id)
function pickView() {
  pins([]); hung = null; fitted = fitKey([]) // 到着地を決める時の出発地のピンは、checkGoalが出す
  const from = s.end === 'from', pin = $('aim')?.firstChild
  if (pin) { pin.className = `pin ${from ? 'from' : 'goal'} named`; pin.replaceChildren(...named(from)) }
  const known = !!leaving(), label = !from ? 'ここにする' : still && known && !s.from ? '今いる場所から出発' : 'ここから出発'
  const done = () => {
    if (Date.now() - opened < 400) return // 前の画面のボタンを続けて2回押した時に、ここまで決まらないように
    if (from && still) startFrom(s.from); else if (!from && home()) arrive(null); else if (!from && still && s.dest) arrive(s.dest); // 前に決めた所のまま
    else choosePoint(map.getCenter())
  }
  const line = note(goalNote()); line.id = 'goalNote'
  const box = el('button', { type: 'button', className: 'search', onclick: () => openSearch(), attrs: { 'aria-label': '名前や住所で探す' } }, icon('search'), FIND)
  return { body: [el('div', { className: 'lead' }, pinTitle('title'),
      from ? note(still && !known && !lost ? '今いる場所を調べています' : '地図を動かして、ピンを合わせてください') : line), box, tags()],
    bottom: [duo(stepBack(), main(label, done, !map || from && still && !known)),
      homeLink()] }
}

/** 選ばなくてもよい設定。時間と乗りものは地図の上の札から、出発地と到着地は長押しか「戻る」で変える */
function options() {
  const motor = s.mode === 'car' || s.mode === 'motorcycle'
  return [s.mode !== 'walk' && choice('楽しみ方', [[false, 'それぞれの場所で観光', 'camera'], [true, `${OUTING[s.mode]}のみ`, 'road']], 'ride'),
    motor && !noHighway(s.mode, nearby()) && el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: s.avoid, onchange: e => { s.avoid = e.target.checked; saveSettings(); drawNav() } }), '高速・有料道路をなるべく使わない'),
    choice(['寄りたい所', el('small', {}, `（${MAX_FEELINGS}つまで）`)], [['', 'おまかせ', 'shuffle'], ...Object.entries(THEMES).map(([k, v]) => [k, v, k])], 'feelings', MAX_FEELINGS),
    choice('休憩', [['cafe', '途中で1か所、カフェに寄る', 'coffee']], 'coffee', 1)]
}

const fromText = () => s.from ? shortName(s.from) : '今いる場所'
const goalText = () => s.dest ? shortName(s.dest) : s.from ? '出発地に戻る' : '今いる場所に戻る'
const chosen = () => [s.mode !== 'walk' && (s.ride ? `${OUTING[s.mode]}のみ` : '各場所で観光'), ...s.feelings.length ? s.feelings.map(k => THEMES[k]) : ['寄る所はおまかせ'], s.coffee.length && 'カフェ',
  !s.avoid && ['car', 'motorcycle'].includes(s.mode) && !noHighway(s.mode, nearby()) && '高速も使う'].filter(Boolean)
const optionText = () => chosen().join('、')
/** 確認の画面。決めたものを全部並べ、直したい所だけ「変更」で直す */
const summary = () => el('ul', { className: 'summary' }, [
  ['plan', '基本設定', `${MODES[s.mode]}・${s.dest ? '片道' : ''}${hoursText(s.hours, s.timed)}`, s.mode],
  ['from', '出発地', fromText(), 'step-leave'], ['where', '到着地', goalText(), 'step-where'],
  ['area', '遠回りするエリア', '地図の緑の丸の中', 'step-area'], ['option', 'オプション設定', chosen().map((x, i, all) => el('span', {}, x + (all[i + 1] ? '、' : ''))), s.feelings[0] ?? 'shuffle'],
].map(([key, name, value, i]) => el('li', {}, pic(i), el('div', {}, el('small', {}, name), el('b', {}, ...[value].flat())),
  el('button', { type: 'button', className: 'quiet', onclick: CHANGE[key], attrs: { 'aria-label': `${name}を変更`, 'data-key': `change-${key}` } }, '変更'))))

function startView() {
  pins(ends())
  const size = `${onlyRide() ? OUTING[s.mode] : `${MODES[s.mode]}で観光`} ${s.dest ? '片道' : ''}${hoursText(s.hours, s.timed)}`
  const head = agreed ? stepTitle('check', 6, '設定を確認してください') : stepTitle('option', 5, 'オプション設定')
  const late = f => () => { if (Date.now() - opened > 500) f() } // 前の画面のボタンを続けて2回押した時に、ここまで進まないように
  const next = () => agreed ? duo(backTo(() => { agreed = false; draw() }), main('この条件でコースを作る', late(build))) : duo(backTo(fixing ? review : unpick), main('これでOK', late(review)))
  $('area')?.replaceChildren(pic(s.mode), size, icon('tune')); $('area')?.setAttribute('aria-label', `${size}。押すと変えられます`)
  return {
    body: [head, !map && note('地図を表示できないため、今いる場所の近くで探します'), ...agreed ? [summary()] : options()],
    bottom: [s.trouble && el('div', { className: 'row' }, [['東京駅から試す', TOKYO], ['バンコクから試す', BANGKOK]].map(([label, p]) => quiet(label, () => { s.start = p; me = null; s.center = p; showMe(p); s.error = ''; s.trouble = false; draw() }))),
      el('div', { id: 'zone' }, stepTitle('area', 4, '遠回りしたいエリアを囲んでください'), note('地図を動かして、緑の丸で囲みます'), duo(backTo(() => { if (!fixing) return decide('where'); s.center = fixing.center; review() }), main('このエリアにする', () => { if (Date.now() - opened > 400) expand() })), homeLink()),
      el('div', { id: 'ready' }, head.cloneNode(true), agreed ? el('p', { className: 'note' }, fromText(), ' → ', goalText()) : note(optionText()), next(), homeLink()),
      next(), homeLink()],
  }
}

/** 初めて開いた時のチュートリアル。中身の絵と言葉は index.html の #guide にある。横にすべらせても進む */
function endGuide() {
  const first = !load('guided', false)
  save('guided', true); opened = Date.now(); go(first ? 'plan' : 'start')
}
function guideView() {
  const slides = el('div', { className: 'slides' }, $('guide').content.cloneNode(true)), last = slides.children.length - 1
  const at = () => Math.round(slides.scrollLeft / slides.clientWidth) || 0
  const next = main('次へ', () => { if (at() < last) slides.scrollTo({ left: (at() + 1) * slides.clientWidth, behavior: 'smooth' }); else if (Date.now() - opened > 500) endGuide() })
  const dots = el('p', { className: 'under dots', attrs: { 'aria-hidden': 'true' } }, [...slides.children].map((_, i) => el('i', { className: i ? '' : 'on' })))
  slides.onscroll = () => {
    const now = at(), label = now === last ? 'はじめる' : '次へ';
    [...dots.children].forEach((d, i) => d.className = i === now ? 'on' : '')
    if (next.textContent !== label) { next.replaceChildren(...signed(label)); opened = Date.now() } // 「次へ」の続けて2回押しで、終わらないように
  }
  return { body: [title('遠回りナビの使い方'), slides], bottom: [next, dots] }
}
const helpView = () => ({
  body: [title('使い方'),
    quiet('絵で見る', () => go('guide')),
    el('ol', { className: 'help' }, ['時間と乗りものを選ぶ', '出発地と到着地を決める', '緑の丸を、行きたい辺りに合わせる', '好きなコースを地図アプリに送る'].map(x => el('li', {}, x))),
    el('div', {}, el('h2', {}, '間違えた時は'), note('「戻る」で、1つずつ戻れます。出発地・到着地・緑の丸は、長押しでも動かせます。')),
    el('div', {}, el('h2', {}, '気をつけること'), note('運転中や歩行中は操作しないでください。自転車では、通れない道や階段を避けてください。'), note('検索した言葉と現在地は、地図の無料サービス（OpenStreetMapや国土地理院など）に送られます。'), note('履歴は、このスマホの中だけに残ります。')),
    quiet('このアプリを友達に教える', () => send('遠回りナビ：時間と場所を選ぶと遠回りコースができて、Googleマップに送れます', PAGE))],
  bottom: [duo(stepBack())],
})

/** 選んだ出発地をGoogleマップに渡す。もう着いていれば渡さない（すぐ案内が始まるように） */
const origin = p => p && !(me && distance(me, p) < 300) ? p : null
/** 選んだ時間と、誤差では済まないくらい違う時の知らせ */
function gap(c) {
  const d = courseTime(c) - c.plan
  return Math.abs(d) >= SLACK && el('p', { className: 'note', id: 'gap' }, d < 0 ? 'ちょっと足りませんでした' : 'ちょっと長くなりました', el('wbr'), '（', el('b', {}, `約${minutes(Math.abs(d))}`), '）')
}
/** 地図アプリへ送り出す前に、知っておいてほしいこと。画面には並べず、送る時のダイアログだけに出す */
const heeds = ([to, , mode, , from]) => [
  mode === 'motorcycle' && !noHighway(mode, to) && '原付・125cc以下は、標識を確認してください',
  mode === 'bicycle' ? '自転車は「徒歩」の案内で開きます\n実際は、もっと早く着きます' : mapsMode(mode, to) !== mode && `この国では、${MODES[mode]}も「${MODES[mapsMode(mode, to)]}」の案内で開きます`,
  from && '出発地に着いてから、案内を始めてください'].filter(Boolean).map(x => el('b', {}, x))
const APPLE = /iPhone|iPad|Macintosh/.test(navigator.userAgent)
/** 「設定」でAppleマップを選んでいても、Appleマップは車しか案内できないので、ほかはGoogleマップに送る */
const wantsApple = () => APPLE && s.maps === 'apple'
/** 地図アプリに送るボタン。押すと、送り出すダイアログを出す。iPhoneで地図アプリが開くのは、本物のリンクを指で押した時だけなので、「いってきます」をリンクにする */
function sendTo(name, trip, onclick) {
  const apple = wantsApple() && appleLink(...trip), app = apple ? 'Appleマップ' : 'Googleマップ', mark = () => icon(apple ? 'apple' : 'google')
  return el('button', { type: 'button', className: 'main send', onclick: () => {
    const yes = link([mark(), words('いってきます')], 'main send', apple || mapsLink(...trip), () => { onclick(); setTimeout(() => $('ask').close(), 100) })
    sure('気をつけて、いってらっしゃい！', [`ここから先は、${app}が案内します。\n${trip[2] === 'walk' ? '' : '安全運転で、'}楽しんできてください`, ...heeds(trip)], yes, null, '戻る')
  } }, mark(), words(name(app)))
}

const stayChoice = (x, i, change) => el('div', { className: 'choice stay', attrs: { role: 'group', 'aria-label': `${x.place.name}に立ち寄るか` } }, [[true, '立ち寄る', 'camera'], [false, '通るだけ', 'road']].map(([on, label, art]) =>
  el('button', { type: 'button', attrs: { 'aria-pressed': on === !!x.stay, 'data-key': `stay-${i}-${on}` }, onclick: () => { if (on !== !!x.stay) change() } }, pic(art), label)))

/** 別のページが開くボタン。最初の画面と同じ、白い枠と矢印 */
const opens = (label, i, href) => link([pic(i), el('span', {}, label), icon('back')], 'tile', href)
const stopRow = (name, detail, mark, place, extra) => el('li', { className: mark === '発' ? 'from' : mark ? '' : 'goal' }, el('span', { className: 'mark' }, mark ?? icon('flag')), el('b', {}, name), place?.about && el('p', { className: 'about' }, place.about), el('small', {}, detail), extra,
  place && el('div', { className: 'links' }, opens('写真と口コミを見る', 'popular', reviewLink(place)), place.wiki && opens('Wikipediaで読む', 'history', place.wiki)))

/** 出発地と到着地の行。お店などの名前と、住所を出す */
const endRow = (start, p, detail, name) => el('li', { className: start ? 'from' : 'goal' }, el('span', { className: 'mark' }, start ? '発' : icon('flag')), el('b', {}, start ? '出発地' : '到着地'),
  (name || p && !isPin(p)) && el('p', { className: 'about' }, name || p.name), p && addressLine(p, true), detail && el('small', {}, detail))

/** シートを引き上げなくても、押せば中身が見えるように */
const moreText = () => high() ? '閉じる' : 'コースの詳細を見る'

/** 着く時刻を、回る順に。最後は到着地 */
const arrivals = c => { let at = c.madeAt; return [...c.stops, { travel: c.finalTravel, stay: 0 }].map(x => { const then = at + x.travel * 1000; at = then + x.stay * 1000; return clock(then, c.madeAt) }) }

function courseView() {
  const c = s.course, stays = c.stops.some(x => x.stay), sights = c.stops.some(x => x.stay && x.place.group !== 'cafe'), swap = i => { const n = toggleStay(c, i); s.courses = s.courses.map(x => x === c ? n : x); s.course = n; draw() }, spent = courseTime, times = arrivals(c)
  pins([...c.from && !c.loop ? [{ ...c.from, ...START }] : [], ...c.stops.map((x, i) => ({ ...x.place, kind: 'stop', mark: String(i + 1) })), { ...c.dest, kind: 'goal' }], s.courses.map(x => ({ path: x.path, color: x.color, on: x === c })))
  return {
    body: [el('div', { className: 'which' }, el('h1', {}, `遠回りコースが${s.courses.length}つできました`), el('div', { className: 'choice courses', attrs: { role: 'group', 'aria-label': 'コースを選ぶ' } }, s.courses.map((x, i) => {
        const b = el('button', { type: 'button', className: 'tall', attrs: { 'aria-pressed': x === c, 'data-key': `course-${i}`, 'aria-label': `コース${i + 1}、${minutes(spent(x))}` }, onclick: () => { s.course = x; keepMade(x); s.sent = ''; draw() } }, el('i', { className: 'line' }), el('b', {}, `コース${i + 1}`), minutes(spent(x)))
        b.style.setProperty('--c', x.color)
        return b
      }), el('button', { id: 'other', type: 'button', className: 'tall', attrs: { 'aria-label': 'コースを再生成する' }, onclick: () => sure('コースを\n再生成しますか？', '同じ条件で、別のコースを作ります', '再生成する', () => find(true)) }, icon('redo'), '再生成'))),
      el('div', { className: 'named' }, el('div', {}, el('h2', { className: 'via' }, c.stops.map(x => x.place.name).join(' → ')), note(`${sights ? `${MODES[c.mode]}で観光` : OUTING[c.mode] + (stays ? '＋コーヒー休憩' : 'のみ')} ・ ${clock(c.madeAt + spent(c) * 1000, c.madeAt)}ごろ${c.loop ? 'に戻る' : '到着'}`), c.extra > 600 ? note(`行き帰りの約${minutes(c.extra)}を含みます`) : gap(c)), bookmark(courseRecord(c), 'top')),
      el('ol', { className: 'stops' }, endRow(true, c.from ?? (c.loop ? { ...c.dest, name: PIN } : c.path?.length && { name: PIN, lat: c.path[0][1], lon: c.path[0][0] }), `${clock(c.madeAt)} 出発`, c.from ? '' : '今いる場所'), c.stops.map((x, i) => stopRow(x.place.name, `${times[i]}ごろ着${x.stay ? ` ・ 滞在${minutes(x.stay)}` : ''}`, String(i + 1), x.place, stayChoice(x, i, () => swap(i)))),
        endRow(false, !c.loop && c.dest, `${times.at(-1)}ごろ着`, c.loop && '出発地に戻ります')),
      note([c.again > .2 && '一部で同じ道を通ります。', (wantsApple() && c.mode === 'car' || c.miss > SAME) && '地図アプリでは、道が少し変わることがあります。', stays ? '時間は目安です。営業時間もご確認ください。' : '時間は目安です。'].filter(Boolean).join('')),
      el('div', { className: 'tools last' }, quiet('友達に送る', () => sendCourse(c)))],
    peek: 1,
    bottom: [duo(quiet('条件を|変更する', again),
      sendTo(app => `${app}に|このコースを送る`, [c.dest, guide(c.path, c.stops, c.mode, c.keep), c.mode, c.avoid, origin(c.from)], depart)),
      homeLink(() => parting(finish, '終了'))],
  }
}

/** 履歴のコースの乗りもの・時間・場所を設定に入れて、作り直せるようにする */
function edit(rec) {
  const mid = k => { const all = rec.stops.map(p => p[k]); return (Math.min(...all) + Math.max(...all)) / 2 }
  closeShared(); s.course = null
  Object.assign(s, { mode: rec.mode, avoid: rec.avoid, from: rec.from ?? null, dest: rec.dest ?? null, center: { lat: mid('lat'), lon: mid('lon') } })
  if (rec.time) s.timed = rec.time > 6 * 3600, s.hours = s.timed ? Math.min(12, Math.round(rec.time / 3600)) : HOURS.map(([h]) => h).reduce((a, b) => Math.abs(b * 3600 - rec.time) < Math.abs(a * 3600 - rec.time) ? b : a)
  saveSettings(); agreed = true; go('start'); raise()
}

function sharedView() {
  const { rec, mine, places, way, route, mode, toDest, path, keep, color, rough } = s.shared, last = places.at(-1), via = s.shared.via ?? (way ? route.slice(0, -1) : guide(path, places.slice(0, -1).map(place => ({ place })), mode, keep)), start = origin(rec.from)
  pins(places.map((p, i) => toDest && p === last ? { ...p, kind: 'goal' } : { ...p, kind: 'stop', mark: String(i + 1) }), [{ path, color: rough ? '#0000' : color, on: !rough }])
  return {
    body: [mine && el('div', { className: 'pair' },
        red('履歴から消す', () => sure('本当に消していいですか？', 'このコースの履歴は、元に戻せません', '消す', () => { setLog(s.log.filter(x => !same(x, rec))); closeShared(); s.course = null; go('log'); s.sent = '履歴を消しました'; drawSay() })),
        quiet('編集する', () => slide(() => edit(rec)))),
      el('div', { className: 'named' }, el('div', {}, !mine && note('送られてきたコース'), el('h1', { className: 'via' }, rec.stops.map(p => p.name).join(' → ')), note(gist(rec))), bookmark(rec)),
      el('ol', { className: 'stops' }, endRow(true, start ?? (me && { ...me, name: PIN }), '', start ? '' : '今いる場所'), places.map((p, i) => toDest && p === last ? endRow(false, rec.dest, '', !rec.dest && '出発地に戻ります') : stopRow(p.name, '', String(i + 1), p)))],
    peek: 1,
    bottom: [duo(!mine ? quiet('自分で|コースを作る', closeShared) : stepBack(),
        sendTo(app => `${app}で|案内を開く`, [route.at(-1), via, mode, rec.avoid, origin(rec.from)], () => { ride(rec); setTrip({ told: true, ...s.trip, rec, made: { path, via, color, dest: toDest ? last : null } }); setTimeout(draw, 100) })),
      homeLink(() => { closeShared(); finish() })],
  }
}

// ---- 下のシート ----
// high＝全部見せる、low＝いつもの高さ、down＝地図を広く見るために下げた所。1段で足りる画面はhighかlowのどちらかとdown
let step = 'low', steps = ['low'], heights = {}, shownStep
const high = () => step === 'high'
function sheet(to) {
  step = to
  document.body.dataset.sheet = to
  if (!pulling) $('sheet').style.transform = '' // 指で動かしている間に描き直しても、指から離れないように
  // 地図は、いつも下の画面の裏（pad）まで広げておく。上げ下げの途中で、地図が消えたり、すき間が見えたりしないように
  const base = document.body.dataset.base, layered = base === 'search' // 検索は旗の画面に重なるだけ。地図には触らない
  const clock = Math.max(0, innerHeight - 60 - heights.high), small = innerHeight <= 700 // 時計の帯の高さ
  // 最初の画面では、上に重ねた画面に隠れない所へ、丸の全体を収める。そこから履歴を開いている間は、そのまま
  if (['plan', 'guide'].includes(s.page)) cover = $('over').firstElementChild.offsetHeight
  const space = innerHeight - cover - clock, legend = $('legend')
  legend.style.bottom = `${cover + 12}px`
  panorama = base === 'start' && (picking() || untold() && s.page !== 'start') && space > 110
  if (base !== 'start' || picking()) legend.hidden = !panorama || !first() || space < 270
  const low = panorama ? cover + 24 + legend.offsetHeight : to === 'down' && base !== 'pick' ? heights.down : heights.low, under = Math.max(0, low - heights.down) // 旗の画面は、下げても旗と地図を動かさない
  const board = 70, room = innerHeight - low - board - clock > 90 // 確認の画面は、丸が小さくなりすぎない時だけ、時計の帯の分も下げる
  const over = panorama ? clock + (first() ? board : 30) : placing() && (to === 'down' || !small && room) || small && base === 'pick' ? board + clock : placing() && !small ? board : 0 // 上の看板の分。丸や旗をその下に置く
  const corner = map?.unproject([0, 0]), mid = map?.getCenter(), tall = map?.getContainer().clientHeight, moving = glide || flying, bound = heading
  if (!layered) for (const [k, v] of Object.entries({ low, pad: under, head: over, down: heights.down })) $('page').style.setProperty(`--${k}`, `${v}px`)
  for (const e of $('body').children) e.inert = to === 'down' && !(kept() && !(kept().compareDocumentPosition(e) & 4))
  drawZone()
  if (to !== 'high') $('body').scrollTop = 0
  $('grip').ariaExpanded = String(to !== 'down')
  $('grip').ariaLabel = to === 'down' ? 'メニューを上げる' : 'メニューを下げて、地図を広く見る'
  $('more').firstChild.textContent = moreText()
  const redone = map && refit()
  if (map && !layered && (under !== pad || over !== head || map.getContainer().clientHeight !== tall)) { // 地図の枠の大きさが変わっても、見えている地図はその場から動かさない。動かすのは、下のframeとfit
    const keep = set && looked && to === 'down' // 見て回っている間は、そのまま
    map.jumpTo({ padding: { top: head = over, left: 0, right: 0, bottom: pad = under } })
    const p = map.project(corner)
    map.panBy([p.x, p.y], { duration: 0 })
    if (base === 'pick') aimAt(bound ?? { center: mid, duration: SLOW.matches ? 0 : 350 }) // 旗の場所は変えない
    if (keep) framed = view(); else if (moving) { framed = 'again'; if (!placing()) { fitted = 'again'; fit() } } // 動いている途中だったら、もう一度動かす
  }
  if (redone) paint()
  if (to !== 'down') looked = false
  if (map) placing() ? frame() : drawRing()
  if (placing()) drawNav() // 看板の言葉を、今していることに合わせる
}
/** 低い段の高さは、見せたい項目（先頭からpeek個、なければ全部）がちょうど収まるように決める */
function measure(peek) {
  const list = $('body').querySelector('.stops'); $('veil').hidden = !list // 立ち寄る順番は少しだけ見せ、薄くなった所に「コースの詳細を見る」を乗せる
  const last = [...$('body').children].slice(0, peek || undefined).at(-1)
  const top = $('sheet').getBoundingClientRect().top - $('body').scrollTop
  const inside = list ? list.getBoundingClientRect().top - top + (innerHeight > 700 ? 128 : 84) : last ? last.getBoundingClientRect().bottom - top : 0
  $('bottom').dataset.zone = set ? 'ready' : 'area'; const zone = placing() ? $('bottom').offsetHeight : 0
  delete $('bottom').dataset.zone
  const full = $('bottom').offsetHeight, hold = kept()
  const want = Math.round(inside + 14 + full), most = $('sheet').offsetHeight
  heights = { high: most, low: Math.min(want, most), down: placing() ? 20 + zone : Math.round(hold ? hold.getBoundingClientRect().bottom - top + 58 : 20) + full } // 58＝続きを少しのぞかせる分。薄く消えるので、まだ下にあると分かる
  drawZone()
  $('sheet').style.setProperty('--room', `${$('bottom').offsetHeight}px`)
  return want > most
}
let pulling = false // 下の画面を、指で上げ下げしている
let peeking, opened = 0, cover = 0, panorama = false // cover＝最初の画面で、地図に重ねた画面の高さ。panorama＝その上の空きに、丸の全体を収めている
/** 段の高さを決め直す。firstなら、いつもの高さに戻す */
function layout(first = false, peek = peeking) {
  peeking = peek
  const tall = measure(peek)
  steps = document.body.dataset.screen === 'search' ? ['high'] : peek ? ['high', 'low', 'down'] : [tall ? 'high' : 'low', 'down']
  sheet(first && placing() && map && !set ? 'down' : first || !steps.includes(step) ? steps.at(-2) ?? 'high' : step) // エリアを決めるまでは、地図を広く見せる
}
// 画面下の余白は、開いた直後は0で後から決まることがある。中身の大きさが変わるたびに測り直さないと、下の項目がボタンに隠れる
const sizes = new ResizeObserver(() => requestAnimationFrame(() => { const old = JSON.stringify(heights); measure(peeking); if (JSON.stringify(heights) !== old) layout() }))
addEventListener('resize', () => layout())
/** キーボードが出ている間は、画面をキーボードより上の見えている所に収める。iPhoneは画面の高さを変えず、上へずらすだけなので */
function fitKeys() {
  const v = visualViewport
  document.body.toggleAttribute('data-keys', document.documentElement.clientHeight - v.height * v.scale > 120)
  $('page').style.setProperty('--pan', `${v.offsetTop}px`); $('page').style.setProperty('--seen', `${v.height}px`)
}
for (const e of ['resize', 'scroll']) visualViewport.addEventListener(e, fitKeys)
function startSheet() {
  const box = $('sheet')
  box.append(el('button', { id: 'gear', type: 'button', onclick: () => go('settings'), attrs: { 'aria-label': '設定' } }, icon('gear')), el('button', { id: 'locate', type: 'button', onclick: locate, attrs: { 'aria-label': '現在地を表示' } }, icon('here')))
  let y0 = null, t0, base, drag
  box.addEventListener('click', e => { if (set && placing() && step === 'down' && !e.target.closest('button, a')) raise() }) // 下げてある時は、余白を押しても広がる。4番（範囲を決める）では、ボタンを押すまで5番へ進まない
  $('grip').onclick = () => searching() ? lowerSearch() : document.body.hasAttribute('data-drag') ? rise() : zoning() ? null : lowered() ? raise() : sheet(step === 'down' ? steps.at(-2) : step === 'high' && steps.includes('low') ? 'low' : steps.at(-1))
  const grab = e => {
    if (steps.length < 2 && !searching() || e.touches.length > 1 || zoning()) return
    for (const type of ['touchmove', 'touchend', 'touchcancel']) e.target.addEventListener(type, stray, { passive: false })
    y0 = e.touches[0].clientY; t0 = e.timeStamp; drag = 0; base = new DOMMatrix(getComputedStyle(box).transform).m42
    heights.high = box.offsetHeight // キーボードが出入りして、変わっていることがある
  }
  const move = e => {
    if (y0 == null) return
    const dy = e.touches[0].clientY - y0
    // 広げた時は、中身が一番上にある時だけ下へ引ける
    if (!drag && (Math.abs(dy) < 6 || (high() && (dy < 0 || $('body').scrollTop > 0)))) { if (Math.abs(dy) >= 6) y0 = null; return }
    if (e.cancelable) e.preventDefault()
    drag = dy; pulling = true
    if (dy < 0 && lowered() && !document.body.hasAttribute('data-lift')) { document.body.setAttribute('data-lift', ''); drawZone() }
    box.style.transition = 'none'
    box.style.transform = `translateY(${Math.min(heights.high - heights.down, Math.max(s.page === 'pick' ? 0 : heights.high - heights[steps[0]], base + dy))}px)`
  }
  const end = e => {
    pulling = false; box.style.transition = ''; document.body.removeAttribute('data-lift')
    if (y0 != null && drag) {
      rise()
      // 速く払うか60px以上動かしたら、その向きにある段のうち、離した所に一番近い段へ
      const go = Math.abs(drag) / (e.timeStamp - t0) > .3 || Math.abs(drag) > 60, at = x => heights.high - heights[x]
      const ahead = steps.filter(x => drag < 0 ? at(x) < base - 1 : at(x) > base + 1), off = x => Math.abs(at(x) - base - drag)
      const next = go && ahead.length ? ahead.reduce((a, b) => off(b) < off(a) ? b : a) : step
      if (go && drag > 0 && searching()) lowerSearch()
      else if (go && drag < 0 && !ahead.length && s.page === 'pick') openSearch(false) // 旗の画面をもっと上げると、検索になる
      else sheet(next)
    }
    y0 = null
  }
  // 触った部品が描き直しで入れ替わると、その後の指の動きはboxまで届かない。部品から直に受け取る
  const stray = e => { if (!e.target.isConnected) (e.type === 'touchmove' ? move : end)(e) }
  // 下に重ねたボタンの帯も、下の画面の一部に見えるので、そこからも動かせるように
  for (const part of [box, $('bottom')]) {
    part.addEventListener('touchstart', grab, { passive: true }); part.addEventListener('touchmove', move, { passive: false })
    part.addEventListener('touchend', end); part.addEventListener('touchcancel', end)
  }
  box.addEventListener('wheel', e => { if (step === 'low' && e.deltaY > 0 && steps[0] === 'high') sheet('high') }, { passive: true })
  box.addEventListener('focusin', e => { if (step === 'low' && steps[0] === 'high' && e.target.closest('#body') && e.target.matches(':focus-visible')) sheet('high') })
}

let falling = null
/** 重ねた画面を閉じる。下から出た画面は、下へ下がってから消える */
function lower(box) {
  const card = box.firstElementChild, shut = () => {
    falling?.cancel(); falling = null; box.removeAttribute('data-fall'); card.style.transform = ''
    box.close(); box.dataset.page = ''; card.replaceChildren()
  }
  $('back').style.transform = ''
  if (falling) return
  if (!box.open || box.dataset.side || box.dataset.page === 'guide' || s.page !== 'start' && !card.style.transform || SLOW.matches) return shut()
  box.setAttribute('data-fall', '')
  falling = card.animate({ transform: 'translateY(100%)' }, { duration: 260, easing: 'ease-in', fill: 'forwards' })
  falling.onfinish = shut
}
/** 下から重ねた画面は、指で下げても閉じる。中身が一番上にある時だけ */
function pullOver() {
  const box = $('over'), card = box.firstElementChild
  let y0 = null, t0, drag
  const move = e => {
    if (y0 == null) return
    const dy = e.touches[0].clientY - y0
    if (!drag && dy < 6) { if (dy < -6) y0 = null; return }
    if (e.cancelable) e.preventDefault()
    drag = Math.max(1, dy); card.style.transform = $('back').style.transform = `translateY(${drag}px)`
  }
  const end = e => {
    if (y0 != null && drag) {
      if (e.type === 'touchend' && (drag > 90 || drag / (e.timeStamp - t0) > .4)) shutOver()
      else for (const x of [card, $('back')]) { x.animate([{ transform: x.style.transform }, { transform: 'none' }], { duration: 200, easing: 'ease-out' }); x.style.transform = '' }
    }
    y0 = null
  }
  card.addEventListener('touchstart', e => {
    if (falling || box.dataset.side || s.page === 'guide' || first() || e.touches.length > 1 || card.scrollTop > 0 || e.target.type === 'range') return
    y0 = e.touches[0].clientY; t0 = e.timeStamp; drag = 0
    for (const [type, f] of [['touchmove', move], ['touchend', end], ['touchcancel', end]]) e.target.addEventListener(type, f, { passive: false }) // 途中で描き直されても、触った部品には届き続ける
  }, { passive: true })
}
function drawOver(view) {
  const box = $('over')
  const side = SIDES[s.page] ?? '', moved = box.dataset.page !== s.page
  const home = picking() ? box : $('page') // 時間と乗りものの画面でも、右上のブックマークを押せるように
  if ($('history').parentNode !== home) home.append($('history'))
  box.toggleAttribute('data-first', picking())
  if (!view) { $('sheet').before($('back')); $('page').append($('say'), $('far')); return lower(box) }
  if (falling) { falling.cancel(); falling = null; box.removeAttribute('data-fall') }
  if ($('back').parentNode !== box) box.append($('back'), $('say'), $('far')) // 重ねた画面の外は押せなくなるので、戻るボタンとお知らせを中へ移す
  box.dataset.side = side; box.dataset.page = s.page
  if (s.page === 'guide' && !moved) return // 位置が分かった時などの描き直しで、1枚目に戻らないように
  $('title')?.removeAttribute('id') // 後ろの画面の見出しではなく、重ねた画面の見出しを読ませる
  const { body, bottom = [] } = view()
  box.firstElementChild.replaceChildren(...[...body, ...bottom].flat().filter(Boolean))
  if (!box.open) {
    box.showModal()
    const from = $('gear').getBoundingClientRect() // 歯車の真ん中から広がるように
    box.style.setProperty('--ox', `${from.x + from.width / 2 - box.offsetLeft}px`); box.style.setProperty('--oy', `${from.y + from.height / 2 - box.offsetTop}px`)
    box.firstElementChild.focus({ preventScroll: true })
  }
  if (moved) box.firstElementChild.scrollTop = 0
}

function draw() {
  const focus = document.activeElement?.dataset?.key, screen = s.shared ? 'shared' : s.course ? 'course' : s.page
  const over = MODALS[screen], base = over ? deciding ? 'pick' : 'start' : screen
  document.body.dataset.screen = screen
  document.body.dataset.base = base
  if (!placing()) rise()
  document.body.style.setProperty('--c', (s.shared ?? s.course)?.color ?? COLORS[0]) // 旗と一覧の線を、地図の道と同じ色に
  document.body.toggleAttribute('data-over', !!over)
  const v = { shared: sharedView, course: courseView, search: searchView, pick: pickView, start: startView }[base]()
  document.body.toggleAttribute('data-fit', !v.peek) // 1段で全部見せる画面
  const flat = a => a.flat().filter(Boolean)
  $('body').replaceChildren(...flat(v.body)); $('bottom').replaceChildren(...flat([v.bottom ?? []]))
  drawNav(); drawFar(); drawSay(); checkGoal()
  if (screen === 'search') showHints()
  showArea(screen === 'course')
  drawOver(over) // 最初の画面では、この高さに合わせて丸を置くので、layoutより先に
  const ready = base === 'course' && base !== shownStep // プレビューは、せり上がらず、初めから半分出た形で切り替わる
  if (ready) $('sheet').style.transition = 'none'
  layout(base !== shownStep, v.peek ?? 0)
  if (ready) { $('sheet').getBoundingClientRect(); $('sheet').style.transition = '' }
  sizes.disconnect()
  for (const e of [$('bottom'), ...$('body').children]) sizes.observe(e, { box: 'border-box' })
  fit()
  frame()
  if (base !== shownStep) $('body').scrollTop = 0
  shownStep = base
  $('busy').hidden = !s.busy; $('busyText').textContent = s.busy
  if (!s.busy) { $('busy').removeAttribute('data-think'); bank(rest()) }
  dress(s.mode) // 選んだ乗りものに乗る。隠れている間に読み込んでおく
  $('page').inert = !!s.busy || Date.now() < calm
  if (focus) ($('over').open ? $('over') : document).querySelector(`[data-key="${focus}"]`)?.focus({ preventScroll: true })
}
/** 新しい版が公開されていたら開き直す。コースを作っている途中や見ている間は、消えないように待つ */
async function renew() {
  const mine = document.querySelector('script[src^="app.js?v="]')?.src.split('v=')[1]
  if (!mine || document.hidden) return // 手元で試している時は、印が付いていない
  const now = (await fetch(location.pathname, { cache: 'no-cache' }).then(r => r.text()).catch(() => '')).match(/app\.js\?v=(\w+)/)?.[1]
  if (!now || now === mine || s.busy || s.course || s.shared || set || asked || placed || s.from || s.dest || s.center || !['start', 'plan'].includes(s.page)) return
  try { if (sessionStorage.renewed === now) return; sessionStorage.renewed = now; sessionStorage.removeItem('seen') } catch { return } // 同じ版では1回だけ
  location.reload()
}
document.addEventListener('visibilitychange', () => { renew(); welcomeBack() })
/** 開いた時は、まず時間と乗りものを聞く。前に選んだものが入っている。初めての時は、その前にチュートリアルを出す */
function welcome() {
  hello.remove()
  if (s.page === 'start' && !s.shared && !s.course && !set) { s.page = load('guided', false) ? 'plan' : 'guide'; draw() }
  welcomeBack() // ページが閉じられていた時
}
const begun = $('begin').dataset.early // 読み込みが終わる前に押していた
$('begin').onclick = () => { if (Date.now() - opened > 500) welcome() } // 「終了する」の続けて2回押しでは始めない
$('tip').after(quiet('作らずに戻る', stop))
$('more').onclick = () => sheet(high() ? 'low' : 'high') // 閉じている時は＋、開いている時は−
$('track').onpointerdown = hop // 枠の外では跳ねない
$('track').onpointerup = $('track').onpointercancel = letGo
addEventListener('popstate', () => { if (location.hash !== hash) return; if ($('ask').open) $('ask').close(); else if (s.busy) stop(); else backward()?.(); drawNav() })
$('ask').onclick = e => { if (e.target === e.currentTarget) e.currentTarget.close() } // 外側を押したら、やめる
$('ask').firstElementChild.append(el('div', { className: 'pair' }),
  el('button', { type: 'button', className: 'shut', attrs: { 'aria-label': '閉じる' }, onclick: () => $('ask').close() }, icon('close')))
const shutOver = () => deciding || untold() || s.page === 'log' ? backward()() : go('start')
$('over').onclick = e => { if (e.target === e.currentTarget && s.page !== 'guide' && !first()) shutOver() } // 外側を押しても閉じる
pullOver()
// 基本設定の間に地図を動かそうとしたら、黒い説明の所で知らせる。指を離して少しすると、元の説明に戻る
const legendText = $('legend').innerHTML
let legendBack
$('over').addEventListener('touchmove', e => {
  if (!picking() || e.target !== e.currentTarget) return
  clearTimeout(legendBack); $('over').setAttribute('data-stuck', ''); $('legend').textContent = 'ここでは、地図は動かせません\n「これでOK」の後で動かせます'
  legendBack = setTimeout(() => { $('over').removeAttribute('data-stuck'); $('legend').innerHTML = legendText }, 2500)
}, { passive: true })
$('over').oncancel = e => { e.preventDefault(); if (s.page === 'guide') endGuide(); else if (first()) finish(); else shutOver() }
$('history').onclick = () => { fromPlan = picking(); go('log') }
const going = s.trip?.rec ? s.trip : null // 地図アプリから戻った時に、ページが閉じられていた
if (!going) setTrip(null)
else if (going.courses) { const c = going.courses[going.i]; Object.assign(s, { courses: going.courses, course: c, center: going.center, from: c.from ?? null, dest: c.loop ? null : c.dest }); set = agreed = true } // 「戻る」で、プレビューに戻れるように
startMap()
startSheet()
going ? open(going.rec, true, going.made) : draw()
receive()
if (begun || document.documentElement.classList.contains('seen')) welcome()
addEventListener('hashchange', receive)
watch()
renew()

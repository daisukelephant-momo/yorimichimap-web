import { plan, refit, radius, buffer, estimate, shortlist, distance } from './planner.js'
import { search, suggest, plain, spots, timeTable, line, mapsLink, noBikeGuide, Trouble } from './services.js'

const THEMES = { water: '水辺', view: '眺めと自然', town: '町歩き' }
const MODES = { car: '車', motorcycle: 'バイク', bicycle: '自転車', walk: '徒歩' }
const BANGKOK = { lat: 13.7466, lon: 100.5347 }
const $ = id => document.getElementById(id)
const load = (k, d) => { try { return JSON.parse(localStorage[k]) ?? d } catch { return d } }
const save = (k, v) => { try { localStorage[k] = JSON.stringify(v) } catch { /* 保存できなくても使える */ } }

const s = {
  hours: 2, feeling: '', mode: 'car', ride: false, avoid: true, ...load('settings', {}),
  dest: null, loop: false, results: [], start: null, course: null, trip: load('trip', null), picking: false, busy: '', error: '', trouble: false,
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
const clock = d => new Date(d).toLocaleTimeString('ja-JP', { hour: 'numeric', minute: '2-digit' })
const minutes = t => {
  const m = Math.round(t / 60)
  return m < 60 ? `${m}分` : `${Math.floor(m / 60)}時間${m % 60 ? `${m % 60}分` : ''}`
}
const quiet = (label, onclick, i) => el('button', { type: 'button', className: 'quiet', onclick }, i && icon(i), label)
const main = (label, onclick, disabled = false) => el('button', { type: 'button', className: 'main', onclick, disabled }, label)
const note = (text, className = 'note') => el('p', { className }, text)
const link = (label, className, href, onclick) => el('a', { className, href, target: '_blank', rel: 'noopener', onclick }, label)

function choice(title, options, key) {
  const id = `c-${key}`
  return el('div', { attrs: { role: 'group', 'aria-labelledby': id } }, el('h2', { id }, title),
    el('div', { className: 'choice' }, options.map(([value, label, i]) =>
      el('button', {
        type: 'button', className: i ? 'tall' : '', attrs: { 'aria-pressed': s[key] === value, 'data-key': `${key}-${value}` },
        onclick: () => {
          s[key] = value; s.error = ''
          save('settings', { hours: s.hours, feeling: s.feeling, mode: s.mode, ride: s.ride, avoid: s.avoid })
          draw()
        },
      }, i && icon(i), label))))
}

// ---- 地図 ----
let map, markers = [], pathData = []
function startMap() {
  const c = s.start ?? BANGKOK
  try {
    map = new maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/liberty', center: [c.lon, c.lat], zoom: 12, attributionControl: { compact: true } })
  } catch { $('map').append(note('地図を表示できませんでした。')); return }
  $('map').append(
    el('button', { id: 'locate', type: 'button', onclick: locate, attrs: { 'aria-label': '現在地を表示' } }, icon('here')),
    el('div', { id: 'aim', attrs: { 'aria-hidden': 'true' } }, el('div', { className: 'pin goal' }, icon('flag'))))
  if (s.start) showMe(s.start)
  map.on('load', () => {
    // 地名を日本語、なければ英語にする
    for (const l of map.getStyle().layers)
      if (l.type === 'symbol' && JSON.stringify(l.layout?.['text-field'] ?? '').includes('name'))
        map.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:ja'], ['get', 'name:en'], ['get', 'name']])
    map.addSource('path', { type: 'geojson', data: feature(pathData) })
    map.addLayer({ id: 'path', type: 'line', source: 'path', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#cc4919', 'line-width': 5 } })
  })
  map.on('click', e => {
    if (s.busy || s.course || s.trip || s.loop) return
    if (s.picking) return map.easeTo({ center: e.lngLat })
    choosePoint(e.lngLat)
  })
}
function choosePoint({ lat, lng }) {
  s.dest = { name: '地図で選んだ場所', lat, lon: lng }
  s.results = []; s.error = ''; s.picking = false
  fitted = fitKey([s.dest]) // 自分で選んだ直後に地図を動かさない
  draw()
}

// ---- 現在地 ----
let me, meMarker, watching
function showMe(p) {
  const first = !me
  me = p
  if (!map) return
  meMarker ??= new maplibregl.Marker({ element: el('div', { className: 'me', attrs: { role: 'img', 'aria-label': '現在地' } }) })
  meMarker.setLngLat([p.lon, p.lat]).addTo(map)
  if (!first) return
  if (shown[0].length) { fitted = ''; pins(...shown) } else if (!s.picking) map.jumpTo({ center: [p.lon, p.lat], zoom: 13 })
}
const spot = p => ({ lat: p.coords.latitude, lon: p.coords.longitude, at: Date.now() })
function watch() {
  if (s.start || watching != null || !navigator.geolocation) return
  watching = navigator.geolocation.watchPosition(p => { if (!s.start) showMe(spot(p)) },
    e => { if (e.code === e.PERMISSION_DENIED) { navigator.geolocation.clearWatch(watching); watching = null } },
    { enableHighAccuracy: true, maximumAge: 30000 })
}
async function locate() {
  s.start = null
  try {
    const p = await here()
    showMe(p); watch()
    map.easeTo({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), 14) })
  } catch (e) { s.error = e.message; draw() }
}
const feature = coordinates => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } })
let shown = [[], []], fitted = ''
const fitKey = (list, path = []) => JSON.stringify([list.map(p => [p.lat, p.lon]), path.length])
function pins(list, path = []) {
  if (!map) return
  shown = [list, path]
  markers.forEach(m => m.remove())
  markers = list.map(p => new maplibregl.Marker({ element: el('div', { className: `pin ${p.kind}` }, p.mark ?? icon('flag')), anchor: 'center' }).setLngLat([p.lon, p.lat]).addTo(map))
  pathData = path
  map.getSource('path')?.setData(feature(path))
  const all = [...list.map(p => [p.lon, p.lat]), ...path]
  const key = fitKey(list, path)
  if (key === fitted) return
  fitted = key
  if (!all.length) return
  if (list.length === 1 && me) all.push([me.lon, me.lat])
  map.resize()
  const b = all.reduce((x, p) => x.extend(p), new maplibregl.LngLatBounds(all[0], all[0]))
  map.fitBounds(b, { padding: { top: 110, bottom: 85, left: 45, right: 45 }, maxZoom: 14, animate: !matchMedia('(prefers-reduced-motion: reduce)').matches })
}

// ---- 動き ----
async function run(label, work) {
  if (s.busy) return
  s.busy = label; s.error = ''; s.trouble = false
  draw()
  try { await work() } catch (e) {
    if (!(e instanceof Trouble)) console.error(e)
    s.error = e instanceof Trouble ? e.message : 'うまくいきませんでした。もう一度お試しください。'
  }
  s.busy = ''
  draw()
}
function here() {
  if (s.start) return Promise.resolve(s.start)
  if (me && Date.now() - me.at < 60000) return Promise.resolve(me)
  return new Promise((ok, no) => {
    const fail = () => { s.trouble = true; no(new Trouble('現在地を使えません。ブラウザの設定で位置情報を許可するか、バンコク中心で試してください。')) }
    if (!navigator.geolocation) return fail()
    navigator.geolocation.getCurrentPosition(p => ok(spot(p)), fail, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 })
  })
}
const onlyRide = () => s.ride && s.mode !== 'walk'

const find = () => run('寄り道を探しています', async () => {
  const o = await here(), dest = s.loop ? { name: '出発した場所', ...o } : s.dest
  const ride = onlyRide(), detour = s.hours * 3600, now = new Date()
  const center = { lat: (o.lat + dest.lat) / 2, lon: (o.lon + dest.lon) / 2 }, r = radius(detour, s.mode, ride)
  if ((s.mode === 'walk' || s.mode === 'bicycle') && estimate(o, dest, s.mode) > 3 * 3600)
    throw new Trouble(`${MODES[s.mode]}では遠すぎます（直線で約${Math.round(distance(o, dest) / 1000)}km）。車かバイクにするか、近い行き先を選んでください。`)
  const themes = s.feeling ? [s.feeling] : Object.keys(THEMES).sort(() => Math.random() - .5)
  for (const theme of themes) {
    const places = shortlist(await spots(theme, center, r), o, dest, { mode: s.mode, ride, detour })
    if (!places.length) continue
    const times = await timeTable([o, dest, ...places], s.mode, s.avoid), direct = times[0][1]
    if (!Number.isFinite(direct)) throw new Trouble('行き先までの道が見つかりませんでした。移動手段か行き先を変えてお試しください。')
    const course = plan(places, times, { ride, now, budget: direct + detour, gap: s.mode === 'walk' ? 150 : 500 })
    if (!course) continue
    const path = await line([o, ...course.stops.map(x => x.place), dest], s.mode, s.avoid).catch(() => [])
    s.course = { ...course, theme, dest, ride, mode: s.mode, avoid: s.avoid, loop: s.loop, path, hidden: !s.feeling, start: o, madeAt: +now, arriveBy: +now + (direct + detour + buffer(direct)) * 1000 }
    return
  }
  throw new Trouble('近くに寄れる場所が見つかりませんでした。時間や「どんな感じ」を変えると、見つかることがあります。')
})

const lookup = () => {
  const text = $('q').value.trim()
  if (!text) return
  s.text = text
  return run('検索しています', async () => {
    const c = map?.getCenter()
    s.results = await search(text, c && { lat: c.lat, lon: c.lng })
    if (!s.results.length) throw new Trouble('見つかりませんでした。英語の名前で探すか、地図をタップして選んでください。')
  })
}

// ---- 行き先の候補 ----
let popular = [], loading, typed = 0, timer
const nearby = () => { const c = map?.getCenter(); return me ?? s.start ?? (c ? { lat: c.lat, lon: c.lng } : BANGKOK) }
/** 近くの有名な場所。1週間は覚えておき、サービスに何度も聞かない */
async function loadPopular() {
  const near = nearby(), old = load('popular', null)
  if (old && Date.now() - old.at < 7 * 864e5 && distance(old.near, near) < 5000) { popular = old.places; return }
  if (loading) return
  loading = true
  try {
    popular = (await spots('popular', near, 10000)).slice(0, 60).map(({ name, alias, lat, lon }) => ({ name, alias, lat, lon }))
    save('popular', { at: Date.now(), near, places: popular })
  } catch { /* 候補が出ないだけで、検索はできる */ }
  loading = false
  if ('searching' in document.body.dataset) showHints()
}
const chooseDest = p => {
  s.dest = p; s.results = []; s.text = ''; s.error = ''
  const { name, alias, address, lat, lon } = p
  save('recent', [{ name, alias, address, lat, lon }, ...load('recent', []).filter(x => x.name !== name)].slice(0, 5))
  draw()
}
const result = p => el('button', { type: 'button', className: 'result', onclick: () => chooseDest(p) }, el('b', {}, p.name),
  el('small', {}, [me && `${(distance(me, p) / 1000).toFixed(1)}km`, p.address].filter(Boolean).join(' ・ ')))
function showHints(found = []) {
  const key = plain($('q').value), hit = p => plain(`${p.name} ${p.alias ?? ''}`).includes(key), names = new Set()
  const fresh = list => list.filter(p => !names.has(p.name) && names.add(p.name))
  const recent = fresh(load('recent', []).filter(hit)).slice(0, 3), famous = fresh(popular.filter(hit)).slice(0, key ? 5 : 8), more = fresh(found)
  const part = (title, list) => list.length ? [note(title), ...list.map(result)] : []
  $('hints').replaceChildren(quiet('閉じる', draw), ...part('最近選んだ場所', recent), ...part('近くの有名な場所', famous), ...part('ほかの候補', more),
    ...!key && loading ? [note('近くの有名な場所を調べています')] : [])
}
function openSearch() {
  if ('searching' in document.body.dataset) return
  document.body.dataset.searching = ''
  scrollTo(0, 0)
  loadPopular()
  showHints()
}
/** 打つ手が止まってから聞く */
function typing() {
  s.text = $('q').value
  const text = s.text.trim(), mine = ++typed
  showHints()
  clearTimeout(timer)
  if (text.length < 2) return
  timer = setTimeout(async () => {
    const near = nearby(), found = await suggest(text, near).catch(() => [])
    if (mine === typed && 'searching' in document.body.dataset) showHints(found.filter(p => distance(near, p) < 200000))
  }, 400)
}

const setTrip = t => { s.trip = t; save('trip', t) }
const depart = () => {
  const c = s.course
  setTrip({ dest: c.dest, mode: c.mode, avoid: c.avoid, ride: c.ride, path: c.path, stops: c.stops, arriveBy: c.arriveBy, at: Date.now() })
  s.course = null
  // リンクが開くのを待ってから画面を替える
  setTimeout(draw, 100)
}
const next = () => run('残り時間を計算しています', async () => {
  const t = s.trip, rest = t.stops.slice(1).map(x => x.place)
  let stops = []
  s.message = ''
  const o = await here().catch(() => t.stops[0].place)
  if (rest.length) {
    stops = refit(rest, await timeTable([o, t.dest, ...rest], t.mode, t.avoid), new Date(), (t.arriveBy - Date.now()) / 1000 - 600)
    if (stops.length < rest.length) s.message = `時間に間に合うよう、寄り道を${rest.length - stops.length}か所減らしました。`
  }
  const path = await line([o, ...stops.map(x => x.place), t.dest], t.mode, t.avoid).catch(() => [])
  setTrip({ ...t, stops, path, at: Date.now() })
})
const finish = () => { setTrip(null); s.message = ''; draw() }

// ---- 画面 ----
function home() {
  const ready = s.dest || s.loop
  const top = ready
    ? el('div', { className: 'row' }, el('h1', {}, s.loop ? 'ここに戻ってくる' : s.dest.name), quiet('変更', () => { s.dest = null; s.loop = false; s.error = ''; draw() }))
    : el('div', {},
      el('form', { className: 'search', onsubmit: e => { e.preventDefault(); lookup() } }, icon('search'),
        el('input', { id: 'q', type: 'search', placeholder: 'どこへ行く？', value: s.text ?? '', enterKeyHint: 'search', autocomplete: 'off', onfocus: openSearch, oninput: typing, attrs: { 'aria-label': '行き先' } }),
        el('button', { className: 'quiet' }, '検索')),
      el('div', { className: 'row' },
        quiet('地図で選ぶ', () => { s.picking = true; s.results = []; s.error = ''; draw() }, 'flag'),
        quiet('ここに戻ってくる', () => { s.loop = true; s.results = []; s.error = ''; draw() }, 'loop')),
      el('div', { id: 'hints' }, s.results.map(result)))
  const motor = s.mode === 'car' || s.mode === 'motorcycle'
  const body = [top,
    choice('寄り道の時間', [[1, '1時間'], [2, '2時間'], [3, '3時間'], [5, '半日']], 'hours'),
    choice('どんな感じ？', [['', 'おまかせ', 'shuffle'], ...Object.entries(THEMES).map(([k, v]) => [k, v, k])], 'feeling'),
    choice('移動手段', Object.entries(MODES).map(([k, v]) => [k, v, k]), 'mode'),
    s.mode !== 'walk' && el('div', {}, choice('楽しみ方', [[false, '降りて観光', 'camera'], [true, '走るだけ', 'road']], 'ride'),
      note(s.ride ? '止まらずに、選んだ時間いっぱい遠回りします' : '着いた場所で、20分から1時間ずつ過ごします')),
    motor && el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: s.avoid, onchange: e => { s.avoid = e.target.checked; save('settings', { hours: s.hours, feeling: s.feeling, mode: s.mode, ride: s.ride, avoid: s.avoid }) } }), '高速・有料道路をなるべく使わない'),
    s.mode === 'motorcycle' && note('原付や125cc以下では通れない道を含むことがあります。標識を確認してください。'),
    note('運転中や歩行中は操作しないでください。検索や現在地は、地図の無料サービス（OpenStreetMapなど）に送られます。')]
  const hint = s.error ? note(s.error, 'note bad') : !ready ? note('先に行き先を選んでください') : !s.feeling && note('寄る場所は、出発するまでひみつです')
  pins(ready && !s.loop ? [{ ...s.dest, kind: 'goal' }] : [])
  return { body, bottom: [hint, s.trouble && quiet('バンコク中心で試す', () => { s.start = BANGKOK; me = null; showMe(BANGKOK); s.error = ''; s.trouble = false; draw() }), main('寄り道を探す', find, !ready)], short: true }
}

function pickView() {
  pins([])
  return {
    body: [el('h1', {}, '地図を動かして、ピンを合わせる')],
    bottom: [quiet('やめる', () => { s.picking = false; draw() }), main('ここに行く', () => choosePoint(map.getCenter()), !map)],
  }
}

const walkGuide = c => c.mode === 'bicycle' && noBikeGuide(c.dest) &&
  note('タイではGoogleマップの自転車案内が使えないため、徒歩の案内で開きます。表示時間は長めに出ます。自転車向きの道は、この画面の地図の線を見てください。')

const stopRow = (name, detail, mark) => el('li', { className: mark ? '' : 'goal' }, el('span', { className: 'mark' }, mark ?? icon('flag')), el('b', {}, name), el('small', {}, detail))

function courseView() {
  const c = s.course, total = c.stops.reduce((t, x) => t + x.travel + x.stay, c.finalTravel)
  pins(c.hidden ? [{ ...c.dest, kind: 'goal' }] : [...c.stops.map((x, i) => ({ ...x.place, kind: 'stop', mark: String(i + 1) })), { ...c.dest, kind: 'goal' }], c.hidden ? [] : c.path)
  const href = mapsLink(c.dest, c.stops.map(x => x.place), c.mode, c.avoid)
  return {
    body: [quiet('条件を変える', () => { s.course = null; draw() }, 'back'),
      el('div', {}, el('h1', {}, c.hidden ? '寄り道は、おたのしみ' : THEMES[c.theme]), note(`${clock(c.madeAt + total * 1000)} ごろ到着 ・ ${c.ride ? '走るだけ' : `${MODES[c.mode]}で観光`} ${minutes(total)}`)),
      el('ol', { className: 'stops' }, c.stops.map((x, i) => stopRow(c.hidden ? `寄り道${i + 1}` : x.place.name, `移動${minutes(x.travel)}${c.ride ? '' : ` ・ 滞在${minutes(x.stay)}`}`, String(i + 1))), stopRow(c.dest.name, `移動${minutes(c.finalTravel)}`)),
      walkGuide(c),
      note(`${c.ride ? '' : '営業時間は要確認です。'}移動時間に渋滞は入っていません。混む時間は長めに見てください。`)],
    bottom: [c.hidden ? quiet('中身を見る', () => { c.hidden = false; draw() }) : quiet('別のコースを探す', find), s.error && note(s.error, 'note bad'),
      link('このコースで出発', 'main', href, depart)],
  }
}

function tripView() {
  const t = s.trip
  let at = t.at ?? Date.now()
  pins([...t.stops.map((x, i) => ({ ...x.place, kind: 'stop', mark: String(i + 1) })), { ...t.dest, kind: 'goal' }], t.path ?? [])
  const rows = t.stops.map((x, i) => {
    const arrive = at + x.travel * 1000
    at = arrive + x.stay * 1000
    return stopRow(x.place.name, `${clock(arrive)} ごろ着${t.ride ? '' : ` ・ ${minutes(x.stay)}くらい過ごす`}`, String(i + 1))
  })
  const sights = !t.ride && t.stops.length > 0
  return {
    body: [s.message && note(s.message, 'note bad'),
      el('div', {}, note(t.ride ? '遠回り中' : '寄り道中'), el('h1', {}, sights ? `次は ${t.stops[0].place.name}` : `${t.dest.name}へ`)),
      el('ol', { className: 'stops' }, rows, stopRow(t.dest.name, `${clock(t.arriveBy)} ごろまでに到着`)),
      walkGuide(t),
      note(sights ? '寄り道はすべてGoogleマップに渡してあり、この画面を触らなくても案内は続きます。予定がずれたら「次の寄り道へ」を押すと、残りを組み直します。' : '案内はGoogleマップで続きます。この画面を触る必要はありません。'),
      el('div', { className: 'stack' }, sights && t.stops.length > 1 && quiet('残りをやめて、まっすぐ行き先へ', () => { setTrip({ ...t, stops: [], path: [] }); draw() }),
        sights && quiet('寄り道を終わる', finish))],
    bottom: [s.error && note(s.error, 'note bad'), sights ? quiet(t.stops.length > 1 ? '次の寄り道へ' : '行き先へ向かう', next) : quiet('寄り道を終わる', finish),
      link('Googleマップで案内を開く', 'main', mapsLink(t.dest, t.stops.map(x => x.place), t.mode, t.avoid))],
  }
}

function draw() {
  const focus = document.activeElement?.dataset?.key, screen = s.trip ? 'trip' : s.course ? 'course' : s.picking ? 'pick' : 'home'
  const moved = document.body.dataset.screen !== screen
  document.body.dataset.screen = screen
  delete document.body.dataset.searching
  const v = { trip: tripView, course: courseView, pick: pickView, home }[screen]()
  const flat = a => a.flat().filter(Boolean)
  $('body').replaceChildren(...flat(v.body)); $('bottom').replaceChildren(...flat(v.bottom))
  if (moved) scrollTo(0, 0)
  $('busy').hidden = !s.busy; $('busyText').textContent = s.busy
  $('page').inert = !!s.busy
  if (focus) document.querySelector(`[data-key="${focus}"]`)?.focus()
}
startMap()
draw()
watch()

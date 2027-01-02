// コースを作っている間のおまけ。枠の中を押すとカタツムリが跳ねて、コインを取り、穴と石ころをよける。長さはpx、高さは地面から
export const PACE = { motorcycle: 310, car: 290, bicycle: 220, walk: 150 } // 1秒に進む長さ
const TALL = 116, JUMP = 705, FALL = 2400 // カタツムリの背、跳ねる強さ、落ちる強さ。押し続けると約100px、0.6秒跳ぶ
const SMALL = 40, CUT = 100 // 指を離すと上がる勢いをCUTまで落とす。どんなに短く押しても、SMALLまでは跳ぶ（約50px、0.3秒）
const AT = .32 // カタツムリの場所。左に寄せて、先が見えるようにする
const LOW = { hole: 6, stone: 20 }, LOSE = 2 // これより低いと、穴に落ちる・石に当たる。その時に落とすコインの数
const UPS = [5, 10, 20], BIG = [[50, 1.4], [100, 1.9], [200, 2.7]], GIANT = 300 // UPSの枚数で見た目が1段ずつ強くなり、BIGの枚数で体が大きくなる（倍）。GIANTで画面いっぱい
const FASTER = .06, GLIDE = .18, RELOAD = .8, SHOT = 620, PULL = 150 // PULL＝磁石が届く長さ
// 変身。1段上がるたびに、まだなっていない中から1つ。前の力は残る。［名前、能力、出やすさ］。出やすさが3以下はレア、1以下は激レア
export const FORMS = {
  speed: ['スピード', '速くなったよ！', 6], rocket: ['ロケット', '空中でもう1回タップで、ミサイル！', 6],
  magnet: ['じしゃく', 'コインを引き寄せるよ！', 6], frog: ['カエル', '穴に落ちても、跳ね返るよ！', 6], ninja: ['忍者', '空中でもう1回タップで、2段ジャンプ！', 6],
  knight: ['騎士', '石ころをこわすと、コインになるよ！', 3], wizard: ['魔法使い', '石ころが、コインに変わるよ！', 3], pirate: ['海賊', '取ったコインが2倍！', 3],
  bunny: ['うさぎ', 'ジャンプが、もっと高くなるよ！', 6], astronaut: ['宇宙飛行士', 'ふわふわ、ゆっくり下りるよ！', 6],
  angel: ['天使', '落ちても、コインがへらないよ！', 6], robot: ['ロボット', '腕がのびて、高いコインにも届くよ！', 6], cat: ['まねきねこ', 'ときどき、5枚分の大きなコインが出るよ！', 6],
  santa: ['サンタ', '空から、コインがふってくるよ！', 3], miner: ['穴ほり名人', '穴に落ちると、コインを3枚ほり出すよ！', 3],
  thunder: ['雷さま', '雷が、穴も石ころもふき飛ばすよ！', 1.5], hero: ['ヒーロー', '空中で、何回でもジャンプできるよ！', 1.5], ghost: ['おばけ', '穴も石ころも、すりぬけるよ！', 1],
  king: ['王さま', '押し続けると、羽で長く飛べるよ！', 1.5], dragon: ['ドラゴン', '火の玉が、自動で飛んでいくよ！', 1],
}
const has = (g, form) => g.forms.includes(form)
const worth = c => c.big ? 5 : 1
/** コインを1枚流す。まねきねこなら、4枚に1枚は大きい */
const coin = (g, x, y, random) => g.things.push({ x, kind: 'coin', y, big: has(g, 'cat') && random() < .25 })
/** 空中にいる時間が長くなる変身の分だけ、次のものまでの間を空ける（秒） */
const floats = g => (has(g, 'bunny') ? .1 : 0) + (has(g, 'astronaut') ? .12 : 0)
/** 次の変身を、出やすさに合わせて選ぶ */
export function draw(had, dice = Math.random) {
  const left = Object.entries(FORMS).filter(([k]) => !had.includes(k))
  let n = dice() * left.reduce((t, [, f]) => t + f[2], 0)
  return left.find(([, f]) => (n -= f[2]) < 0)?.[0] ?? left[0][0]
}
/** 今の速さ。強くなるほど少しずつ、スピードに変身するとぐっと速く */
const speedOf = g => g.base * (1 + FASTER * g.forms.length) * (has(g, 'speed') ? 1.2 : 1)
const WHEEL = { bicycle: 23.7, motorcycle: 20.3, car: 13.2 } // タイヤの半径。道を進んだ分だけ回す
const SPACE = 44 // コインだらけの時の、コインの間
/** その回の遊び方。100回に1回は大群（herd）、40回に1回はコインだらけ（rich）、20回に1回は雨の日（rain） */
export const luck = (n = Math.random()) => n < 1 / 100 ? 'herd' : n < 1 / 100 + 1 / 40 ? 'rich' : n < 1 / 100 + 1 / 40 + 1 / 20 ? 'rain' : ''
const PALS = 4, MOST_PALS = 16, FRIEND = 6 // 大群の、初めの仲間の数と、いちばん多い数。コインFRIEND枚ごとに1匹ふえる
/** 大群の仲間。場所と大きさはばらばらで、変身は1匹ずつ違う */
const pal = (g, i) => ({ x: g.width * .68 * ((.1 + i * .618) % 1), size: .42 + .3 * (i * .37 % 1), form: Object.keys(FORMS)[i * 7 % 20], up: 0, speed: 0, wait: 0 })
// things＝流れてくるもの、level＝今の強さ（コインを落としても、遊び終わるまで下がらない）、run＝続けて出すコインの残り、turn＝タイヤが道を転がった長さ、hurt＝落ちたり当たったりして止まっている残りの秒数。on＝1度でも跳ねた
// kind＝遊び方、slide・push＝雨の日に、着地して前へすべった長さと勢い、most＝一番多かった枚数、size＝今の体の大きさ（倍）、full＝画面いっぱいの大きさ、x＝体の真ん中（大きくなるほど画面の真ん中へ寄る）
export function begin(mode, width, height = 0, kind = '') {
  const rich = kind === 'rich', at = width * AT, big = BIG.map(([n]) => n)
  const herd = kind === 'herd', pace = rich ? 280 : herd ? 300 : PACE[mode] * (kind === 'rain' ? 1.4 : 1)
  const g = { pace, base: pace, shots: [], cool: 0, width, height, at, x: at, up: 0, speed: 0, gap: 0, held: false, things: [], run: 0, turn: 0, got: 0, most: 0, level: 0, hurt: 0, forms: [], next: draw([]), on: false, kind, slide: 0, push: 0, size: 1, full: Math.max(1, height / TALL), pals: [], wave: 0, sky: 0, bolt: 0, bolts: 0, lost: 0, ups: [...rich ? [] : UPS, ...big, GIANT] }
  if (rich) { let x = at + 90; for (; x < width + 30; x += SPACE) column(g, x); g.gap = x - width - 30 }
  if (herd) for (let i = 0; i < PALS; i++) g.pals.push(pal(g, i))
  return g
}
/** 下から上まで、コインを1列 */
function column(g, x) { g.odd = !g.odd; for (let y = g.odd ? 28 : 28 + SPACE / 2; y < g.height; y += SPACE) g.things.push({ x, kind: 'coin', y }) }
export function jump(g) {
  if (g.done || g.hurt) return
  g.pals.forEach((p, i) => { p.wait ||= .04 + i * .035 }) // 少しずつ遅れて、みんなも跳ぶ
  if (!g.up) g.speed = JUMP * (has(g, 'bunny') ? 1.18 : 1)
  else {
    if (has(g, 'hero') || has(g, 'ninja') && !g.twice) { g.twice = true; g.speed = JUMP * .8 }
    if (has(g, 'rocket') && !g.cool) shoot(g)
  }
  g.on = g.held = true
}
const shoot = (g, fire = false) => { g.cool = fire ? RELOAD * 2 : RELOAD; g.shots.push({ x: g.x + 50 * g.size, y: g.up + 50 * g.size, fire }) }
function gain(g, n) {
  g.got += has(g, 'pirate') ? n * 2 : n; g.most = Math.max(g.most, g.got)
  while (g.kind === 'herd' && g.pals.length < Math.min(MOST_PALS, PALS + Math.floor(g.most / FRIEND))) g.pals.push(pal(g, g.pals.length))
  if (!(g.got >= g.ups[g.level])) return
  g.level++
  if (g.forms.length < UPS.length) { g.forms.push(g.next); g.next = draw(g.forms) }
}
/** ミサイル。先の穴か石ころへ向かい、当たるとコイン2枚。途中のコインも取る */
function fly(g, dt) {
  g.cool = Math.max(0, g.cool - dt)
  if (has(g, 'dragon') && !g.cool && g.things.some(c => c.kind !== 'coin' && !c.hit && c.x > g.x + 60 && c.x < g.width)) shoot(g, true)
  for (const s of g.shots) {
    const go = SHOT * dt, aim = g.things.find(c => c.kind !== 'coin' && !c.hit && c.x > s.x - 20)
    if (aim) s.y += (14 - s.y) * Math.min(1, go / Math.max(go, aim.x - s.x))
    s.x += go
    for (const c of g.things) {
      if (c.hit || Math.abs(c.x - s.x) > 30) continue
      if (c.kind === 'coin') { if (Math.abs(c.y - s.y) < 34) { c.hit = true; gain(g, worth(c)) } } else if (!s.gone) { c.hit = c.boom = s.gone = true; gain(g, 2) }
    }
  }
  g.shots = g.shots.filter(s => !s.gone && s.x < g.width + 40)
}
/** 雷さまの雷と、サンタのコイン */
function weather(g, dt, random) {
  if (has(g, 'thunder') && (g.bolt += dt) > 2.5) {
    const all = g.things.filter(c => c.kind !== 'coin' && !c.hit && c.x > g.x + 30 && c.x < g.width)
    if (all.length) { g.bolt = 0; g.bolts++; for (const c of all) { c.hit = c.boom = true; gain(g, 2) } }
  }
  if (has(g, 'santa') && (g.sky += dt) > 1.1) { g.sky = 0; g.things.push({ x: g.width * (.6 + .4 * random()), kind: 'coin', y: g.height, fall: 150 }) }
  for (const c of g.things) if (c.fall) c.y = Math.max(40, c.y - c.fall * dt)
}
/** 指を離した。早く離すほど、低いジャンプになる */
export const release = g => { g.held = false }
/** ゴール。もう跳ねず、何も流れてこない */
export const arrive = g => { g.done = true; g.things = []; g.shots = []; g.gap = Infinity }
/** 1回遊んだ後の記録。best＝1回でいちばん多く持った数（後で落としても残る）、total＝今までの合計 */
export const tally = ({ best, total }, { got, most }) => ({ best: Math.max(best, most), total: total + got })
/** 前の最高を超えたか。初めて遊んだ時は、比べるものがないので出さない */
export const beaten = (g, best) => best > 0 && g.most > best
/** dt秒だけ進める。コインは1〜3枚続き、高い所のものは長く押さないと届かない。穴と石ころは、1度跳ねてから出てくる（遊ばない人の邪魔をしない） */
export function step(g, dt, random = Math.random) {
  if (!g.held && g.up > SMALL) g.speed = Math.min(g.speed, CUT)
  const air = g.up
  g.up = Math.min(Math.max(110, g.height - 70), Math.max(0, g.up + g.speed * dt)); g.speed = g.up ? g.speed - FALL * (g.speed >= 0 ? 1 : has(g, 'king') && g.held ? GLIDE : has(g, 'astronaut') ? .5 : 1) * dt : 0
  if (!g.up) g.twice = false
  g.pace = speedOf(g)
  const go = g.hurt ? 0 : g.pace * dt
  if (!g.done) g.turn += go / g.size
  g.hurt = Math.max(0, g.hurt - dt)
  const want = g.most >= GIANT ? g.full : Math.min(g.full, BIG.findLast(([n]) => g.most >= n)?.[1] ?? 1)
  g.size += (want - g.size) * Math.min(1, dt * 5)
  if (g.kind === 'rain') { // 着地すると前へすべり、ゆっくり元の所へ戻る
    if (air && !g.up) g.push += g.pace
    g.push -= (g.slide * 22 + g.push * 4.2) * dt; g.slide += g.push * dt
  }
  g.x = g.at + g.slide + (g.size > 1 ? (g.width / 2 - g.at) * (g.size - 1) / (g.full - 1) : 0)
  for (const p of g.pals) {
    if (p.wait > 0 ? (p.wait -= dt) <= 0 : !p.up && random() < dt * .5) { p.wait = 0; if (!p.up) p.speed = JUMP * (.55 + p.size * .6) }
    p.up = Math.max(0, p.up + p.speed * dt); p.speed = p.up ? p.speed - FALL * dt : 0
  }
  for (const c of g.things) {
    c.x -= go
    const friend = !c.hit && g.pals.some(p => Math.abs(c.x - p.x) < 40 * p.size && (c.kind === 'coin' ? TALL * p.size + p.up > c.y - 11 && p.up < c.y + 11 : !p.up))
    if (friend) { c.hit = true; c.boom = c.kind !== 'coin'; gain(g, worth(c)); continue }
    const off = Math.abs(c.x - g.x)
    if (c.hit) continue
    if (c.kind === 'coin' && has(g, 'magnet') && !g.hurt && off < PULL * g.size) { const k = Math.min(1, dt * 7); c.y += (g.up + 55 * g.size - c.y) * k; c.x += (g.x - c.x) * k * .5 }
    if (c.kind === 'coin') { if (off < 34 * g.size && TALL * g.size + g.up + (has(g, 'robot') ? 90 : 0) > c.y - 11 && !(g.kind === 'rich' && g.up > c.y + 11)) { c.hit = true; gain(g, worth(c)) } }
    else if (g.size > 1.2) { if (off < 40 * g.size && g.up < LOW[c.kind]) { c.hit = c.boom = true } } // 大きくなったら、踏みつぶす
    else if (!g.hurt && off < g.pace * .1 && g.up < LOW[c.kind]) {
      if (c.kind === 'stone' && has(g, 'knight')) { c.hit = c.boom = true; gain(g, 1); continue }
      if (c.kind === 'hole' && has(g, 'miner')) { c.hit = c.boom = true; gain(g, 3); continue }
      if (has(g, 'ghost')) continue
      if (c.kind === 'hole' && has(g, 'frog')) { g.up = LOW.hole; g.speed = JUMP; continue }
      c.hit = true; g.hurt = .5; const fall = has(g, 'angel') ? 0 : Math.min(g.got, LOSE); g.got -= fall; g.lost += fall
    }
  }
  g.things = g.things.filter(c => c.x > -40)
  fly(g, dt); weather(g, dt, random)
  if ((g.gap -= go) > 0) return
  const x = g.width + 30
  if (g.kind === 'rich') { column(g, x + g.gap); g.gap += SPACE; return }
  if (g.kind === 'herd') { // コインは波の形で途切れずに。石ころは、みんなでけちらす
    coin(g, x, 112 + 80 * Math.sin(g.wave++ / 2.4), random)
    if (g.on && random() < .22) g.things.push({ x: x + 16, kind: 'stone' })
    g.gap += 36; return
  }
  if (!g.run && g.on && random() < .5) { const kind = random() < .5 ? 'hole' : 'stone'; g.things.push(kind === 'stone' && has(g, 'wizard') ? { x, kind: 'coin', y: 40 } : { x, kind }) }
  else {
    if (!g.run) { g.run = 1 + Math.floor(random() * 3); g.y = random() < .4 ? 186 + random() * 12 : 146 + random() * 18 }
    g.run--; coin(g, x, g.y, random)
  }
  g.gap = g.run ? 30 : 90 + g.pace * ((g.kind === 'rain' ? .45 : .3) + floats(g) + random() * .35) // 跳んで下りて、また跳べるだけの間は必ず空ける
}

/** コインだらけの時は、数が多いので1枚の絵に描く。回っているように、幅を波のように変える */
function painter(track, g, soil) {
  const canvas = document.createElement('canvas'), fine = Math.min(2, devicePixelRatio), high = track.clientHeight, art = new Image(), pen = canvas.getContext('2d')
  canvas.width = g.width * fine; canvas.height = high * fine; track.prepend(canvas); pen.scale(fine, fine)
  const paint = now => {
    pen.clearRect(0, 0, g.width, high)
    if (!art.complete) return
    for (const c of g.things) {
      if (c.hit) c.since ??= now
      const gone = c.hit ? (now - c.since) / 250 : 0 // 取ったコインは、ふくらんで消える
      if (gone >= 1) continue
      const r = 15 * (1 + gone), w = r * (.35 + .65 * Math.abs(Math.cos(now / 300 + c.y / 90)))
      pen.globalAlpha = 1 - gone; pen.drawImage(art, c.x - w, high - soil - c.y - r - gone * 26, w * 2, r * 2)
    }
  }
  art.onload = () => paint(0); art.src = 'coin.webp'
  return paint
}

let game, frame, wait, go // wait＝動きを減らす設定の人の遊び。枠を押すまでは始めない。go＝「よーい」から「スタート！」までの待ち
/** roll-＝車輪の中を抜いた絵。後ろで車輪が回る */
const ART = { speed: 1, rocket: 2, king: 3 } // 段ごとに決まっていた頃の絵の名前
const picture = (mode, form) => `${mode === 'bicycle' || mode === 'motorcycle' ? 'roll' : 'ride'}-${mode}${form ? `-${ART[form] ?? form}` : ''}.webp`
/** 乗りものと変身に合わせた絵。金とリアルのカタツムリが当たった時は、そのまま */
export function dress(mode) {
  const snail = document.querySelector('#rider img'), form = game?.forms.at(-1), src = picture(mode, form)
  if (document.body.matches('.gold, .rare') || snail.getAttribute('src') === src) return
  if (WHEEL[mode]) snail.parentNode.dataset.on = mode; else delete snail.parentNode.dataset.on
  snail.src = src; snail.classList.toggle('up', !!form)
}
export const drop = () => { if (game) release(game) }
export const hop = () => { wait?.(); wait = null; if (game) { jump(game); document.getElementById('track').classList.add('on') } }
/** 次の画面のボタンまで押してしまわないよう、コースが出る少し前に遊びを終わらせる */
export function goal() {
  wait = null; clearTimeout(go)
  document.getElementById('track').classList.remove('ready'); document.getElementById('track').classList.add('goal')
  const cheer = document.getElementById('cheer'), best = !!game && beaten(game, record)
  cheer.classList.toggle('best', best); cheer.textContent = best ? 'ベストレコード！' : 'ゴール！'
  if (best) cheer.append(Object.assign(document.createElement('small'), { textContent: `${record}枚 → ${game.most}枚` }))
  document.getElementById('tip').textContent = `${game?.got && !best ? `コイン${game.got}枚！ ` : ''}もうすぐコースが出ます`
  if (game) arrive(game)
}
let record = 0 // この回を始める前の、最高の枚数
/** 遊びを片付けて、取ったコインの数を返す */
export function rest() { const { got = 0, most = 0, kind } = game ?? {}; cancelAnimationFrame(frame); clearTimeout(go); game = wait = null; document.querySelectorAll('#track > :is(.coin, .hole, .stone, .missile, .pal, canvas)').forEach(c => c.remove()); delete document.getElementById('busy').dataset.kind; document.getElementById('track').classList.remove('oops'); return { got, most, kind } }
export function play(mode, kind = luck(), { best = 0 } = {}) {
  rest()
  const rich = kind === 'rich'
  record = best // 画面に出している「最高取得」と同じ数。これを超えた時だけ知らせる
  document.getElementById('busy').dataset.kind = kind
  const track = document.getElementById('track'), rider = document.getElementById('rider'), purse = document.getElementById('purse'), up = document.getElementById('up'), shown = new Map()
  purse.textContent = 0; rider.style.transform = ''; track.classList.remove('goal', 'on'); document.getElementById('tip').textContent = ''
  track.style.setProperty('--at', `${AT * 100}%`)
  const soil = track.clientHeight - rider.offsetTop - rider.offsetHeight - 11, g = begin(mode, track.clientWidth, track.clientHeight - soil, kind)
  track.style.setProperty('--lap', `${40 / g.pace}s`) // 地面もコインと同じ速さで流す
  document.getElementById('tip').textContent = rich ? 'コインだらけ！ 集めるほど大きくなるよ！' : kind === 'herd' ? '大群モード！ コインを取ると、仲間がふえるよ！' : kind === 'rain' ? '雨の日！ よくすべるけど、いつもより速いよ！' : 'できるまで、コインを集めて遊んでね！'
  const paint = rich && painter(track, g, soil)
  const shout = (text, size = '') => { up.textContent = text; up.className = size; up.getAnimations().forEach(a => a.cancel()); up.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1.1)', offset: .2 }, { opacity: 1, transform: 'none', offset: .8 }, { opacity: 0 }], 1100) }
  /** つまずいた時に、コインがポロンと飛び出して、地面で2回跳ねて転がる */
  const spill = i => {
    const e = document.createElement('i'), side = i % 2 ? -34 : 44; e.className = 'coin lost'; e.style.left = `${g.x}px`; e.style.bottom = `calc(var(--soil) + ${70 * g.size}px)`; track.append(e)
    const at = (k, y, offset, easing) => ({ translate: `${side * k}px ${y}px`, offset, easing }), down = 70 * g.size - 15
    e.animate([at(0, 0, 0, 'ease-out'), at(.4, -58 - i * 12, .24, 'ease-in'), at(.9, down, .5, 'ease-out'), at(1.2, down - 30, .63, 'ease-in'), at(1.5, down, .76, 'ease-out'), at(1.65, down - 9, .83, 'ease-in'), at(1.8, down, .9), { ...at(2.1, down, 1), opacity: 0 }], { duration: 1150, fill: 'both' }).onfinish = () => e.remove()
  }
  track.classList.add('ready') // 始まるまでは、地面もカタツムリも止めておく
  const start = () => { shout('よーい…', 'big'); go = setTimeout(run, 1000) }
  const run = () => {
    game = g; track.classList.remove('ready'); shout(kind === 'herd' ? '大群だー！' : 'スタート！', 'big')
    const plain = document.body.matches('.gold, .rare')
    const ready = () => { if (g.forms.length < UPS.length && !plain) new Image().src = picture(mode, g.next) } // 次の絵だけ先に読み込む
    ready(); let level = 0, forms = 0
    let last = performance.now(), counted = 0, calm = 0, bolts = 0, lost = 0, told = false // calm＝強くなった知らせが消える時、told＝ベストレコードを知らせた
    const tick = now => {
      const air = g.up
      step(g, Math.min(.05, Math.max(0, now - last) / 1000)); last = now
      if (kind === 'rain' && air && !g.up && !g.done) shout('ツルッ！')
      rider.style.transform = `translate(${g.x - g.at}px, ${-g.up}px) scale(${g.size}) rotate(${-g.push * .035}deg)`
      if (WHEEL[mode]) for (const w of rider.querySelectorAll('.wheel')) w.style.transform = `rotate(${g.turn / WHEEL[mode]}rad)`
      for (const p of g.pals) {
        if (!shown.has(p)) { const e = document.createElement('i'), art = new Image(); e.className = 'pal'; art.src = picture('walk', p.form); e.append(art); track.insertBefore(e, rider); shown.set(p, e) }
        shown.get(p).style.transform = `translate(${p.x}px, ${-p.up}px) scale(${p.size})`
      }
      track.classList.toggle('oops', g.hurt > 0)
      if (g.level > level) {
        level = g.level; dress(mode); ready()
        track.style.setProperty('--lap', `${40 / speedOf(g)}s`)
        rider.animate([{ scale: .75, filter: 'brightness(3)' }, { scale: 1.06, filter: 'brightness(1.6)', offset: .45 }, {}], { duration: 450, easing: 'ease-out' })
        const turned = g.forms.length > forms && FORMS[g.forms.at(-1)], rare = turned?.[2] <= 1 ? '激レア！ ' : turned?.[2] <= 3 ? 'レア！ ' : ''
        forms = g.forms.length
        const [name, how] = turned ? [`${turned[0]}！`, rare + turned[1]] : [g.most >= GIANT ? '巨大化！！' : 'でっかくなった！', '大きいと、穴も石もへっちゃら！']
        shout(name, turned ? 'turn' : ''); document.getElementById('tip').textContent = how
        calm = now + 1100
      }
      for (; lost < g.lost; lost++) spill(g.lost - lost) // こぼしたコイン
      if (g.bolts > bolts) { bolts = g.bolts; track.animate([{ filter: 'brightness(2.2)' }, { filter: 'none' }, { filter: 'brightness(1.7)' }, {}], 320); shout('ゴロゴロ、ドーン！') }
      if (!told && now > calm && beaten(g, record)) { told = true; shout('ベストレコード！') }
      if (rich) { paint(now); if (g.got !== counted) purse.textContent = counted = g.got }
      else for (const c of g.things) {
        const coin = c.kind === 'coin'
        if (!shown.has(c)) { const e = document.createElement('i'); e.className = c.big ? 'coin big' : c.kind; if (c.kind === 'hole') e.style.width = `${Math.max(46, g.pace * .2)}px`; track.append(e); shown.set(c, e) }
        const e = shown.get(c)
        if (c.hit && !e.classList.contains('got')) {
          e.classList.add('got'); purse.textContent = g.got
          if (c.boom) { e.style.width = ''; e.classList.add('boom') }
          purse.animate(coin || c.boom ? [{ transform: 'scale(1.35)' }, {}] : [{ color: '#b93226', transform: 'translateX(-5px)' }, { color: '#b93226', transform: 'translateX(5px)' }, { color: '#b93226' }, {}], coin || c.boom ? 200 : 500)
          if (!coin && !c.boom) rider.animate(c.kind === 'hole' ? [{}, { translate: '8px 34px', rotate: '24deg', offset: .25 }, { translate: '8px 30px', rotate: '20deg', offset: .6 }, { translate: '0 -14px', rotate: '-6deg', offset: .85 }, {}] : [{}, { translate: '-8px -12px', rotate: '12deg', offset: .25 }, { translate: '-4px 0', rotate: '-7deg', offset: .6 }, {}], { duration: 500, easing: 'ease-out' })
        }
        if (!coin || !c.hit) e.style.left = `${c.x}px`
        if (coin && !c.hit) e.style.bottom = `calc(var(--soil) + ${c.y}px)` // 磁石で動く
      }
      for (const s of g.shots) {
        if (!shown.has(s)) { const e = document.createElement('i'); e.className = s.fire ? 'missile fire' : 'missile'; track.append(e); shown.set(s, e) }
        shown.get(s).style.transform = `translate(${s.x}px, ${-s.y}px)`
      }
      for (const [c, e] of shown) if (!g.things.includes(c) && !g.shots.includes(c) && !g.pals.includes(c)) { e.remove(); shown.delete(c) }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) wait = start; else start()
}

// コースを作っている間のおまけ。枠の中を押すとカタツムリが跳ねて、コインを取り、穴と石ころをよける。長さはpx、高さは地面から
export const PACE = { motorcycle: 310, car: 290, bicycle: 220, walk: 150 } // 1秒に進む長さ
const TALL = 116, JUMP = 705, FALL = 2400 // カタツムリの背、跳ねる強さ、落ちる強さ。押し続けると約100px、0.6秒跳ぶ
const SMALL = 40, CUT = 100 // 指を離すと上がる勢いをCUTまで落とす。どんなに短く押しても、SMALLまでは跳ぶ（約50px、0.3秒）
const AT = .32 // カタツムリの場所。左に寄せて、先が見えるようにする
const LOW = { hole: 6, stone: 20 }, LOSE = 2 // これより低いと、穴に落ちる・石に当たる。その時に落とすコインの数
const UPS = [5, 10, 20], BIG = [[50, 1.4], [100, 1.9], [200, 2.7]], GIANT = 300 // UPSの枚数で見た目が1段ずつ強くなり、BIGの枚数で体が大きくなる（倍）。GIANTで画面いっぱい
// 見た目の段ごとの力。1＝速い、2＝空中でもう一度押すとミサイル、3＝羽（押し続けると、ゆっくり下りる）。前の段の力は残る
const FAST = [1, 1.15, 1.25, 1.35], GLIDE = .18, RELOAD = .8, SHOT = 620
const POWERS = [, ['スピードアップ！', '速くなったよ！'], ['ミサイル！', '空中でもう一度タップすると、ミサイルが飛ぶよ！'], ['羽がはえた！', '押し続けると、羽で長く飛べるよ！']]
const power = g => Math.min(3, g.level)
const WHEEL = { bicycle: 23.7, motorcycle: 20.3, car: 13.2 } // タイヤの半径。道を進んだ分だけ回す
const SPACE = 44 // コインだらけの時の、コインの間
/** その回の遊び方。40回に1回はコインだらけ（rich）、20回に1回は雨の日（rain） */
export const luck = (n = Math.random()) => n < 1 / 40 ? 'rich' : n < 1 / 40 + 1 / 20 ? 'rain' : ''
// things＝流れてくるもの、level＝今の強さ（コインを落としても、遊び終わるまで下がらない）、run＝続けて出すコインの残り、turn＝タイヤが道を転がった長さ、hurt＝落ちたり当たったりして止まっている残りの秒数。on＝1度でも跳ねた
// kind＝遊び方、slide・push＝雨の日に、着地して前へすべった長さと勢い、most＝一番多かった枚数、size＝今の体の大きさ（倍）、full＝画面いっぱいの大きさ、x＝体の真ん中（大きくなるほど画面の真ん中へ寄る）
export function begin(mode, width, height = 0, kind = '') {
  const rich = kind === 'rich', at = width * AT, big = BIG.map(([n]) => n)
  const pace = rich ? 280 : PACE[mode] * (kind === 'rain' ? 1.4 : 1)
  const g = { pace, base: pace, shots: [], cool: 0, width, height, at, x: at, up: 0, speed: 0, gap: 0, held: false, things: [], run: 0, turn: 0, got: 0, most: 0, level: 0, hurt: 0, on: false, kind, slide: 0, push: 0, size: 1, full: Math.max(1, height / TALL), ups: [...rich ? [] : UPS, ...big, GIANT] }
  if (rich) { let x = at + 90; for (; x < width + 30; x += SPACE) column(g, x); g.gap = x - width - 30 }
  return g
}
/** 下から上まで、コインを1列 */
function column(g, x) { g.odd = !g.odd; for (let y = g.odd ? 28 : 28 + SPACE / 2; y < g.height; y += SPACE) g.things.push({ x, kind: 'coin', y }) }
export function jump(g) {
  if (g.done || g.hurt) return
  if (!g.up) g.speed = JUMP
  else if (power(g) >= 2 && !g.cool) { g.cool = RELOAD; g.shots.push({ x: g.x + 50 * g.size, y: g.up + 50 * g.size }) }
  g.on = g.held = true
}
function gain(g, n) { g.got += n; g.most = Math.max(g.most, g.got); if (g.got >= g.ups[g.level]) g.level++ }
/** ミサイル。先の穴か石ころへ向かい、当たるとコイン2枚。途中のコインも取る */
function fly(g, dt) {
  g.cool = Math.max(0, g.cool - dt)
  for (const s of g.shots) {
    const go = SHOT * dt, aim = g.things.find(c => c.kind !== 'coin' && !c.hit && c.x > s.x - 20)
    if (aim) s.y += (14 - s.y) * Math.min(1, go / Math.max(go, aim.x - s.x))
    s.x += go
    for (const c of g.things) {
      if (c.hit || Math.abs(c.x - s.x) > 30) continue
      if (c.kind === 'coin') { if (Math.abs(c.y - s.y) < 34) { c.hit = true; gain(g, 1) } } else if (!s.gone) { c.hit = c.boom = s.gone = true; gain(g, 2) }
    }
  }
  g.shots = g.shots.filter(s => !s.gone && s.x < g.width + 40)
}
/** 指を離した。早く離すほど、低いジャンプになる */
export const release = g => { g.held = false }
/** ゴール。もう跳ねず、何も流れてこない */
export const arrive = g => { g.done = true; g.things = []; g.shots = []; g.gap = Infinity }
/** 1回遊んだ後の記録。best＝1回でいちばん多く持った数（後で落としても残る）、total＝今までの合計、plain＝コインだらけの回を除いた最高（一緒にすると、ふつうの回では二度と超えられない） */
export const tally = ({ best, total, plain = 0 }, { got, most, kind }) => ({ best: Math.max(best, most), total: total + got, plain: kind === 'rich' ? plain : Math.max(plain, most) })
/** 前の最高を超えたか。初めて遊んだ時は、比べるものがないので出さない */
export const beaten = (g, best) => best > 0 && g.most > best
/** dt秒だけ進める。コインは1〜3枚続き、高い所のものは長く押さないと届かない。穴と石ころは、1度跳ねてから出てくる（遊ばない人の邪魔をしない） */
export function step(g, dt, random = Math.random) {
  if (!g.held && g.up > SMALL) g.speed = Math.min(g.speed, CUT)
  const air = g.up
  g.up = Math.max(0, g.up + g.speed * dt); g.speed = g.up ? g.speed - FALL * (power(g) >= 3 && g.held && g.speed < 0 ? GLIDE : 1) * dt : 0
  g.pace = g.base * FAST[power(g)]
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
  for (const c of g.things) {
    c.x -= go
    const off = Math.abs(c.x - g.x)
    if (c.hit) continue
    if (c.kind === 'coin') { if (off < 34 * g.size && TALL * g.size + g.up > c.y - 11 && !(g.kind === 'rich' && g.up > c.y + 11)) { c.hit = true; gain(g, 1) } }
    else if (g.size > 1.2) { if (off < 40 * g.size && g.up < LOW[c.kind]) { c.hit = c.boom = true } } // 大きくなったら、踏みつぶす
    else if (!g.hurt && off < g.pace * .1 && g.up < LOW[c.kind]) { c.hit = true; g.hurt = .5; g.got = Math.max(0, g.got - LOSE) }
  }
  g.things = g.things.filter(c => c.x > -40)
  fly(g, dt)
  if ((g.gap -= go) > 0) return
  const x = g.width + 30
  if (g.kind === 'rich') { column(g, x + g.gap); g.gap += SPACE; return }
  if (!g.run && g.on && random() < .5) g.things.push({ x, kind: random() < .5 ? 'hole' : 'stone' })
  else {
    if (!g.run) { g.run = 1 + Math.floor(random() * 3); g.y = random() < .4 ? 186 + random() * 12 : 146 + random() * 18 }
    g.run--; g.things.push({ x, kind: 'coin', y: g.y })
  }
  g.gap = g.run ? 30 : 90 + g.pace * ((g.kind === 'rain' ? .45 : .3) + random() * .35) // 跳んで下りて、また跳べるだけの間は必ず空ける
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
const picture = (mode, level) => `${mode === 'bicycle' || mode === 'motorcycle' ? 'roll' : 'ride'}-${mode}${level ? `-${level}` : ''}.webp`
/** 乗りものと強さに合わせた絵。金とリアルのカタツムリが当たった時は、そのまま */
export function dress(mode) {
  const snail = document.querySelector('#rider img'), level = Math.min(UPS.length, game?.level ?? 0), src = picture(mode, level)
  if (document.body.matches('.gold, .rare') || snail.getAttribute('src') === src) return
  if (WHEEL[mode]) snail.parentNode.dataset.on = mode; else delete snail.parentNode.dataset.on
  snail.src = src; snail.classList.toggle('up', level > 0)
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
export function rest() { const { got = 0, most = 0, kind } = game ?? {}; cancelAnimationFrame(frame); clearTimeout(go); game = wait = null; document.querySelectorAll('#track > :is(.coin, .hole, .stone, .missile, canvas)').forEach(c => c.remove()); delete document.getElementById('busy').dataset.kind; document.getElementById('track').classList.remove('oops'); return { got, most, kind } }
export function play(mode, kind = luck(), { best = 0, plain = 0 } = {}) {
  rest()
  const rich = kind === 'rich'
  record = rich ? best : plain
  document.getElementById('busy').dataset.kind = kind
  const track = document.getElementById('track'), rider = document.getElementById('rider'), purse = document.getElementById('purse'), up = document.getElementById('up'), shown = new Map()
  purse.textContent = 0; rider.style.transform = ''; track.classList.remove('goal', 'on'); document.getElementById('tip').textContent = ''
  track.style.setProperty('--at', `${AT * 100}%`)
  const soil = track.clientHeight - rider.offsetTop - rider.offsetHeight - 11, g = begin(mode, track.clientWidth, track.clientHeight - soil, kind)
  track.style.setProperty('--lap', `${40 / g.pace}s`) // 地面もコインと同じ速さで流す
  document.getElementById('tip').textContent = rich ? 'コインだらけ！ 集めるほど大きくなるよ！' : kind === 'rain' ? '雨の日！ よくすべるけど、いつもより速いよ！' : 'できるまで、コインを集めて遊んでね！'
  const paint = rich && painter(track, g, soil)
  const shout = (text, big = false) => { up.textContent = text; up.classList.toggle('big', big); up.getAnimations().forEach(a => a.cancel()); up.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1.1)', offset: .2 }, { opacity: 1, transform: 'none', offset: .8 }, { opacity: 0 }], 1100) }
  track.classList.add('ready') // 始まるまでは、地面もカタツムリも止めておく
  const start = () => { shout('よーい…', true); go = setTimeout(run, 1000) }
  const run = () => {
    game = g; track.classList.remove('ready'); shout('スタート！', true)
    const plain = document.body.matches('.gold, .rare')
    const ready = n => { if (n <= UPS.length && !plain) new Image().src = picture(mode, n) } // 次の絵だけ先に読み込む
    ready(1); let level = 0
    let last = performance.now(), counted = 0, calm = 0, told = false // calm＝強くなった知らせが消える時、told＝ベストレコードを知らせた
    const tick = now => {
      const air = g.up
      step(g, Math.min(.05, Math.max(0, now - last) / 1000)); last = now
      if (kind === 'rain' && air && !g.up && !g.done) shout('ツルッ！')
      rider.style.transform = `translate(${g.x - g.at}px, ${-g.up}px) scale(${g.size}) rotate(${-g.push * .035}deg)`
      if (WHEEL[mode]) for (const w of rider.querySelectorAll('.wheel')) w.style.transform = `rotate(${g.turn / WHEEL[mode]}rad)`
      track.classList.toggle('oops', g.hurt > 0)
      if (g.level > level) {
        level = g.level; dress(mode); ready(level + 1)
        track.style.setProperty('--lap', `${40 / (g.base * FAST[power(g)])}s`)
        rider.animate([{ scale: .75, filter: 'brightness(3)' }, { scale: 1.06, filter: 'brightness(1.6)', offset: .45 }, {}], { duration: 450, easing: 'ease-out' })
        const [name, how] = POWERS[level] ?? [g.most >= GIANT ? '巨大化！！' : 'でっかくなった！', '大きいと、穴も石もへっちゃら！']
        shout(name); document.getElementById('tip').textContent = how
        calm = now + 1100
      }
      if (!told && now > calm && beaten(g, record)) { told = true; shout('ベストレコード！') }
      if (rich) { paint(now); if (g.got !== counted) purse.textContent = counted = g.got }
      else for (const c of g.things) {
        const coin = c.kind === 'coin'
        if (!shown.has(c)) { const e = document.createElement('i'); e.className = c.kind; if (coin) e.style.bottom = `calc(var(--soil) + ${c.y}px)`; if (c.kind === 'hole') e.style.width = `${Math.max(46, g.pace * .2)}px`; track.append(e); shown.set(c, e) }
        const e = shown.get(c)
        if (c.hit && !e.classList.contains('got')) {
          e.classList.add('got'); purse.textContent = g.got
          if (c.boom) { e.style.width = ''; e.classList.add('boom') }
          purse.animate(coin || c.boom ? [{ transform: 'scale(1.35)' }, {}] : [{ color: '#b93226', transform: 'translateX(-5px)' }, { color: '#b93226', transform: 'translateX(5px)' }, { color: '#b93226' }, {}], coin || c.boom ? 200 : 500)
          if (!coin && !c.boom) rider.animate(c.kind === 'hole' ? [{}, { translate: '8px 34px', rotate: '24deg', offset: .25 }, { translate: '8px 30px', rotate: '20deg', offset: .6 }, { translate: '0 -14px', rotate: '-6deg', offset: .85 }, {}] : [{}, { translate: '-8px -12px', rotate: '12deg', offset: .25 }, { translate: '-4px 0', rotate: '-7deg', offset: .6 }, {}], { duration: 500, easing: 'ease-out' })
        }
        if (!coin || !c.hit) e.style.left = `${c.x}px`
      }
      for (const s of g.shots) {
        if (!shown.has(s)) { const e = document.createElement('i'); e.className = 'missile'; track.append(e); shown.set(s, e) }
        shown.get(s).style.transform = `translate(${s.x}px, ${-s.y}px)`
      }
      for (const [c, e] of shown) if (!g.things.includes(c) && !g.shots.includes(c)) { e.remove(); shown.delete(c) }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) wait = start; else start()
}

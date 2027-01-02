// コースを作っている間のおまけ。枠の中を押すとカタツムリが跳ねて、コインを取り、穴と石ころをよける。長さはpx、高さは地面から
export const PACE = { motorcycle: 310, car: 290, bicycle: 220, walk: 150 } // 1秒に進む長さ
const TALL = 116, JUMP = 705, FALL = 2400 // カタツムリの背、跳ねる強さ、落ちる強さ。押し続けると約100px、0.6秒跳ぶ
const SMALL = 40, CUT = 100 // 指を離すと上がる勢いをCUTまで落とす。どんなに短く押しても、SMALLまでは跳ぶ（約50px、0.3秒）
const AT = .32 // カタツムリの場所。左に寄せて、先が見えるようにする
const LOW = { hole: 6, stone: 20 }, LOSE = 2 // これより低いと、穴に落ちる・石に当たる。その時に落とすコインの数
const UPS = [5, 10, 20] // この枚数で、見た目が1段ずつ強くなる
// things＝流れてくるもの、level＝今の強さ（コインを落としても、遊び終わるまで下がらない）、run＝続けて出すコインの残り、hurt＝落ちたり当たったりして止まっている残りの秒数。on＝1度でも跳ねた
export const begin = (mode, width) => ({ pace: PACE[mode], width, at: width * AT, up: 0, speed: 0, gap: 0, held: false, things: [], run: 0, got: 0, level: 0, hurt: 0, on: false })
export const jump = g => { if (!g.up && !g.done && !g.hurt) { g.speed = JUMP; g.on = g.held = true } }
/** 指を離した。早く離すほど、低いジャンプになる */
export const release = g => { g.held = false }
/** ゴール。もう跳ねず、何も流れてこない */
export const arrive = g => { g.done = true; g.things = []; g.gap = Infinity }
/** 1回遊んだ後の記録。best＝1回でいちばん多く取った数、total＝今までの合計 */
export const tally = ({ best, total }, got) => ({ best: Math.max(best, got), total: total + got })
/** dt秒だけ進める。コインは1〜3枚続き、高い所のものは長く押さないと届かない。穴と石ころは、1度跳ねてから出てくる（遊ばない人の邪魔をしない） */
export function step(g, dt, random = Math.random) {
  if (!g.held && g.up > SMALL) g.speed = Math.min(g.speed, CUT)
  g.up = Math.max(0, g.up + g.speed * dt); g.speed = g.up ? g.speed - FALL * dt : 0
  const go = g.hurt ? 0 : g.pace * dt
  g.hurt = Math.max(0, g.hurt - dt)
  for (const c of g.things) {
    c.x -= go
    const off = Math.abs(c.x - g.at)
    if (c.hit) continue
    if (c.kind === 'coin') { if (off < 34 && TALL + g.up > c.y - 11) { c.hit = true; g.got++; if (g.got >= UPS[g.level]) g.level++ } }
    else if (!g.hurt && off < g.pace * .1 && g.up < LOW[c.kind]) { c.hit = true; g.hurt = .5; g.got = Math.max(0, g.got - LOSE) }
  }
  g.things = g.things.filter(c => c.x > -40)
  if ((g.gap -= go) > 0) return
  const x = g.width + 30
  if (!g.run && g.on && random() < .5) g.things.push({ x, kind: random() < .5 ? 'hole' : 'stone' })
  else {
    if (!g.run) { g.run = 1 + Math.floor(random() * 3); g.y = random() < .4 ? 186 + random() * 12 : 146 + random() * 18 }
    g.run--; g.things.push({ x, kind: 'coin', y: g.y })
  }
  g.gap = g.run ? 30 : 90 + g.pace * (.3 + random() * .35) // 跳んで下りて、また跳べるだけの間は必ず空ける
}

let game, frame, wait // wait＝動きを減らす設定の人の遊び。枠を押すまでは始めない
/** 乗りものと強さに合わせた絵。金とリアルのカタツムリが当たった時は、そのまま */
export function dress(mode) {
  const snail = document.querySelector('#rider img'), level = game?.level ?? 0, src = `ride-${mode}${level ? `-${level}` : ''}.webp`
  if (document.body.matches('.gold, .rare') || snail.getAttribute('src') === src) return
  snail.src = src; snail.classList.toggle('up', level > 0)
}
export const drop = () => { if (game) release(game) }
export const hop = () => { wait?.(); wait = null; if (game) { jump(game); document.getElementById('track').classList.add('on') } }
/** 次の画面のボタンまで押してしまわないよう、コースが出る少し前に遊びを終わらせる */
export function goal() {
  wait = null
  document.getElementById('track').classList.add('goal')
  document.getElementById('tip').textContent = `${game?.got ? `コイン${game.got}枚！ ` : ''}もうすぐコースが出ます`
  if (game) arrive(game)
}
/** 遊びを片付けて、取ったコインの数を返す */
export function rest() { const got = game?.got ?? 0; cancelAnimationFrame(frame); game = wait = null; document.querySelectorAll('#track > :is(.coin, .hole, .stone)').forEach(c => c.remove()); document.getElementById('track').classList.remove('oops'); return got }
export function play(mode) {
  rest()
  const track = document.getElementById('track'), rider = document.getElementById('rider'), purse = document.getElementById('purse'), up = document.getElementById('up'), shown = new Map()
  purse.textContent = 0; rider.style.transform = ''; track.classList.remove('goal', 'on'); document.getElementById('tip').textContent = ''
  track.style.setProperty('--at', `${AT * 100}%`)
  track.style.setProperty('--lap', `${40 / PACE[mode]}s`) // 地面もコインと同じ速さで流す
  document.getElementById('tip').textContent = 'できるまで、コインを集めて遊んでね！'
  const start = () => {
    const g = game = begin(mode, track.clientWidth), plain = document.body.matches('.gold, .rare')
    const ready = n => { if (n <= UPS.length && !plain) new Image().src = `ride-${mode}-${n}.webp` } // 次の絵だけ先に読み込む
    ready(1); let level = 0
    let last = performance.now()
    const tick = now => {
      step(g, Math.min(.05, Math.max(0, now - last) / 1000)); last = now
      rider.style.transform = `translateY(${-g.up}px)`
      track.classList.toggle('oops', g.hurt > 0)
      if (g.level > level && !plain) {
        level = g.level; dress(mode); ready(level + 1)
        rider.animate([{ scale: .75, filter: 'brightness(3)' }, { scale: 1.06, filter: 'brightness(1.6)', offset: .45 }, {}], { duration: 450, easing: 'ease-out' })
        up.textContent = 'パワーアップ！'; up.getAnimations().forEach(a => a.cancel()); up.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1.1)', offset: .2 }, { opacity: 1, transform: 'none', offset: .8 }, { opacity: 0 }], 1100)
      }
      for (const c of g.things) {
        const coin = c.kind === 'coin'
        if (!shown.has(c)) { const e = document.createElement('i'); e.className = c.kind; if (coin) e.style.bottom = `calc(var(--soil) + ${c.y}px)`; if (c.kind === 'hole') e.style.width = `${Math.max(46, g.pace * .2)}px`; track.append(e); shown.set(c, e) }
        const e = shown.get(c)
        if (c.hit && !e.classList.contains('got')) {
          e.classList.add('got'); purse.textContent = g.got
          purse.animate(coin ? [{ transform: 'scale(1.35)' }, {}] : [{ color: '#b93226', transform: 'translateX(-5px)' }, { color: '#b93226', transform: 'translateX(5px)' }, { color: '#b93226' }, {}], coin ? 200 : 500)
          if (!coin) rider.animate(c.kind === 'hole' ? [{}, { translate: '8px 34px', rotate: '24deg', offset: .25 }, { translate: '8px 30px', rotate: '20deg', offset: .6 }, { translate: '0 -14px', rotate: '-6deg', offset: .85 }, {}] : [{}, { translate: '-8px -12px', rotate: '12deg', offset: .25 }, { translate: '-4px 0', rotate: '-7deg', offset: .6 }, {}], { duration: 500, easing: 'ease-out' })
        }
        if (!coin || !c.hit) e.style.left = `${c.x}px`
      }
      for (const [c, e] of shown) if (!g.things.includes(c)) { e.remove(); shown.delete(c) }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) wait = start; else start()
}

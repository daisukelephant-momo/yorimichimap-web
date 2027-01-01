// コースを作っている間のおまけ。枠の中を押すとカタツムリが跳ねて、流れてくるコインを取れる。長さはpx、高さは地面から
export const PACE = { motorcycle: 190, car: 170, bicycle: 110, walk: 60 } // 1秒に進む長さ
const TALL = 116, JUMP = 520, FALL = 1700 // カタツムリの背、跳ねる強さ、落ちる強さ。約80px跳ぶ
export const begin = (mode, width) => ({ pace: PACE[mode], width, up: 0, speed: 0, gap: 0, coins: [], got: 0 })
export const jump = g => { if (!g.up && !g.done) g.speed = JUMP }
/** ゴール。もう跳ねず、コインも流れてこない */
export const arrive = g => { g.done = true; g.coins = []; g.gap = Infinity }
/** dt秒だけ進める。コインは2〜3枚続いたり、間が空いたりする */
export function step(g, dt, random = Math.random) {
  g.up = Math.max(0, g.up + g.speed * dt); g.speed = g.up ? g.speed - FALL * dt : 0
  for (const c of g.coins) {
    c.x -= g.pace * dt
    if (!c.got && Math.abs(c.x - g.width / 2) < 42 && TALL + g.up > c.y - 11) { c.got = true; g.got++ }
  }
  g.coins = g.coins.filter(c => c.x > -20)
  if ((g.gap -= g.pace * dt) <= 0) {
    const near = g.coins.at(-1), again = near && random() < .5
    g.coins.push({ x: g.width + 15, y: again ? near.y : 142 + random() * 30, got: false })
    g.gap = random() < .5 ? 30 : 110 + random() * 90
  }
}

let game, frame
export const hop = () => { if (game) { jump(game); document.getElementById('track').classList.add('on') } }
/** 次の画面のボタンまで押してしまわないよう、コースが出る少し前に遊びを終わらせる */
export function goal() {
  document.getElementById('track').classList.add('goal')
  document.getElementById('tip').textContent = `${game?.got ? `コイン${game.got}枚！ ` : ''}もうすぐコースが出ます`
  if (game) arrive(game)
}
export function rest() { cancelAnimationFrame(frame); game = null; document.querySelectorAll('.coin').forEach(c => c.remove()) }
export function play(mode) {
  rest()
  const track = document.getElementById('track'), rider = document.getElementById('rider'), purse = document.getElementById('purse'), shown = new Map()
  purse.textContent = 0; rider.style.transform = ''; track.classList.remove('goal', 'on'); document.getElementById('tip').textContent = ''
  track.style.setProperty('--lap', `${40 / PACE[mode]}s`) // 地面もコインと同じ速さで流す
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  document.getElementById('tip').textContent = '枠の中を押すと、ジャンプしてコインを取れます'
  const g = game = begin(mode, track.clientWidth)
  let last = performance.now()
  const tick = now => {
    step(g, Math.min(.05, Math.max(0, now - last) / 1000)); last = now
    rider.style.transform = `translateY(${-g.up}px)`
    for (const c of g.coins) {
      if (!shown.has(c)) { const e = document.createElement('i'); e.className = 'coin'; e.style.bottom = `${c.y}px`; track.append(e); shown.set(c, e) }
      const e = shown.get(c)
      if (c.got && !e.classList.contains('got')) { e.classList.add('got'); purse.textContent = g.got; purse.animate([{ transform: 'scale(1.35)' }, {}], 200) }
      if (!c.got) e.style.left = `${c.x}px`
    }
    for (const [c, e] of shown) if (!g.coins.includes(c)) { e.remove(); shown.delete(c) }
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
}

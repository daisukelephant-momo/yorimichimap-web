import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const code = readFileSync(new URL('./index.html', import.meta.url), 'utf8').match(/<script>([\s\S]*?toAdd[\s\S]*?)<\/script>/)[1]
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) Version/26.0 Mobile/15E148 Safari/604.1'
/** index.html を開いた時に、行き先が変わるか */
function open({ ua = SAFARI, standalone = false, hash = '', session = {}, local = {} } = {}) {
  const got = { to: null }, window = {}
  const box = { window, navigator: { userAgent: ua, standalone }, matchMedia: () => ({ matches: false }), sessionStorage: session, localStorage: local,
    location: { hash, replace: to => { got.to = to } }, document: { documentElement: {} } }
  runInNewContext('var toAdd;' + code.replace('window.toAdd =', 'toAdd = window.toAdd ='), box)
  return { ...got, seen: session.seen }
}
test('スマホのブラウザで開くと、まず「ホーム画面に追加」', () => assert.deepEqual(open(), { to: 'add.html', seen: undefined }))
test('Androidのスマホも同じ', () => assert.equal(open({ ua: 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Chrome/143.0 Mobile Safari/537.36', standalone: undefined }).to, 'add.html'))
test('アイコンから開いた時・パソコン・「このまま見る」を選んだ人には出さない', () => {
  assert.equal(open({ standalone: true }).to, null)
  assert.equal(open({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15' }).to, null)
  assert.equal(open({ session: { stay: '1' } }).to, null)
})
test('友達からのコースと、案内中は止めない', () => {
  assert.equal(open({ hash: '#c=abc' }).to, null)
  assert.equal(open({ local: { trip: '{"x":1}' } }).to, null)
  assert.equal(open({ local: { trip: 'null' } }).to, 'add.html')
})

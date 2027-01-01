// コースをリンクだけで渡す。#より後ろはサーバーに送られない。自分の出発地は入れない。
const clean = (v, n = 80) => typeof v === 'string' ? v.slice(0, n) : ''
const spot = p => [p.name, +p.lat.toFixed(5), +p.lon.toFixed(5), ...(p.id || p.group || (p.local && p.local !== p.name) ? [p.local === p.name ? '' : p.local ?? '', p.id ?? '', p.group ?? ''] : [])]

/** loop（出発した場所に戻る）なら、行き先＝出発地なので入れない */
export function pack({ stops, dest, mode, loop }) {
  const text = JSON.stringify({ m: mode, s: stops.map(x => spot(x.place)), ...(!loop && { d: spot(dest) }) })
  return btoa(String.fromCharCode(...new TextEncoder().encode(text))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

/** 他人が作ったリンクかもしれないので、形を確かめてから使う。おかしければ null */
export function unpack(code) {
  try {
    const { m, s, d } = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))))
    const place = ([name, lat, lon, local, id, group]) => {
      if (!clean(name) || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180) || typeof lat !== 'number' || typeof lon !== 'number') throw 0
      return { name: clean(name), lat, lon, local: clean(local) || clean(name), id: /^Q\d{1,12}$/.test(id) ? id : null, group: clean(group, 20) }
    }
    if (!['car', 'motorcycle', 'bicycle', 'walk'].includes(m) || !s.length || s.length > 9) return null
    return { mode: m, places: [...s, ...(d ? [d] : [])].map(place), toDest: !!d }
  } catch { return null }
}

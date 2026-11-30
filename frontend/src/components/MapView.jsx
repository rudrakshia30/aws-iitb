import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import { getConfig } from '../api.js'
import { CATS } from '../data.js'

const RAJASTHAN = [74.2, 26.6]

const OSM_STYLE = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
}

function styleFor(cfg) {
  if (cfg.mapKey) {
    return `https://maps.geo.${cfg.region}.amazonaws.com/v2/styles/Standard/descriptor?key=${cfg.mapKey}&color-scheme=Light`
  }
  return OSM_STYLE
}

/**
 * points: [{ id, lat, lng, kind, label, number? }]
 * routes: [{ id, line: [[lng, lat], ...], color }]
 */
export default function MapView({ points = [], routes = [], onSelect, selectedId, height = 420 }) {
  const box = useRef(null)
  const map = useRef(null)
  const markers = useRef([])
  const [ready, setReady] = useState(false)
  const [source, setSource] = useState('')

  useEffect(() => {
    let cancelled = false
    getConfig().then((cfg) => {
      if (cancelled || !box.current) return
      setSource(cfg.mapKey ? 'Amazon Location Service' : 'OpenStreetMap')
      const m = new maplibregl.Map({
        container: box.current,
        style: styleFor(cfg),
        center: RAJASTHAN,
        zoom: 5.6,
        attributionControl: { compact: true },
      })
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
      m.on('load', () => !cancelled && setReady(true))
      map.current = m
    })
    return () => {
      cancelled = true
      map.current?.remove()
      map.current = null
    }
  }, [])

  // markers
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    markers.current.forEach((mk) => mk.marker.remove())
    markers.current = points.map((p) => {
      const info = CATS[p.kind] || CATS.heritage
      const el = document.createElement('button')
      el.className = 'pin' + (p.number ? ' pin-numbered' : '')
      el.style.background = p.color || info.color
      el.title = p.label
      el.setAttribute('aria-label', p.label)
      const inner = document.createElement('span')
      inner.textContent = p.number ? String(p.number) : info.icon
      el.appendChild(inner)
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        onSelect?.(p.id)
      })
      return { id: p.id, el, marker: new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(m) }
    })
  }, [points, ready, onSelect])

  // fit the view when the data changes (not on hover)
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    m.resize()
    const coords = [...points.map((p) => [p.lng, p.lat]), ...routes.flatMap((r) => r.line || [])]
    if (coords.length > 1) {
      const b = coords.reduce((acc, c) => acc.extend(c), new maplibregl.LngLatBounds(coords[0], coords[0]))
      m.fitBounds(b, { padding: 48, maxZoom: 13.5, duration: 600 })
    } else if (coords.length === 1) {
      m.flyTo({ center: coords[0], zoom: 14 })
    }
  }, [points, routes, ready])

  // highlight the hovered / selected marker
  useEffect(() => {
    markers.current.forEach((mk) => mk.el.classList.toggle('pin-selected', mk.id === selectedId))
  }, [selectedId, points, ready])

  // routes
  useEffect(() => {
    const m = map.current
    if (!m || !ready) return
    const style = m.getStyle()
    for (const layer of style.layers || []) if (layer.id.startsWith('hv-route-')) m.removeLayer(layer.id)
    for (const id of Object.keys(style.sources || {})) if (id.startsWith('hv-route-')) m.removeSource(id)
    routes.forEach((r, i) => {
      if (!r.line || r.line.length < 2) return
      const id = `hv-route-${i}`
      m.addSource(id, { type: 'geojson', data: { type: 'Feature', geometry: { type: 'LineString', coordinates: r.line } } })
      m.addLayer({
        id,
        type: 'line',
        source: id,
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': r.color || '#7A1F2B', 'line-width': 4, 'line-opacity': 0.85 },
      })
    })
  }, [routes, ready])

  return (
    <div className="map-wrap" style={{ height }}>
      <div ref={box} className="map" />
      {source && <span className="map-source">Map: {source}</span>}
    </div>
  )
}

// Weather-aware planning: 7-day forecast from Open-Meteo (free, no key; only city coordinates are sent).
const memo = new Map()

export function forecast(city) {
  const key = city.id
  if (!memo.has(key)) {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lng}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FKolkata&forecast_days=7`
    memo.set(
      key,
      fetch(url)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d?.daily) return null
          const max = Math.round(Math.max(...d.daily.temperature_2m_max))
          const min = Math.round(Math.min(...d.daily.temperature_2m_min))
          const rain = Math.max(...(d.daily.precipitation_probability_max || [0]))
          return { city: city.name, max, min, rain }
        })
        .catch(() => null),
    )
  }
  return memo.get(key)
}

export function weatherText(w) {
  if (!w) return ''
  const notes = []
  if (w.max >= 35) notes.push('very hot afternoons')
  else if (w.max >= 30) notes.push('warm afternoons')
  if (w.min <= 10) notes.push('cold mornings and nights')
  if (w.rain >= 50) notes.push('rain likely')
  return `${w.city}: ${w.min}-${w.max}°C${notes.length ? ', ' + notes.join(', ') : ', pleasant'}`
}

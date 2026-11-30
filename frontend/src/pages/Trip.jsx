import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api.js'
import Itinerary from '../components/Itinerary.jsx'

export default function Trip() {
  const { id } = useParams()
  const [trip, setTrip] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    api.item(id).then(setTrip).catch((e) => setError(e.message))
  }, [id])
  if (error) return <div className="msg err">Could not load this trip: {error}</div>
  if (!trip) return <div className="spin">Loading trip…</div>
  return (
    <>
      <Link to="/" className="linkish no-print">← Plan your own trip</Link>
      <Itinerary trip={trip} />
    </>
  )
}

import { useSyncExternalStore } from 'react'
import { climateNow, watchClimate } from '../scene/climate'
import PixelIcon from './PixelIcon'
import './WeatherSign.css'

const ICONS = { clear: 'sun', cloudy: 'cloud', overcast: 'cloud', fog: 'fog', rain: 'rain', snow: 'snow', storm: 'storm' }

/** The same in a word or two. */
export function WeatherNow() {
  const { season, sky, says, temp } = useSyncExternalStore(watchClimate, climateNow)
  return (
    <>
      <PixelIcon name={ICONS[sky]} />
      {says ?? season[0].toUpperCase() + season.slice(1)}
      {temp != null && `, ${temp}°C`}
    </>
  )
}

/** The season and the weather the scenery is showing: it's the real weather in Ireland. */
export default function WeatherSign() {
  const { season, sky, says, temp, kmh, windSays } = useSyncExternalStore(watchClimate, climateNow)
  return (
    <p className="weather-sign">
      <PixelIcon name={ICONS[sky]} />
      <span>
        <strong>{season[0].toUpperCase() + season.slice(1)} at the Cliffs of Moher</strong>
        {says && (
          <>
            {' '}
            {says}
            {temp != null && `, ${temp}°C (${Math.round((temp * 9) / 5 + 32)}°F)`} right now
            {windSays && (
              <>
                <br />
                {windSays}, {kmh} km/h ({Math.round(kmh * 0.621)} mph) wind
              </>
            )}
          </>
        )}
      </span>
    </p>
  )
}

import { sayHello } from './daily/arrival' // (first: it looks before a player id is made)
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { playerId } from './daily/api'

sayHello(playerId)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

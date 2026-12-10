import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

const root = createRoot(document.getElementById('root'))
const render = (props = {}) => root.render(<StrictMode><App {...props} /></StrictMode>)

// The share build embeds data/*.csv; this branch is dropped from the normal build.
if (import.meta.env.MODE === 'share') {
  import('./shareData.js').then(({ xwstatsCsv, globalStatsCsv }) =>
    render({ initialCsv: xwstatsCsv, initialGlobalCsv: globalStatsCsv }))
} else {
  render()
}

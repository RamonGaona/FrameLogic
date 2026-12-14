import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { PlatformRoutes } from '../src/app/router/PlatformRoutes.js'
import '../src/design-system/tokens/platform.css'

const root = document.getElementById('platform-root')
if (!root) throw new Error('Falta el contenedor de la plataforma.')

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <PlatformRoutes />
    </BrowserRouter>
  </StrictMode>,
)

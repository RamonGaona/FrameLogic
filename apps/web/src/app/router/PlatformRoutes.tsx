import { lazy, Suspense, useEffect, useRef } from 'react'
import { Route, Routes, useLocation } from 'react-router'
import {
  AuthLayout, PublicLayout, RequireWorkspaceSession, WorkspaceLayout,
} from '../layouts/PlatformLayouts.js'
import { LoadingState } from '../../design-system/components/Feedback.js'
import { ActionLink } from '../../design-system/components/NavLink.js'

const ComponentsPreview = import.meta.env.DEV
  ? lazy(() => import('./ComponentsPreview.js'))
  : null

const pageTitles: Record<string, string> = {
  '/': 'Plataforma',
  '/acceso': 'Iniciar sesión',
  '/registro': 'Solicitar acceso',
  '/acceso/pendiente': 'Solicitud pendiente',
  ...(import.meta.env.DEV ? { '/desarrollo/componentes': 'Primitivas de interfaz' } : {}),
}

function RouteEffects() {
  const { pathname } = useLocation()
  const previousPath = useRef(pathname)

  useEffect(() => {
    const normalizedPath = pathname.toLowerCase().replace(/\/+$/, '') || '/'
    const pageTitle = pageTitles[normalizedPath]
    document.title = (pageTitle ?? 'Página no encontrada') + ' · FrameLogic'
    if (previousPath.current !== pathname) {
      document.getElementById('platform-content')?.focus()
      previousPath.current = pathname
    }
  }, [pathname])

  return null
}

export function PlatformRoutes() {
  return (
    <>
      <RouteEffects />
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={
            <section className="fl-stack">
              <h1>FrameLogic</h1>
              <p className="fl-lede">Plataforma de trabajo para proyectos de ingeniería BIM/CAD.</p>
              <div className="fl-actions">
                <ActionLink to="/acceso">Iniciar sesión</ActionLink>
                <ActionLink to="/registro" data-variant="secondary">Solicitar acceso</ActionLink>
              </div>
            </section>
          } />
          {ComponentsPreview && (
            <Route path="desarrollo/componentes" element={
              <Suspense fallback={<LoadingState />}><ComponentsPreview /></Suspense>
            } />
          )}
          <Route path="*" element={
            <section className="fl-stack">
              <h1>Página no encontrada</h1>
              <p className="fl-lede">La dirección solicitada no está disponible.</p>
              <div><ActionLink to="/">Volver al inicio</ActionLink></div>
            </section>
          } />
        </Route>
        <Route element={<AuthLayout />}>
          <Route path="acceso" element={
            <section className="fl-stack">
              <h1>Iniciar sesión</h1>
              <p className="fl-lede">El inicio de sesión aún no está disponible.</p>
              <div><ActionLink to="/registro" data-variant="secondary">Solicitar acceso</ActionLink></div>
            </section>
          } />
          <Route path="registro" element={
            <section className="fl-stack">
              <h1>Solicitar acceso</h1>
              <p className="fl-lede">El registro de cuentas aún no está disponible.</p>
              <div><ActionLink to="/acceso" data-variant="secondary">Volver a acceso</ActionLink></div>
            </section>
          } />
          <Route path="acceso/pendiente" element={
            <section className="fl-stack">
              <h1>Solicitud pendiente</h1>
              <p className="fl-lede">Las cuentas nuevas requieren aprobación antes de iniciar sesión.</p>
              <div><ActionLink to="/acceso" data-variant="secondary">Volver a acceso</ActionLink></div>
            </section>
          } />
        </Route>
        <Route path="workspace" element={<RequireWorkspaceSession />}>
          <Route element={<WorkspaceLayout />}>
            <Route index element={<h1>Espacio de trabajo</h1>} />
            <Route path="*" element={<h1>Página no encontrada</h1>} />
          </Route>
        </Route>
      </Routes>
    </>
  )
}

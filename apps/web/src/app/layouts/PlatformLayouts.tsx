import { Navigate, Outlet } from 'react-router'
import { Brand } from '../../design-system/brand/Brand.js'
import { MenuLink } from '../../design-system/components/NavLink.js'

function PlatformHeader() {
  return (
    <>
      <a href="#platform-content" className="fl-skip">Saltar al contenido</a>
      <header className="fl-header">
        <div className="fl-header-inner fl-page-width">
          <Brand />
          <nav aria-label="Navegación principal" className="fl-nav">
            <MenuLink to="/" end>Plataforma</MenuLink>
            <MenuLink to="/acceso" end>Acceso</MenuLink>
            <MenuLink to="/registro">Registro</MenuLink>
          </nav>
        </div>
      </header>
    </>
  )
}

export function PublicLayout() {
  return (
    <div className="fl-shell" data-layout="public">
      <PlatformHeader />
      <main id="platform-content" tabIndex={-1} className="fl-page-width fl-content">
        <Outlet />
      </main>
    </div>
  )
}

export function AuthLayout() {
  return (
    <div className="fl-shell" data-layout="auth">
      <PlatformHeader />
      <main id="platform-content" tabIndex={-1} className="fl-page-width fl-content fl-auth">
        <div className="fl-auth-context fl-stack">
          <strong>FrameLogic</strong>
          <p>El acceso al espacio de trabajo requiere una cuenta aprobada.</p>
        </div>
        <div className="fl-panel">
          <Outlet />
        </div>
      </main>
    </div>
  )
}

export function RequireWorkspaceSession() {
  // FRONT-3 conectará este límite a la sesión en memoria.
  return <Navigate to="/acceso" replace />
}

export function WorkspaceLayout() {
  return (
    <div className="fl-shell" data-layout="workspace">
      <PlatformHeader />
      <main id="platform-content" tabIndex={-1} className="fl-page-width fl-content">
        <Outlet />
      </main>
    </div>
  )
}

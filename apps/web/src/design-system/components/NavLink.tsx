import { Link, NavLink } from 'react-router'
import type { LinkProps, NavLinkProps } from 'react-router'

export function ActionLink({ className = '', ...props }: LinkProps) {
  return <Link {...props} className={('fl-button ' + className).trim()} />
}

export function MenuLink({ className = '', ...props }: Omit<NavLinkProps, 'className'> & { className?: string }) {
  return <NavLink {...props} className={('fl-nav-link ' + className).trim()} />
}

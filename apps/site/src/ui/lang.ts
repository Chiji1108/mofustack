import { useLocation } from '@tanstack/react-router'
import { localeOf, localize, routeOf } from '../locale'

export function useLang() {
  const path = useLocation({ select: (r) => r.pathname })
  return { ...localize(localeOf(path)), route: routeOf(path) }
}

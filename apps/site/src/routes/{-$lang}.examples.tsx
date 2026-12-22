import { createFileRoute } from '@tanstack/react-router'
import { metaFor, publication } from '../meta'
import { Examples } from '../pages/examples'

export const Route = createFileRoute('/{-$lang}/examples')({
  beforeLoad: ({ location }) => {
    publication(location.pathname)
  },
  head: ({ match }) => metaFor(match.pathname),
  component: Examples,
})

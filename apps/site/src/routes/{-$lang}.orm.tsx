import { createFileRoute } from '@tanstack/react-router'
import { metaFor, publication } from '../meta'
import { Plan } from '../pages/plans'

export const Route = createFileRoute('/{-$lang}/orm')({
  beforeLoad: ({ location }) => {
    publication(location.pathname)
  },
  head: ({ match }) => metaFor(match.pathname),
  component: Plan,
})

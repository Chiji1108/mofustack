import { createFileRoute } from '@tanstack/react-router'
import { metaFor, publication } from '../meta'
import { Playground } from '../pages/playground'

export const Route = createFileRoute('/{-$lang}/playground')({
  beforeLoad: ({ location }) => {
    publication(location.pathname)
  },
  head: ({ match }) => metaFor(match.pathname),
  component: Playground,
})

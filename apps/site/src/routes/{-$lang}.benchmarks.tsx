import { createFileRoute } from '@tanstack/react-router'
import { metaFor, publication } from '../meta'
import { Benchmarks } from '../pages/benchmarks'

export const Route = createFileRoute('/{-$lang}/benchmarks')({
  beforeLoad: ({ location }) => {
    publication(location.pathname)
  },
  head: ({ match }) => metaFor(match.pathname),
  component: Benchmarks,
})

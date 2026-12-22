import { createFileRoute } from '@tanstack/react-router'
import { metaFor, publication } from '../meta'
import { SchemaPage } from '../pages/products'

export const Route = createFileRoute('/{-$lang}/schema')({
  beforeLoad: ({ location }) => {
    publication(location.pathname)
  },
  head: ({ match }) => metaFor(match.pathname),
  component: SchemaPage,
})

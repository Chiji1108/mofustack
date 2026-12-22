import { createFileRoute } from '@tanstack/react-router'
import { metaFor, publication } from '../meta'
import { FormsPage } from '../pages/products'

export const Route = createFileRoute('/{-$lang}/forms')({
  beforeLoad: ({ location }) => {
    publication(location.pathname)
  },
  head: ({ match }) => metaFor(match.pathname),
  component: FormsPage,
})

import { createFileRoute } from '@tanstack/react-router'
import { Guide } from '../docs/view'
import { loadDoc } from '../docs/load'
import { metaFor } from '../meta'

export const Route = createFileRoute('/{-$lang}/docs/$')({
  loader: ({ params }) => loadDoc(params.lang, params._splat),
  head: ({ match }) => metaFor(match.pathname),
  component: Page,
})

function Page() {
  return <Guide {...Route.useLoaderData()} />
}

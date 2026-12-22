import { createFileRoute } from '@tanstack/react-router'
import { metaFor } from '../meta'
import { Home } from '../pages/home'
export const Route = createFileRoute('/ja')({ head: () => metaFor('/ja'), component: Home })

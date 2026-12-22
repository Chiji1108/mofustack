import { createFileRoute } from '@tanstack/react-router'
import { metaFor } from '../meta'
import { Home } from '../pages/home'
export const Route = createFileRoute('/')({ head: () => metaFor('/'), component: Home })

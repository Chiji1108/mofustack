import type { EventForm } from '../mofu.forms.ts'
import type { Locale } from '@mofustack/schema'

export function Mark() {
  return <svg viewBox="0 0 34 34" width="34" height="34" aria-hidden="true">
    <rect width="34" height="34" rx="5" fill="#c34027" />
    <g stroke="#fff5dd" strokeWidth="3.4" fill="none" strokeLinecap="round">
      {[0, 7, 14].map(y => <path key={y} d={`M6 ${12+y} C13 ${12+y} 15 ${6+y} 27 ${6+y}`}/>)}
    </g>
  </svg>
}

function Print() {
  return <svg viewBox="0 0 400 250" aria-hidden="true" className="print">
    <defs>
      <filter id="paper">
        <feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="3" stitchTiles="stitch"/>
        <feColorMatrix type="saturate" values="0"/>
      </filter>
      <pattern id="waves" width="62" height="9" patternUnits="userSpaceOnUse">
        <path d="M-2 4q15 -2 26 0t30 0l12 -0.4" stroke="#f9ecca" opacity=".7" strokeWidth="1.5" fill="none"/>
      </pattern>
      <path id="hill" d="M-12 157L28 139 42 142 78 131 95 140 125 120 154 111 221 63 242 67 259 88 280 100 297 118 348 132 364 143 420 149V194H-12Z"/>
    </defs>
    <path fill="#f0e6c7" d="M0 0H400V250H0z"/>
    <circle cx="139" cy="86" r="60" fill="#da4c29"/>
    <g fill="#f0e6c7">
      <path d="M34 58l91 -3 64 4 -73 3zM76 68l88 -2 -34 5zM137 35l69 -2 66 3 -83 1z"/>
    </g>
    <use href="#hill" fill="#a3bdad" transform="translate(-9 -3)"/>
    <use href="#hill" fill="#386965"/>
    <path fill="#f4e7c8" d="M144 119l77-56 21 4 17 21 21 12 16 19 -39 -25 9 19 -29-32 4 28 -14-17 -23 28 12 -33 -42 38 22 -28z"/>
    <path fill="#87aca0" d="M0 153l34 -4 51 -23 14 2 24 10 30 2 44 17 39 4 51 -20 29 1 48 -26 36 8v75H0z"/>
    <path fill="#204b49" d="M0 108l42 14 18 19 37 3 14 9 66 9 -177 9zM400 99l-41 21 -16 18 -27 6 -24 13 -61 8 169 1z"/>
    <path d="M0 164H400V250H0z" fill="#5c9289"/>
    <path d="M0 164H400V250H0z" fill="url(#waves)"/>
    <path d="M0 161h182l-50 4 -25 1 18 2 -74 2 -45 5zM400 159l-193 7 114 1 -55 3 122 2zM153 178l45 -1 11 2 -45 1zM121 194l61 -3 -1 4zM85 210l73 -3 23 2 -71 4z" fill="#f9ebce"/>
    <path d="M290 197l11 4h27l6-5 -25 1zM309 194l0-22 13 21z" fill="#153932"/>
    <g fill="#143731">
      <path d="M0 154q51 24 54 37l49 -3 36 24 22 -4 91 33 173 -27v46H0Z"/>
      <path d="M0 28q54 51 56 137l15 40H48l-6 -74 -13 -55 -29 -19z"/>
      {Array.from({ length: 7 }, (_, i) => <g key={i} transform={`translate(${38-i*5} ${51+i*18}) rotate(${i*4-33})`}>
        <path d="M-68 5q61-11 124-5v4q-43 1-124 10z"/>
        {Array.from({length: 10}, (_, j) => <path key={j} transform={`translate(${j*11-53} ${Math.sin(j+1)*6}) rotate(${j*13-53})`}
          d="M0 5l-9-17 7 6 1-12 4 13 8-8L6 6z"/>)}
      </g>)}
    </g>
    <path fill="#222" opacity=".31" filter="url(#paper)" style={{mixBlendMode: 'multiply'}} d="M0 0H400V250H0z"/>
  </svg>
}

export function Poster({ draft, locale, hasDates, hasSeats }: {
  draft: EventForm; locale: Locale; hasDates: boolean; hasSeats: boolean
}) {
  const ja = locale === 'ja'
  const dates = hasDates && new Intl.DateTimeFormat(ja ? 'ja-JP' : 'en-US',
    { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' })
    .formatRange(new Date(draft.startsOn), new Date(draft.endsOn))
  return <aside aria-label={ja ? 'プレビュー' : 'Preview'}>
    <div className="caption">{ja ? 'プレビュー' : 'Live preview'}</div>
    <article>
      <Print />
      <div className="ticket">
        <span>{dates || (ja ? '日程未定' : 'Dates pending')}</span>
        <h2>{draft.title || (ja ? 'タイトル未設定' : 'Untitled workshop')}</h2>
        <div className="tear" />
        <footer><span>Print Club</span><span>{hasSeats ? Number(draft.capacity) : '—'} {ja ? '名' : Number(draft.capacity) === 1 ? 'seat' : 'seats'}</span></footer>
      </div>
    </article>
  </aside>
}

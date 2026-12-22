import { Mark } from './primitives'

const artwork = ['typescript', 'swift', 'rust', 'kotlin'] as const

export function Mascot() {
  return (
    <div className="scene" aria-hidden="true">
      <svg className="orbit" viewBox="0 0 620 480" fill="none">
        <ellipse
          cx="311"
          cy="232"
          rx="282"
          ry="116"
          transform="rotate(-15,311,232)"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="5 7"
        />
        <ellipse
          cx="311"
          cy="238"
          rx="265"
          ry="119"
          transform="rotate(24,311,238)"
          stroke="currentColor"
          strokeWidth="1.4"
          strokeDasharray="4 8"
        />
      </svg>
      <div className="ground" />
      <img
        className="mascot"
        alt=""
        width="960"
        height="960"
        src="/brand/mofu-960.webp"
        srcSet="/brand/mofu-480.webp 480w, /brand/mofu-960.webp 960w"
        sizes="(max-width: 700px) 70vw, (max-width: 1080px) 38vw, 440px"
        fetchPriority="high"
        draggable={false}
      />
      {artwork.map((lang) => (
        <span key={lang} className={'satellite sat-' + lang}>
          <span>
            <Mark lang={lang} />
          </span>
        </span>
      ))}
      {[0, 1, 2, 3, 4].map((s) => (
        <svg key={s} className={'star star-' + s} viewBox="0 0 32 32">
          <path
            d="M16 0C18 11 21 14 32 16 21 18 18 21 16 32 14 21 11 18 0 16 11 14 14 11 16 0Z"
            fill="currentColor"
          />
        </svg>
      ))}
      <i className="speck speck-a" />
      <i className="speck speck-b" />
      <i className="speck speck-c" />
    </div>
  )
}

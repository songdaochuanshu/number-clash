import title from './title.svg'

// Pixel sprites share a silhouette. The headbands, fur patterns and faces
// distinguish the two runners, even when their colors are close.
function Runner({ rival = false }: { rival?: boolean }) {
  const ink = '#061329'
  const coat = rival ? '#ffa172' : '#53ddbf'
  const shade = rival ? '#e46a53' : '#26a49b'
  const trim = rival ? '#ffd19b' : '#9ffadc'
  const band = rival ? '#56eecc' : '#ff7669'
  const fold = rival ? '#1b9f98' : '#d34951'
  const white = '#fff6dd'
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 39 33"
      className={rival ? 'runner rival' : 'runner'}
      shapeRendering="crispEdges"
    >
      <g fill={ink}>
        {/* tail and sneakers */}
        <path d="M3 13h4v1h1v6h6v-2h11v3h5v2h5v1h1v5h-7v-1h-5v2h-8v2H6v-1H5v-4h1v-1h4v-2H6v-1H4v-2H2v-7h1Z" />
        <path fill={shade} d="M4 15h2v6h6v2H6v-1H5v-1H4Z" />
        <path fill={white} d="M3 15h1v-1h2v1h1v3H3Z" />
        <path fill={coat} d="M13 21h10v6h-7v1H9v-1h2v-3h2Z" />
        <path fill={shade} d="M11 26h5v2h-5Zm6 1h6v2h-6Z" />
        <path fill={white} d="M8 27h3v4H7v-3h1Zm23-3h3v1h1v3h-4Zm-9 0h7v3h-7Z" />
        <path fill={band} d="M11 27h2v4h-2zm18-3h2v4h-2z" />
        <path d="M12 22h7v3h-2v2h-6v-4h1Z" />
        <path fill={white} d="M13 23h4v2h-1v1h-4v-2h1Z" />
        <path d="M21 26h6v1h1v4h-1v1h-7v-5h1Z" />
        <path fill={white} d="M22 27h3v1h1v3h-5v-3h1Z" />
        <path fill={band} d="M20 27h3v1h-3Z" />
        {/* ears, cheek and muzzle */}
        <path d="M11 2h3v1h2v1h2v1h7V4h2V3h2V2h3v2h1v7h1v4h1v4h-1v2h-2v1h-2v1H18v-1h-4v-1h-2v-1h-2v-2H9v-7h1V4h1Z" />
        <path
          fill={coat}
          d="M12 4h2v1h2v1h2v1h7V6h2V5h2V4h2v8h1v3h1v4h-1v1h-2v1H17v-1h-3v-1h-2v-2h-1v-6h1Z"
        />
        <path fill={trim} d="M12 3h2v1h2v1h2v1h7V5h2V4h2V3h2v1h-2v1h-2v1h-2v1h-7V6h-2V5h-2V4h-2Z" />
        <path
          fill={shade}
          d="M13 5h1v1h1v1h1v1h-3Zm16 0h1v3h-3V7h1V6h1ZM11 11h2v5h2v2h2v2h-3v-1h-2v-2h-1Z"
        />
        <path fill={white} d="M18 18h4v-2h8v1h3v2h-1v1h-2v1H18Z" />
        {rival ? (
          <path fill={shade} d="M19 7h2v2h-2Zm4 0h2v2h-2Zm-10 6h3v1h-3Zm0 2h2v1h-2Z" />
        ) : (
          <path fill={white} d="M23 12h3v5h-4v-3h1Z" />
        )}
        <path className="eyes" d="M18 12h2v1h2v4h-3v-3h-1Zm11 0h2v5h-3v-4h1Z" />
        <path fill="#fa8175" d="M16 16h3v2h-3Zm15 1h2v1h-2Z" />
        {rival ? (
          <path d="M24 17h2v1h-2Zm-1 2h4v1h-4Z" />
        ) : (
          <path d="M24 17h2v1h-2Zm-1 1h1v1h-2v-1Zm3 0h2v1h-2Z" />
        )}
        {/* headband */}
        <path d="M1 4h4v1h3v1h2v1h2v1h18V7h3v1h1v4H13v1H7v-1H2v-1H1V9h4V8H3V7H1Z" />
        <path fill={band} d="M2 5h3v1h3v1h2v1H6V7H4V6H2Zm7 4h20V8h3v3H13v1H8V9Z" />
        <path fill={fold} d="M2 10h6V9h2v2H2Zm9 1h2v1h-2Z" />
        <path fill={white} d="M21 9h3v2h-3Z" />
      </g>
    </svg>
  )
}

export function Versus() {
  return (
    <div className="hero">
      <h1>
        <Runner />
        <span className="wordmark">
          <img src={title} alt="撞号" />
          <span aria-hidden="true">NUMBER CLASH</span>
        </span>
        <Runner rival />
      </h1>
      <p>选一个数字，别和别人撞号</p>
    </div>
  )
}

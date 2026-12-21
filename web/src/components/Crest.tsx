export function Crest({ side, size = 72, dim = false }: { side: 'a' | 'b'; size?: number; dim?: boolean }) {
  const id = `g-${side}`
  const stops = side === 'a' ? ['#ffe08a', '#c98a12'] : ['#6aa8ff', '#1d4fd8']
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-hidden="true" style={{ opacity: dim ? 0.55 : 1 }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={stops[0]} />
          <stop offset="1" stopColor={stops[1]} />
        </linearGradient>
      </defs>
      <path d="M32 3 56 11v20c0 14-10 24-24 30C18 55 8 45 8 31V11z" fill={`url(#${id})`} stroke="#0b1626" strokeWidth="2" />
      <path d="M32 9 50 15v16c0 10-7 18-18 23C21 49 14 41 14 31V15z" fill="#0b1626" opacity="0.88" />
      {side === 'a' ? (
        <path d="M20 40V27l6 6 6-9 6 9 6-6v13z" fill={`url(#${id})`} />
      ) : (
        <path d="M35 17 22 35h8l-2 13 14-19h-9z" fill={`url(#${id})`} />
      )}
    </svg>
  )
}

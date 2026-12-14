import type { ReactNode } from 'react'
import { ArrowRight, ChevronLeft, Zap } from 'lucide-react'
import { Link } from 'react-router'

export function Brand() {
  return <Link className="brand" to="/" aria-label="Vigor Fit, início">
    <span className="brand-mark"><Zap size={22} fill="currentColor" strokeWidth={2.3} aria-hidden="true" /></span>
    <span>VIGOR <strong>FIT</strong></span>
  </Link>
}

export function Ring({ value, label, caption, size = 104, stroke = 6, color = 'var(--violet)', children }:
  { value: number; label?: string; caption?: string; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const pct = Math.min(100, Math.max(0, value))
  const radius = (100 - stroke) / 2
  const length = 2 * Math.PI * radius
  return <div className="ring" style={{ '--ring-size': size + 'px', '--ring-color': color } as React.CSSProperties}>
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r={radius} fill="none" stroke="currentColor" strokeOpacity=".15" strokeWidth={stroke} />
      {pct > 0 && <circle cx="50" cy="50" r={radius} fill="none" stroke="currentColor" strokeWidth={stroke}
        strokeDasharray={length} strokeDashoffset={length * (1 - pct / 100)} strokeLinecap="round" transform="rotate(-90 50 50)" />}
    </svg>
    <div className="ring-content">{children ?? <><strong>{label ?? `${Math.round(pct)}%`}</strong>{caption && <small>{caption}</small>}</>}</div>
  </div>
}

export function PageTitle({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  return <header className="page-head"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</header>
}

export function Back({ to = '/treinos', children = 'Voltar aos treinos' }: { to?: string; children?: ReactNode }) {
  return <Link to={to} className="text-link"><ChevronLeft size={18} />{children}</Link>
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

export function Go({ to, children }: { to: string; children: ReactNode }) {
  return <Link className="text-link" to={to}>{children}<ArrowRight size={16} /></Link>
}

export function Sparkline({ values, label, tone = 'var(--pink)' }: { values: number[]; label: string; tone?: string }) {
  if (values.length < 2) return null
  const min = Math.min(...values)
  const range = Math.max(...values) - min || 1
  const points = values.map((value, index) => `${4 + index / (values.length - 1) * 112},${36 - (value - min) / range * 29}`)
  return <svg className="spark" viewBox="0 0 120 42" role="img" aria-label={label} style={{ color: tone }}>
    <path d={`M ${points[0]} L ${points.slice(1).join(' L ')} L 116,42 L 4,42 Z`} fill="currentColor" opacity=".12" />
    <polyline points={points.join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    <circle cx={points.at(-1)?.split(',')[0]} cy={points.at(-1)?.split(',')[1]} r="2.5" fill="currentColor" />
  </svg>
}

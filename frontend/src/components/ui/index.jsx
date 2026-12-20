import { forwardRef } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Info, Loader2 } from 'lucide-react'

export function cx(...a) { return a.filter(Boolean).join(' ') }

/** Button or router link with the shared button styles. */
export const Button = forwardRef(function Button({ to, variant = 'default', size, className, loading, children, ...rest }, ref) {
  const cls = cx('btn', variant === 'primary' && 'btn-primary', variant === 'ghost' && 'btn-ghost', variant === 'danger' && 'btn-danger', size === 'lg' && 'btn-lg', className)
  if (to) return <Link ref={ref} to={to} className={cls} {...rest}>{children}</Link>
  return <button ref={ref} className={cls} disabled={rest.disabled || loading} {...rest}>{loading && <Loader2 size={16} className="animate-spin" aria-hidden />}{children}</button>
})

export function PageHeader({ title, intro, actions }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="font-display text-4xl font-semibold leading-tight tracking-wide sm:text-5xl">{title}</h1>
        {intro && <p className="mt-1 max-w-[62ch] text-haze">{intro}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  )
}

/** A titled block. `flush` removes the box so content can sit directly on the page. */
export function Section({ title, aside, children, flush, id, className }) {
  return (
    <section aria-labelledby={id ? `${id}-h` : undefined} className={cx(!flush && 'panel p-5', className)}>
      {(title || aside) && (
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          {title && <h2 id={id ? `${id}-h` : undefined} className="panel-title">{title}</h2>}
          {aside && <div className="text-sm text-haze">{aside}</div>}
        </div>)}
      {children}
    </section>
  )
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="border border-dashed border-kerb px-5 py-8 text-center">
      <p className="font-display text-xl">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-[52ch] text-sm text-haze">{children}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}

export function Notice({ tone = 'info', title, children, className }) {
  const tones = { info: 'border-fogblue/60 bg-fogblue/10', warn: 'border-fog-moderate/70 bg-fog-moderate/10', error: 'border-fog-very/70 bg-fog-very/10', good: 'border-mode-live/60 bg-mode-live/10' }
  const Icon = tone === 'info' ? Info : AlertTriangle
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('flex gap-3 border-l-4 p-3 text-sm', tones[tone], className)}>
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden />
      <div>{title && <p className="font-medium">{title}</p>}<div className="text-haze">{children}</div></div>
    </div>
  )
}

export function Loading({ label = 'Loading' }) {
  return <div role="status" className="flex items-center gap-2 py-6 text-haze"><Loader2 size={18} className="animate-spin" aria-hidden />{label}...</div>
}

export function TextField({ id, label, error, hint, className, ...rest }) {
  const hid = hint ? `${id}-hint` : undefined, eid = error ? `${id}-err` : undefined
  return (
    <div className={className}>
      <label htmlFor={id} className="label">{label}</label>
      <input id={id} className="field" aria-invalid={error ? 'true' : undefined} aria-describedby={[hid, eid].filter(Boolean).join(' ') || undefined} {...rest} />
      {hint && !error && <p id={hid} className="mt-1 text-xs text-haze">{hint}</p>}
      {error && <p id={eid} className="mt-1 text-xs text-fog-very">{error}</p>}
    </div>
  )
}

export function CheckField({ id, children, ...rest }) {
  return (
    <label htmlFor={id} className="flex items-start gap-3 text-sm">
      <input id={id} type="checkbox" className="mt-1 h-4 w-4 accent-[#e8a838]" {...rest} />
      <span>{children}</span>
    </label>
  )
}

/** Key/value row for definition lists. */
export function Stat({ label, children, tone }) {
  const t = { good: 'text-mode-live', bad: 'text-fog-very', warn: 'text-fog-moderate' }[tone]
  return <div><dt className="text-xs text-haze">{label}</dt><dd className={cx('font-medium', t)}>{children}</dd></div>
}

export function StatusPill({ tone = 'mute', children, icon: Icon }) {
  const t = { good: 'border-mode-live/60 text-mode-live', warn: 'border-fog-moderate/60 text-fog-moderate', bad: 'border-fog-very/60 text-fog-very', info: 'border-fogblue/60 text-fogblue', mute: 'border-kerb text-haze' }[tone]
  return <span className={cx('chip', t)}>{Icon && <Icon size={12} aria-hidden />}{children}</span>
}

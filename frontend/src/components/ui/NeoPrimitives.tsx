import React from 'react'

type Variant = 'primary' | 'secondary' | 'accent' | 'cyan' | 'mint' | 'danger' | 'ghost'
type Size = 'sm' | 'md' | 'lg'

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:
    'bg-gradient-to-b from-[#F0BA52] to-[#C88B22] text-[#0B0D11] border-[#F5CA72]/70 font-bold',
  secondary:
    'bg-gradient-to-b from-[#232A38] to-[#171C26] text-[#EDF0F5] border-[#313B4E]',
  accent:
    'bg-gradient-to-b from-[#B49AFD] to-[#8767E3] text-[#0B0D11] border-[#CBB7FF]/60 font-bold',
  cyan:
    'bg-gradient-to-b from-[#38BDF8] to-[#1692CC] text-[#071119] border-[#7DD3FC]/70 font-bold',
  mint:
    'bg-gradient-to-b from-[#34D399] to-[#159E6E] text-[#071610] border-[#6EE7B7]/70 font-bold',
  danger:
    'bg-gradient-to-b from-[#F43F5E] to-[#BE1E3A] text-white border-[#FB7185]/60 font-bold',
  ghost:
    'bg-[#12151C]/90 text-[#B4BED1] border-[#262E3D] hover:text-[#EDF0F5]',
}

const SIZE_CLASSES: Record<Size, string> = {
  sm: 'px-2.5 py-1 text-xs',
  md: 'px-3.5 py-1.5 text-sm',
  lg: 'px-5 py-2.5 text-sm',
}

interface NeoButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  active?: boolean
}

export const NeoButton: React.FC<NeoButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  active = false,
  className = '',
  children,
  disabled,
  ...rest
}) => {
  return (
    <button
      disabled={disabled}
      className={[
        'inline-flex items-center justify-center gap-1.5 font-semibold border cursor-pointer select-none tracking-tight',
        active
          ? 'bg-gradient-to-b from-[#2A2215] to-[#1C170F] text-[#F0BA52] border-[#E5A93C] shadow-[0_0_0_1px_rgba(229,169,60,0.35),0_4px_14px_rgba(229,169,60,0.18)]'
          : `${VARIANT_CLASSES[variant]} dark-press shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_3px_10px_rgba(0,0,0,0.38)]`,
        SIZE_CLASSES[size],
        disabled ? 'opacity-40 cursor-not-allowed pointer-events-none' : '',
        className,
      ].join(' ')}
      {...rest}
    >
      {children}
    </button>
  )
}

interface NeoCardProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string
  badge?: React.ReactNode
}

export const NeoCard: React.FC<NeoCardProps> = ({
  title,
  badge,
  className = '',
  children,
  ...rest
}) => (
  <div className={`dark-card p-4 ${className}`} {...rest}>
    {(title || badge) && (
      <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-[#2A3242]">
        {title && (
          <h3 className="font-bold text-xs uppercase tracking-[0.12em] text-[#CBD3E1]">
            {title}
          </h3>
        )}
        {badge}
      </div>
    )}
    {children}
  </div>
)

export const NeoBadge: React.FC<{
  children: React.ReactNode
  color?: string
  className?: string
}> = ({ children, color = '#E5A93C', className = '' }) => {
  const isDarkBg =
    color.toUpperCase().startsWith('#1') ||
    color.toUpperCase().startsWith('#2') ||
    color.toUpperCase().startsWith('#0') ||
    color.toUpperCase() === '#F43F5E'
  return (
    <span
      style={{
        backgroundColor: color,
        color: isDarkBg ? '#EDF0F5' : '#0B0D11',
      }}
      className={`inline-flex items-center px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border border-black/40 shadow-[0_2px_6px_rgba(0,0,0,0.35)] font-mono-tech ${className}`}
    >
      {children}
    </span>
  )
}

export const NeoInput: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = ({
  className = '',
  ...rest
}) => (
  <input
    className={`w-full bg-[#0D1016] text-[#EDF0F5] placeholder:text-[#5C667D] border border-[#2A3242] px-2.5 py-1.5 text-xs font-medium shadow-[inset_0_2px_4px_rgba(0,0,0,0.45)] focus:outline-none focus:border-[#E5A93C] focus:bg-[#10141D] ${className}`}
    {...rest}
  />
)

export const NeoSelect: React.FC<React.SelectHTMLAttributes<HTMLSelectElement>> = ({
  className = '',
  children,
  ...rest
}) => (
  <select
    className={`w-full bg-[#0D1016] text-[#EDF0F5] border border-[#2A3242] px-2.5 py-1.5 text-xs font-medium shadow-[inset_0_2px_4px_rgba(0,0,0,0.45)] focus:outline-none focus:border-[#E5A93C] ${className}`}
    {...rest}
  >
    {children}
  </select>
)

export const NeoTextarea: React.FC<React.TextareaHTMLAttributes<HTMLTextAreaElement>> = ({
  className = '',
  ...rest
}) => (
  <textarea
    className={`w-full bg-[#0D1016] text-[#EDF0F5] placeholder:text-[#5C667D] border border-[#2A3242] px-2.5 py-1.5 text-xs font-medium shadow-[inset_0_2px_4px_rgba(0,0,0,0.45)] focus:outline-none focus:border-[#E5A93C] focus:bg-[#10141D] ${className}`}
    {...rest}
  />
)

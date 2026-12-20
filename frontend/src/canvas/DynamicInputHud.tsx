import React from 'react'

interface DynamicInputHudProps {
  visible: boolean
  screenX: number
  screenY: number
  mode: 'polar' | 'rect' | 'radius' | 'stretch'
  fieldA: string
  fieldB: string
  activeField: 'A' | 'B'
  isTypingA: boolean
  isTypingB: boolean
  orthoActive: boolean
}

export const DynamicInputHud: React.FC<DynamicInputHudProps> = ({
  visible,
  screenX,
  screenY,
  mode,
  fieldA,
  fieldB,
  activeField,
  isTypingA,
  isTypingB,
  orthoActive,
}) => {
  if (!visible) return null

  const labelA =
    mode === 'polar'
      ? 'L'
      : mode === 'stretch'
        ? 'ΔL'
        : mode === 'radius'
          ? 'R'
          : 'W'
  const labelB =
    mode === 'polar' || mode === 'stretch'
      ? '∠'
      : mode === 'radius'
        ? 'Ø'
        : 'H'
  const unitA = 'm'
  const unitB = mode === 'polar' || mode === 'stretch' ? '°' : 'm'

  return (
    <div
      style={{
        left: `${Math.round(screenX + 18)}px`,
        top: `${Math.round(screenY + 18)}px`,
      }}
      className="pointer-events-none absolute z-30 flex items-center gap-1.5 select-none"
    >
      <div
        className={`px-2 py-0.5 text-[11px] font-mono-tech border shadow-[0_6px_16px_rgba(0,0,0,0.65)] ${
          activeField === 'A'
            ? 'bg-[#171C26] text-[#F0BA52] border-[#E5A93C]'
            : 'bg-[#101319]/95 text-[#94A0B8] border-[#2E3748]'
        }`}
      >
        <span className="opacity-65 mr-1">{labelA}:</span>
        <span className={isTypingA ? 'underline font-bold text-white' : 'font-semibold'}>
          {fieldA}
        </span>
        <span className="opacity-65 ml-0.5">{unitA}</span>
      </div>

      <div
        className={`px-2 py-0.5 text-[11px] font-mono-tech border shadow-[0_6px_16px_rgba(0,0,0,0.65)] ${
          activeField === 'B'
            ? 'bg-[#171C26] text-[#38BDF8] border-[#38BDF8]'
            : 'bg-[#101319]/95 text-[#94A0B8] border-[#2E3748]'
        }`}
      >
        <span className="opacity-65 mr-1">{labelB}:</span>
        <span className={isTypingB ? 'underline font-bold text-white' : 'font-semibold'}>
          {fieldB}
        </span>
        <span className="opacity-65 ml-0.5">{unitB}</span>
      </div>

      {orthoActive && (
        <div className="px-1.5 py-0.5 text-[10px] font-mono-tech bg-[#0D2230] text-[#38BDF8] border border-[#38BDF8]/60">
          ORTO
        </div>
      )}
    </div>
  )
}

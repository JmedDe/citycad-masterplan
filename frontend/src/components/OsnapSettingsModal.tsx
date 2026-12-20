import React from 'react'
import { Crosshair, Info, X } from 'lucide-react'
import { useEditorStore } from '../store/useEditorStore'
import type { SnapOptions } from '../types/masterplan'
import { NeoButton } from './ui/NeoPrimitives'

interface OsnapModeItem {
  key: keyof SnapOptions
  label: string
  hint: string
  icon: React.ReactNode
}

const SvgIcon: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <svg viewBox="0 0 16 16" className="w-4 h-4 shrink-0 text-[#34D399]" fill="none" stroke="currentColor" strokeWidth="1.5">
    {children}
  </svg>
)

const OSNAP_LEFT_COL: OsnapModeItem[] = [
  {
    key: 'vertex',
    label: 'Punto final (Endpoint)',
    hint: 'Esquinas y extremos de segmentos',
    icon: <SvgIcon><rect x="3" y="3" width="10" height="10" /></SvgIcon>,
  },
  {
    key: 'midpoint',
    label: 'Punto medio (Midpoint)',
    hint: 'Mitad exacta de aristas',
    icon: <SvgIcon><polygon points="8,2.5 13.5,13 2.5,13" /></SvgIcon>,
  },
  {
    key: 'center',
    label: 'Centro (Center)',
    hint: 'Centro de círculos, elipses y anillos',
    icon: <SvgIcon><circle cx="8" cy="8" r="5.5" /></SvgIcon>,
  },
  {
    key: 'geoCenter',
    label: 'Centro geométrico',
    hint: 'Centroide de distritos, edificios y plazas',
    icon: <SvgIcon><circle cx="8" cy="8" r="5.5" /><circle cx="8" cy="8" r="1.4" fill="currentColor" /></SvgIcon>,
  },
  {
    key: 'node',
    label: 'Nodo (Node / POI)',
    hint: 'Hitos, eventos y spawns',
    icon: <SvgIcon><circle cx="8" cy="8" r="4.5" /><line x1="3" y1="3" x2="13" y2="13" /><line x1="3" y1="13" x2="13" y2="3" /></SvgIcon>,
  },
  {
    key: 'quadrant',
    label: 'Cuadrante (Quadrant)',
    hint: 'Puntos 0°, 90°, 180°, 270° de círculos',
    icon: <SvgIcon><polygon points="8,2 14,8 8,14 2,8" /></SvgIcon>,
  },
  {
    key: 'intersection',
    label: 'Intersección',
    hint: 'Cruce real entre dos segmentos',
    icon: <SvgIcon><line x1="3" y1="3" x2="13" y2="13" /><line x1="3" y1="13" x2="13" y2="3" /></SvgIcon>,
  },
]

const OSNAP_RIGHT_COL: OsnapModeItem[] = [
  {
    key: 'extension',
    label: 'Extensión',
    hint: 'Prolongación más allá del extremo',
    icon: <SvgIcon><line x1="2" y1="8" x2="6" y2="8" /><line x1="8.5" y1="8" x2="11" y2="8" strokeDasharray="1.5 1.5" /><line x1="12.5" y1="8" x2="14.5" y2="8" /></SvgIcon>,
  },
  {
    key: 'perpendicular',
    label: 'Perpendicular',
    hint: 'Ángulo de 90° respecto a una arista',
    icon: <SvgIcon><polyline points="3,2.5 3,13 13.5,13" /><polyline points="3,8 8,8 8,13" /></SvgIcon>,
  },
  {
    key: 'tangent',
    label: 'Tangente',
    hint: 'Punto tangente sobre edificios circulares',
    icon: <SvgIcon><circle cx="8" cy="9" r="4.5" /><line x1="2.5" y1="3.5" x2="13.5" y2="3.5" /></SvgIcon>,
  },
  {
    key: 'edge',
    label: 'Cercano (Nearest)',
    hint: 'Cualquier punto sobre una arista',
    icon: <SvgIcon><polygon points="3,3 13,3 3,13 13,13" /></SvgIcon>,
  },
  {
    key: 'apparentIntersection',
    label: 'Intersección aparente',
    hint: 'Cruce proyectado de dos líneas cercanas',
    icon: <SvgIcon><rect x="2.5" y="2.5" width="11" height="11" /><line x1="3" y1="3" x2="13" y2="13" /><line x1="3" y1="13" x2="13" y2="3" /></SvgIcon>,
  },
  {
    key: 'parallel',
    label: 'Paralelo',
    hint: 'Vector paralelo a una arista de referencia',
    icon: <SvgIcon><line x1="3" y1="13" x2="9" y2="3" /><line x1="7" y1="13" x2="13" y2="3" /></SvgIcon>,
  },
]

export const OsnapSettingsModal: React.FC = () => {
  const open = useEditorStore((s) => s.osnapModalOpen)
  const setOpen = useEditorStore((s) => s.setOsnapModalOpen)
  const snapEnabled = useEditorStore((s) => s.snapEnabled)
  const setSnapEnabled = useEditorStore((s) => s.setSnapEnabled)
  const snapTrackingEnabled = useEditorStore((s) => s.snapTrackingEnabled)
  const toggleSnapTracking = useEditorStore((s) => s.toggleSnapTracking)
  const snapOptions = useEditorStore((s) => s.snapOptions)
  const toggleSnapOption = useEditorStore((s) => s.toggleSnapOption)
  const setAllOsnapModes = useEditorStore((s) => s.setAllOsnapModes)
  const topoEditEnabled = useEditorStore((s) => s.topoEditEnabled)
  const toggleTopoEdit = useEditorStore((s) => s.toggleTopoEdit)

  if (!open) return null

  const renderRow = (item: OsnapModeItem) => {
    const checked = snapOptions[item.key]
    return (
      <label
        key={item.key}
        className="flex items-start gap-2.5 p-1.5 hover:bg-[#161C27] cursor-pointer select-none border border-transparent hover:border-[#242C3B]"
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={() => toggleSnapOption(item.key)}
          className="mt-0.5 accent-[#38BDF8] cursor-pointer"
        />
        {item.icon}
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-[#EDF0F5] leading-tight">
            {item.label}
          </div>
          <div className="text-[10px] text-[#7D8BA3] leading-tight">{item.hint}</div>
        </div>
      </label>
    )
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-[620px] max-w-[95vw] dark-card border border-[#2F394D] shadow-[0_24px_64px_rgba(0,0,0,0.85)] overflow-hidden">
        {/* Header */}
        <div className="px-4 py-2.5 bg-[#10141C] border-b border-[#242C3B] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Crosshair className="w-4 h-4 text-[#34D399]" />
            <span className="text-xs font-bold uppercase tracking-wider text-[#EDF0F5]">
              Parámetros de Dibujo — Referencia a Objetos (OSNAP)
            </span>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="p-1 text-[#94A0B8] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Barra superior F3 / F11 / Grid */}
        <div className="px-4 py-2.5 bg-[#0E1117] border-b border-[#232B3A] flex flex-wrap items-center justify-between gap-3 text-xs">
          <label className="flex items-center gap-2 font-semibold text-[#EDF0F5] cursor-pointer">
            <input
              type="checkbox"
              checked={snapEnabled}
              onChange={(e) => setSnapEnabled(e.target.checked)}
              className="accent-[#E5A93C]"
            />
            Object Snap activado (F3)
          </label>
          <label className="flex items-center gap-2 font-semibold text-[#EDF0F5] cursor-pointer">
            <input
              type="checkbox"
              checked={snapTrackingEnabled}
              onChange={toggleSnapTracking}
              className="accent-[#34D399]"
            />
            Rastreo OSNAP (F11)
          </label>
          <label className="flex items-center gap-2 text-[#94A0B8] cursor-pointer">
            <input
              type="checkbox"
              checked={snapOptions.grid}
              onChange={() => toggleSnapOption('grid')}
              className="accent-[#E5A93C]"
            />
            Grilla (m)
          </label>
          <label className="flex items-center gap-2 font-semibold text-[#38BDF8] cursor-pointer">
            <input
              type="checkbox"
              checked={topoEditEnabled}
              onChange={toggleTopoEdit}
              className="accent-[#38BDF8]"
            />
            Edición Topológica — mover nodos compartidos (TOPO)
          </label>
        </div>

        {/* Modos de Object Snap */}
        <div className="p-4 space-y-3 bg-[#0B0D11]">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#8E9BB3]">
              Modos de Referencia a Objetos 2D
            </span>
            <div className="flex items-center gap-1.5">
              <NeoButton size="sm" variant="secondary" onClick={() => setAllOsnapModes(true)}>
                Seleccionar todo
              </NeoButton>
              <NeoButton size="sm" variant="ghost" onClick={() => setAllOsnapModes(false)}>
                Limpiar todo
              </NeoButton>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-0.5 bg-[#0E1117] border border-[#232B3A] p-2">
            <div className="space-y-0.5">{OSNAP_LEFT_COL.map(renderRow)}</div>
            <div className="space-y-0.5">{OSNAP_RIGHT_COL.map(renderRow)}</div>
          </div>

          <div className="flex items-start gap-2.5 bg-[#101622] border border-[#233147] p-2.5 text-[11px] text-[#94A0B8]">
            <Info className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
            <p className="leading-snug">
              Al dibujar o medir, mantén el cursor un instante (~0.25 s) sobre cualquier punto OSNAP para adquirir un rayo guía horizontal/vertical (<b className="text-[#34D399]">F11 Rastreo</b>), o sobre una arista para fijar dirección (<b className="text-[#34D399]">Paralelo</b>). Pausa otra vez para soltar el punto.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-[#10141C] border-t border-[#242C3B] flex justify-end">
          <NeoButton size="sm" variant="primary" onClick={() => setOpen(false)}>
            Aceptar
          </NeoButton>
        </div>
      </div>
    </div>
  )
}

import React from 'react'
import {
  Building2,
  Compass,
  Crosshair,
  FileCode2,
  FolderTree,
  Hand,
  Image as ImageIcon,
  Layers,
  Magnet,
  MapPin,
  Maximize2,
  MousePointer2,
  Pentagon,
  Route,
  Ruler,
  Stamp,
  Trees,
} from 'lucide-react'
import { useEditorStore } from '../store/useEditorStore'
import type { EditorTool, SnapOptions } from '../types/masterplan'
import { NeoButton } from './ui/NeoPrimitives'

const TOOLS: Array<{
  id: EditorTool
  label: string
  shortcut: string
  icon: React.ReactNode
}> = [
  { id: 'select', label: 'Seleccionar', shortcut: 'V', icon: <MousePointer2 className="w-3.5 h-3.5" /> },
  { id: 'pan', label: 'Mover vista', shortcut: 'H', icon: <Hand className="w-3.5 h-3.5" /> },
  { id: 'district', label: 'Distrito', shortcut: 'D', icon: <Pentagon className="w-3.5 h-3.5" /> },
  { id: 'building', label: 'Edificio', shortcut: 'B', icon: <Building2 className="w-3.5 h-3.5" /> },
  { id: 'road', label: 'Camino', shortcut: 'R', icon: <Route className="w-3.5 h-3.5" /> },
  { id: 'landscape', label: 'Entorno / Agua', shortcut: 'G', icon: <Trees className="w-3.5 h-3.5" /> },
  { id: 'poi', label: 'Hito / POI', shortcut: 'P', icon: <MapPin className="w-3.5 h-3.5" /> },
  { id: 'ruler', label: 'Regla', shortcut: 'M', icon: <Ruler className="w-3.5 h-3.5" /> },
]

export const LeftSidebar: React.FC = () => {
  const activeTool = useEditorStore((s) => s.activeTool)
  const setActiveTool = useEditorStore((s) => s.setActiveTool)
  const snapEnabled = useEditorStore((s) => s.snapEnabled)
  const setSnapEnabled = useEditorStore((s) => s.setSnapEnabled)
  const snapStepM = useEditorStore((s) => s.snapStepM)
  const setSnapStepM = useEditorStore((s) => s.setSnapStepM)
  const snapOptions = useEditorStore((s) => s.snapOptions)
  const toggleSnapOption = useEditorStore((s) => s.toggleSnapOption)
  const snapTrackingEnabled = useEditorStore((s) => s.snapTrackingEnabled)
  const toggleSnapTracking = useEditorStore((s) => s.toggleSnapTracking)
  const setOsnapModalOpen = useEditorStore((s) => s.setOsnapModalOpen)
  const orthoEnabled = useEditorStore((s) => s.orthoEnabled)
  const toggleOrtho = useEditorStore((s) => s.toggleOrtho)
  const requestFitAll = useEditorStore((s) => s.requestFitAll)
  const layersWindowOpen = useEditorStore((s) => s.layersWindowOpen)
  const layersWindowTab = useEditorStore((s) => s.layersWindowTab)
  const toggleLayersWindow = useEditorStore((s) => s.toggleLayersWindow)
  const stampsWindowOpen = useEditorStore((s) => s.stampsWindowOpen)
  const toggleStampsWindow = useEditorStore((s) => s.toggleStampsWindow)
  const setCadImportModalOpen = useEditorStore((s) => s.setCadImportModalOpen)
  const stamps = useEditorStore((s) => s.stamps)
  const districts = useEditorStore((s) => s.districts)
  const roads = useEditorStore((s) => s.roads)
  const landscape = useEditorStore((s) => s.landscape)
  const events = useEditorStore((s) => s.events)

  const totalBuildings = districts.reduce((acc, d) => acc + d.geometry.edificios.length, 0)
  const activeOsnapCount = (
    [
      'vertex',
      'midpoint',
      'center',
      'geoCenter',
      'node',
      'quadrant',
      'intersection',
      'extension',
      'perpendicular',
      'tangent',
      'edge',
      'apparentIntersection',
      'parallel',
    ] as Array<keyof SnapOptions>
  ).filter((k) => snapOptions[k]).length

  return (
    <aside className="w-58 shrink-0 dark-panel border-r border-[#2A3242] flex flex-col justify-between h-full overflow-y-auto z-10">
      <div>
        {/* Herramientas */}
        <div className="p-3 border-b border-[#232B3A]">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] mb-2 text-[#647088]">
            Herramientas CAD
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {TOOLS.map((t) => (
              <NeoButton
                key={t.id}
                size="sm"
                variant="secondary"
                active={activeTool === t.id}
                className="justify-between px-2.5"
                onClick={() => setActiveTool(t.id)}
              >
                <span className="flex items-center gap-2 truncate">
                  {t.icon}
                  <span className="truncate">{t.label}</span>
                </span>
                <span className="text-[10px] font-mono-tech opacity-60">{t.shortcut}</span>
              </NeoButton>
            ))}
            <NeoButton
              size="sm"
              variant="ghost"
              className="justify-between px-2.5"
              title="Encajar mapa completo (F)"
              onClick={requestFitAll}
            >
              <span className="flex items-center gap-2">
                <Maximize2 className="w-3.5 h-3.5" />
                Encajar mapa
              </span>
              <span className="text-[10px] font-mono-tech opacity-60">F</span>
            </NeoButton>
          </div>
        </div>

        {/* Precisión */}
        <div className="p-3 border-b border-[#232B3A] space-y-2.5">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#647088]">
            Precisión
          </div>

          <div className="flex items-center justify-between gap-1">
            <NeoButton
              size="sm"
              variant={snapEnabled ? 'primary' : 'ghost'}
              onClick={() => setSnapEnabled(!snapEnabled)}
              title="Activar/desactivar ajuste Snap / OSNAP (F3)"
              className="px-2"
            >
              <Magnet className="w-3.5 h-3.5" />
              <span>F3</span>
            </NeoButton>
            <div className="flex gap-0.5 flex-wrap justify-end">
              {[0.5, 1, 5, 10, 25].map((step) => (
                <button
                  key={step}
                  onClick={() => {
                    setSnapEnabled(true)
                    setSnapStepM(step)
                  }}
                  className={`px-1 py-0.5 text-[9.5px] font-mono-tech border cursor-pointer ${
                    snapEnabled && snapStepM === step
                      ? 'bg-[#E5A93C] text-[#0B0D11] border-[#F5CA72] font-bold'
                      : 'bg-[#0E1117] text-[#94A0B8] border-[#2A3242] hover:border-[#475569]'
                  }`}
                >
                  {step}m
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-1">
            {(
              [
                ['grid', 'Grilla', '#E5A93C'],
                ['vertex', 'Fin', '#34D399'],
                ['midpoint', 'Med', '#38BDF8'],
                ['intersection', 'Int', '#34D399'],
              ] as Array<[keyof SnapOptions, string, string]>
            ).map(([key, label, color]) => {
              const active = snapEnabled && snapOptions[key]
              return (
                <button
                  key={key}
                  onClick={() => toggleSnapOption(key)}
                  title={`Snap a ${label}`}
                  style={
                    active
                      ? { borderColor: color, color }
                      : undefined
                  }
                  className={`py-1 text-[9.5px] font-mono-tech border cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#171C26] font-bold'
                      : 'bg-[#0B0D11] text-[#5C667D] border-[#232B3A] hover:text-[#94A0B8]'
                  }`}
                >
                  {label}
                </button>
              )
            })}
          </div>

          <div className="grid grid-cols-[1fr_auto] gap-1">
            <NeoButton
              size="sm"
              variant="secondary"
              className="justify-between px-2"
              onClick={() => setOsnapModalOpen(true)}
              title="Configurar todos los modos OSNAP de AutoCAD"
            >
              <span className="flex items-center gap-1.5 text-[11px]">
                <Crosshair className="w-3.5 h-3.5 text-[#34D399]" />
                Ajustes OSNAP
              </span>
              <span className="text-[10px] font-mono-tech text-[#34D399]">
                {activeOsnapCount}/13
              </span>
            </NeoButton>

            <NeoButton
              size="sm"
              variant={snapEnabled && snapTrackingEnabled ? 'cyan' : 'ghost'}
              className="px-2"
              onClick={toggleSnapTracking}
              title="Object Snap Tracking H/V (F11)"
            >
              <span className="text-[10px] font-mono-tech font-bold">F11</span>
            </NeoButton>
          </div>

          <NeoButton
            size="sm"
            variant={orthoEnabled ? 'cyan' : 'ghost'}
            className="w-full justify-between"
            onClick={toggleOrtho}
            title="Bloqueo ortogonal 90° (F8) — también puedes mantener Shift al dibujar"
          >
            <span className="flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5" />
              Modo Orto (90°)
            </span>
            <span className="text-[10px] font-mono-tech">F8</span>
          </NeoButton>
        </div>

        {/* Accesos directos al Gestor Flotante */}
        <div className="p-3 space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] mb-2 text-[#647088]">
            Gestor de Escena (L)
          </div>

          <NeoButton
            size="sm"
            variant="secondary"
            active={layersWindowOpen && layersWindowTab === 'layers'}
            className="w-full justify-between"
            onClick={() => toggleLayersWindow('layers')}
          >
            <span className="flex items-center gap-2">
              <Layers className="w-3.5 h-3.5" />
              Capas y candados
            </span>
            <span className="text-[10px] font-mono-tech opacity-60">L</span>
          </NeoButton>

          <NeoButton
            size="sm"
            variant="secondary"
            active={layersWindowOpen && layersWindowTab === 'tree'}
            className="w-full justify-between"
            onClick={() => toggleLayersWindow('tree')}
          >
            <span className="flex items-center gap-2">
              <FolderTree className="w-3.5 h-3.5" />
              Árbol del mapa
            </span>
            <span className="text-[10px] font-mono-tech opacity-60">
              {districts.length}D
            </span>
          </NeoButton>

          <NeoButton
            size="sm"
            variant="secondary"
            active={layersWindowOpen && layersWindowTab === 'backdrop'}
            className="w-full justify-between"
            onClick={() => toggleLayersWindow('backdrop')}
          >
            <span className="flex items-center gap-2">
              <ImageIcon className="w-3.5 h-3.5" />
              Ambientación 2D
            </span>
          </NeoButton>

          <NeoButton
            size="sm"
            variant="secondary"
            active={stampsWindowOpen}
            className="w-full justify-between"
            onClick={toggleStampsWindow}
          >
            <span className="flex items-center gap-2">
              <Stamp className="w-3.5 h-3.5 text-[#F0BA52]" />
              Sellos (1:1 m)
            </span>
            <span className="text-[10px] font-mono-tech opacity-60">
              {stamps.sellos.length} · K
            </span>
          </NeoButton>

          <NeoButton
            size="sm"
            variant="secondary"
            className="w-full justify-between"
            onClick={() => setCadImportModalOpen(true)}
          >
            <span className="flex items-center gap-2">
              <FileCode2 className="w-3.5 h-3.5 text-[#38BDF8]" />
              Importar DXF / Calco
            </span>
          </NeoButton>
        </div>
      </div>

      {/* Resumen limpio al pie */}
      <div className="p-3 border-t border-[#232B3A] bg-[#0E1117] text-[10px] font-mono-tech text-[#647088] grid grid-cols-2 gap-y-1">
        <span>Distritos: <b className="text-[#EDF0F5]">{districts.length}</b></span>
        <span>Bloques: <b className="text-[#EDF0F5]">{totalBuildings}</b></span>
        <span>Caminos: <b className="text-[#EDF0F5]">{roads.caminos.length}</b></span>
        <span>Entorno: <b className="text-[#34D399]">{landscape.zonas.length}</b></span>
        <span>Hitos: <b className="text-[#EDF0F5]">{events.pois.length}</b></span>
      </div>
    </aside>
  )
}

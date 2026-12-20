import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronRight,
  Copy,
  Crosshair,
  Eye,
  Layers,
  Maximize2,
  Move,
  Redo2,
  RefreshCw,
  Stamp,
  Terminal,
  Trash2,
  Undo2,
  Wand2,
} from 'lucide-react'
import { executeCadCommand } from '../commands/cadCommands'
import { useEditorStore } from '../store/useEditorStore'
import type { LandscapeType } from '../types/masterplan'

interface ContextMenuProps {
  position: { x: number; y: number } | null
  onClose: () => void
  onSave: () => Promise<void>
  onExportAi: () => Promise<void>
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  position,
  onClose,
  onSave,
  onExportAi,
}) => {
  const [openSub, setOpenSub] = useState<'order' | 'convert' | 'cad' | null>(null)
  const subTimerRef = useRef<number | null>(null)

  const clearSubTimer = () => {
    if (subTimerRef.current !== null) {
      window.clearTimeout(subTimerRef.current)
      subTimerRef.current = null
    }
  }

  const handleSubEnter = (sub: 'order' | 'convert' | 'cad') => {
    clearSubTimer()
    if (openSub === null || openSub === sub) {
      setOpenSub(sub)
    } else {
      subTimerRef.current = window.setTimeout(() => {
        subTimerRef.current = null
        setOpenSub(sub)
      }, 140)
    }
  }

  const handleSubPanelEnter = () => {
    clearSubTimer()
  }

  const handleSubLeave = () => {
    clearSubTimer()
    subTimerRef.current = window.setTimeout(() => {
      subTimerRef.current = null
      setOpenSub(null)
    }, 180)
  }

  const handleSubClick = (sub: 'order' | 'convert' | 'cad') => {
    clearSubTimer()
    setOpenSub((c) => (c === sub ? null : sub))
  }

  const selected = useEditorStore((s) => s.selected)
  const selectedBuildings = useEditorStore((s) => s.selectedBuildings)
  const selectedItems = useEditorStore((s) => s.selectedItems)
  const districts = useEditorStore((s) => s.districts)
  const landscape = useEditorStore((s) => s.landscape)
  const roads = useEditorStore((s) => s.roads)
  const layerVisibility = useEditorStore((s) => s.layerVisibility)
  const xrayMode = useEditorStore((s) => s.xrayMode)
  const topoEditEnabled = useEditorStore((s) => s.topoEditEnabled)

  const reorderSelected = useEditorStore((s) => s.reorderSelected)
  const convertAreaEntity = useEditorStore((s) => s.convertAreaEntity)
  const duplicateSelected = useEditorStore((s) => s.duplicateSelected)
  const deleteSelected = useEditorStore((s) => s.deleteSelected)
  const openQuickCmd = useEditorStore((s) => s.openQuickCmd)
  const mirrorBuildings = useEditorStore((s) => s.mirrorBuildings)
  const rotateSelectedBuilding = useEditorStore((s) => s.rotateSelectedBuilding)
  const convertBuildingRectToPolygon = useEditorStore((s) => s.convertBuildingRectToPolygon)
  const saveBuildingAsStamp = useEditorStore((s) => s.saveBuildingAsStamp)
  const toggleStampsWindow = useEditorStore((s) => s.toggleStampsWindow)
  const setOsnapModalOpen = useEditorStore((s) => s.setOsnapModalOpen)
  const toggleLayerVisibility = useEditorStore((s) => s.toggleLayerVisibility)
  const toggleXrayMode = useEditorStore((s) => s.toggleXrayMode)
  const toggleTopoEdit = useEditorStore((s) => s.toggleTopoEdit)
  const toggleRoadClosed = useEditorStore((s) => s.toggleRoadClosed)
  const startMoveCommand = useEditorStore((s) => s.startMoveCommand)
  const toggleLayersWindow = useEditorStore((s) => s.toggleLayersWindow)
  const requestFitAll = useEditorStore((s) => s.requestFitAll)
  const undo = useEditorStore((s) => s.undo)
  const redo = useEditorStore((s) => s.redo)
  const showToast = useEditorStore((s) => s.showToast)

  useEffect(() => {
    clearSubTimer()
    setOpenSub(null)
  }, [position])

  useEffect(() => {
    return () => {
      clearSubTimer()
    }
  }, [])

  useEffect(() => {
    if (!position) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [position, onClose])

  if (!position) return null

  const menuW = 224
  const estH = 290
  const left = Math.max(8, Math.min(window.innerWidth - menuW - 8, position.x))
  const top = Math.max(48, Math.min(window.innerHeight - estH - 8, position.y))
  const subLeftAlign = left + menuW + 195 > window.innerWidth

  const runCmd = async (raw: string) => {
    clearSubTimer()
    onClose()
    await executeCadCommand(raw, { onSave, onExportAi })
  }

  const runAction = (fn: () => void) => {
    clearSubTimer()
    onClose()
    fn()
  }

  const activeBuilding =
    selected?.kind === 'building'
      ? districts
          .find((d) => d.meta.id === selected.districtId)
          ?.geometry.edificios.find((b) => b.id === selected.id)
      : undefined
  const activeLandscape =
    selected?.kind === 'landscape'
      ? landscape.zonas.find((z) => z.id === selected.id)
      : undefined
  const activeRoad =
    selected?.kind === 'road'
      ? roads.caminos.find((r) => r.id === selected.id)
      : undefined

  const isMulti = selectedBuildings.length >= 2

  const rawConvertOptions: Array<{
    key: string
    label: string
    target: 'building' | 'district' | 'landscape'
    lType?: LandscapeType
  }> = [
    { key: 'building', label: 'Edificio / Bloque', target: 'building' },
    { key: 'plaza', label: 'Plaza urbana (concreto)', target: 'landscape', lType: 'plaza' },
    { key: 'area_verde', label: 'Área verde / Parque', target: 'landscape', lType: 'area_verde' },
    { key: 'agua', label: 'Cuerpo de agua', target: 'landscape', lType: 'agua' },
    { key: 'fuente', label: 'Fuente', target: 'landscape', lType: 'fuente' },
    { key: 'terreno_estepa', label: 'Terreno natural', target: 'landscape', lType: 'terreno_estepa' },
    { key: 'district', label: 'Distrito', target: 'district' },
  ]
  const areaConvertOptions = rawConvertOptions.filter((opt) => {
    if (!selected) return false
    if (selected.kind === 'building' && opt.key === 'building') return false
    if (selected.kind === 'district' && opt.key === 'district') return false
    if (selected.kind === 'landscape' && activeLandscape?.tipo === opt.lType) return false
    return true
  })

  const subWrapClass = `absolute top-0 ${
    subLeftAlign ? 'right-full pr-1 -mr-1' : 'left-full pl-1 -ml-1'
  } z-50`
  const subPanelClass =
    'w-48 max-h-[70vh] overflow-y-auto dark-card border border-[#3B465C] shadow-[0_14px_34px_rgba(0,0,0,0.85)] py-1'

  const itemClass =
    'w-full px-3 py-1.5 text-left text-[11px] text-[#EDF0F5] hover:bg-[#1D2535] flex items-center justify-between gap-2 cursor-pointer'

  return (
    <div
      className="fixed inset-0 z-50"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        style={{ left, top, width: menuW }}
        className="fixed dark-card border border-[#3B465C] border-t-2 border-t-[#E5A93C] shadow-[0_18px_44px_rgba(0,0,0,0.88)] py-1 text-xs select-none"
      >
        {/* Cabecera contextual */}
        <div className="px-3 py-1.5 border-b border-[#242C3B] text-[10px] font-mono-tech text-[#38BDF8] truncate">
          {selectedItems.length >= 2
            ? `${selectedItems.length} OBJETOS SELECCIONADOS`
            : isMulti
              ? `${selectedBuildings.length} BLOQUES SELECCIONADOS`
              : selected
                ? `${selected.id} · ${selected.kind.toUpperCase()}`
                : 'LIENZO DEL MASTERPLAN'}
        </div>

        {isMulti ? (
          <>
            <button className={itemClass} onClick={() => runAction(startMoveCommand)}>
              <span className="flex items-center gap-2"><Move className="w-3.5 h-3.5 text-[#38BDF8]" />Mover (punto base)</span>
              <span className="text-[9.5px] font-mono-tech text-[#647088]">MOVE</span>
            </button>
            <div className="my-1 border-t border-[#232B3A]" />
            <button className={itemClass} onClick={() => runCmd('UNION')}>
              <span>Unir formas (UNION)</span>
            </button>
            <button className={itemClass} onClick={() => runCmd('SUBTRACT')}>
              <span>Restar del base (SUBTRACT)</span>
            </button>
            <button className={itemClass} onClick={() => runCmd('INTERSECT')}>
              <span>Intersecar (INTERSECT)</span>
            </button>
            <div className="my-1 border-t border-[#232B3A]" />
            <button
              className={itemClass}
              onClick={() => runAction(() => mirrorBuildings(selectedBuildings, 'x', false))}
            >
              <span>Espejo horizontal</span>
            </button>
            <button
              className={itemClass}
              onClick={() => runAction(() => mirrorBuildings(selectedBuildings, 'y', false))}
            >
              <span>Espejo vertical</span>
            </button>
            <div className="my-1 border-t border-[#232B3A]" />
            <button className={itemClass} onClick={() => runAction(duplicateSelected)}>
              <span className="flex items-center gap-2"><Copy className="w-3.5 h-3.5 text-[#94A0B8]" />Duplicar grupo</span>
              <span className="text-[9.5px] font-mono-tech text-[#647088]">Ctrl+D</span>
            </button>
            <button
              className={`${itemClass} text-[#FDA4AF] hover:bg-[#3A1722]`}
              onClick={() => runAction(deleteSelected)}
            >
              <span className="flex items-center gap-2"><Trash2 className="w-3.5 h-3.5" />Eliminar grupo</span>
              <span className="text-[9.5px] font-mono-tech opacity-70">Supr</span>
            </button>
          </>
        ) : selected ? (
          <>
            <button className={itemClass} onClick={() => runAction(startMoveCommand)}>
              <span className="flex items-center gap-2"><Move className="w-3.5 h-3.5 text-[#38BDF8]" />Mover (punto base)</span>
              <span className="text-[9.5px] font-mono-tech text-[#647088]">MOVE</span>
            </button>
            <div className="my-1 border-t border-[#232B3A]" />
            {/* Submenú: Ordenar Z */}
            <div
              className="relative"
              onMouseEnter={() => handleSubEnter('order')}
              onMouseLeave={handleSubLeave}
            >
              <button
                className={`${itemClass} ${openSub === 'order' ? 'bg-[#1D2535]' : ''}`}
                onClick={() => handleSubClick('order')}
              >
                <span className="flex items-center gap-2">
                  <ArrowUpToLine className="w-3.5 h-3.5 text-[#E5A93C]" />
                  Ordenar (Z)
                </span>
                <ChevronRight className="w-3.5 h-3.5 text-[#647088]" />
              </button>
              {openSub === 'order' && (
                <div
                  className={subWrapClass}
                  onMouseEnter={handleSubPanelEnter}
                  onMouseLeave={handleSubLeave}
                >
                  <div className={subPanelClass}>
                    <button className={itemClass} onClick={() => runAction(() => reorderSelected('front'))}>
                      <span className="flex items-center gap-1.5"><ArrowUpToLine className="w-3 h-3 text-[#E5A93C]" />Traer al frente</span>
                    </button>
                    <button className={itemClass} onClick={() => runAction(() => reorderSelected('forward'))}>
                      <span>Mover adelante (+1)</span>
                    </button>
                    <button className={itemClass} onClick={() => runAction(() => reorderSelected('backward'))}>
                      <span>Mover atrás (-1)</span>
                    </button>
                    <button className={itemClass} onClick={() => runAction(() => reorderSelected('back'))}>
                      <span className="flex items-center gap-1.5"><ArrowDownToLine className="w-3 h-3 text-[#94A0B8]" />Enviar al fondo</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Submenú: Convertir área a otro tipo compatible */}
            {(selected.kind === 'building' ||
              selected.kind === 'landscape' ||
              selected.kind === 'district') && (
              <div
                className="relative"
                onMouseEnter={() => handleSubEnter('convert')}
                onMouseLeave={handleSubLeave}
              >
                <button
                  className={`${itemClass} ${openSub === 'convert' ? 'bg-[#1D2535]' : ''}`}
                  onClick={() => handleSubClick('convert')}
                >
                  <span className="flex items-center gap-2">
                    <RefreshCw className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Convertir área a...
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-[#647088]" />
                </button>
                {openSub === 'convert' && (
                  <div
                    className={subWrapClass}
                    onMouseEnter={handleSubPanelEnter}
                    onMouseLeave={handleSubLeave}
                  >
                    <div className={subPanelClass}>
                      {areaConvertOptions.map((opt) => (
                        <button
                          key={opt.key}
                          className={itemClass}
                          onClick={() =>
                            runAction(() => convertAreaEntity(opt.target, opt.lType))
                          }
                        >
                          <span>{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Submenú: CAD / Forma */}
            {selected.kind !== 'poi' && (
              <div
                className="relative"
                onMouseEnter={() => handleSubEnter('cad')}
                onMouseLeave={handleSubLeave}
              >
                <button
                  className={`${itemClass} ${openSub === 'cad' ? 'bg-[#1D2535]' : ''}`}
                  onClick={() => handleSubClick('cad')}
                >
                  <span className="flex items-center gap-2">
                    <Wand2 className="w-3.5 h-3.5 text-[#34D399]" />
                    CAD / Forma
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-[#647088]" />
                </button>
                {openSub === 'cad' && (
                  <div
                    className={subWrapClass}
                    onMouseEnter={handleSubPanelEnter}
                    onMouseLeave={handleSubLeave}
                  >
                    <div className={subPanelClass}>
                      {selected.kind === 'building' && (
                        <>
                          {activeBuilding?.rect && (
                            <button
                              className={itemClass}
                              onClick={() =>
                                runAction(() =>
                                  convertBuildingRectToPolygon(selected.districtId, selected.id),
                                )
                              }
                            >
                              <span>Convertir a polígono</span>
                            </button>
                          )}
                          <button
                            className={itemClass}
                            onClick={() => runAction(() => rotateSelectedBuilding(90))}
                          >
                            <span>Rotar +90°</span>
                          </button>
                          <button
                            className={itemClass}
                            onClick={() => runAction(() => rotateSelectedBuilding(45))}
                          >
                            <span>Rotar +45°</span>
                          </button>
                          <button
                            className={itemClass}
                            onClick={() =>
                              runAction(() =>
                                mirrorBuildings(
                                  [{ districtId: selected.districtId, id: selected.id }],
                                  'x',
                                  false,
                                ),
                              )
                            }
                          >
                            <span>Espejo H</span>
                          </button>
                          <button
                            className={itemClass}
                            onClick={() =>
                              runAction(() =>
                                mirrorBuildings(
                                  [{ districtId: selected.districtId, id: selected.id }],
                                  'y',
                                  false,
                                ),
                              )
                            }
                          >
                            <span>Espejo V</span>
                          </button>
                          <button
                            className={itemClass}
                            onClick={() =>
                              runAction(() => {
                                const sid = saveBuildingAsStamp(selected.districtId, selected.id)
                                if (sid) showToast(`Guardado como sello (${sid}).`, 'ok')
                              })
                            }
                          >
                            <span>Guardar como sello 1:1</span>
                          </button>
                          <div className="my-1 border-t border-[#232B3A]" />
                        </>
                      )}
                      <button
                        className={itemClass}
                        onClick={() =>
                          runCmd(selected.kind === 'road' ? 'FILLET 10' : 'FILLET 4')
                        }
                      >
                        <span>Redondear (Fillet)</span>
                      </button>
                      <button className={itemClass} onClick={() => runCmd('SMOOTH 2')}>
                        <span>Suavizar (Spline)</span>
                      </button>
                      <button className={itemClass} onClick={() => runCmd('RECTO')}>
                        <span>Restaurar recto</span>
                      </button>
                      {selected.kind === 'road' && (
                        <>
                          <button className={itemClass} onClick={() => runCmd('INVERTIR')}>
                            <span>Invertir sentido</span>
                          </button>
                          <button
                            className={itemClass}
                            onClick={() => runAction(() => toggleRoadClosed(selected.id))}
                          >
                            <span>{activeRoad?.cerrado ? 'Abrir circuito' : 'Cerrar circuito'}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="my-1 border-t border-[#232B3A]" />

            <button className={itemClass} onClick={() => runAction(duplicateSelected)}>
              <span className="flex items-center gap-2"><Copy className="w-3.5 h-3.5 text-[#94A0B8]" />Duplicar</span>
              <span className="text-[9.5px] font-mono-tech text-[#647088]">Ctrl+D</span>
            </button>
            <button className={itemClass} onClick={() => runAction(() => openQuickCmd(''))}>
              <span className="flex items-center gap-2"><Terminal className="w-3.5 h-3.5 text-[#E5A93C]" />Comandos...</span>
              <span className="text-[9.5px] font-mono-tech text-[#647088]">Enter</span>
            </button>
            <button
              className={`${itemClass} text-[#FDA4AF] hover:bg-[#3A1722]`}
              onClick={() => runAction(deleteSelected)}
            >
              <span className="flex items-center gap-2"><Trash2 className="w-3.5 h-3.5" />Eliminar</span>
              <span className="text-[9.5px] font-mono-tech opacity-70">Supr</span>
            </button>
          </>
        ) : (
          <>
            <button className={itemClass} onClick={() => runAction(requestFitAll)}>
              <span className="flex items-center gap-2"><Maximize2 className="w-3.5 h-3.5 text-[#94A0B8]" />Encajar mapa</span>
              <span className="text-[9.5px] font-mono-tech text-[#647088]">F</span>
            </button>
            <button className={itemClass} onClick={() => runAction(toggleStampsWindow)}>
              <span className="flex items-center gap-2"><Stamp className="w-3.5 h-3.5 text-[#F0BA52]" />Catálogo de Sellos</span>
              <span className="text-[9.5px] font-mono-tech text-[#647088]">K</span>
            </button>
            <button className={itemClass} onClick={() => runAction(() => setOsnapModalOpen(true))}>
              <span className="flex items-center gap-2"><Crosshair className="w-3.5 h-3.5 text-[#34D399]" />Ajustes OSNAP</span>
              <span className="text-[9.5px] font-mono-tech text-[#647088]">F3</span>
            </button>
            <button className={itemClass} onClick={() => runAction(() => toggleLayerVisibility('labels'))}>
              <span className="flex items-center gap-2"><Eye className="w-3.5 h-3.5 text-[#38BDF8]" />{layerVisibility.labels ? 'Ocultar etiquetas' : 'Mostrar etiquetas'}</span>
              <span className="text-[9.5px] font-mono-tech text-[#647088]">T</span>
            </button>
            <button className={itemClass} onClick={() => runAction(toggleXrayMode)}>
              <span className="flex items-center gap-2"><Layers className="w-3.5 h-3.5 text-[#E5A93C]" />{xrayMode ? 'Desactivar Rayos X' : 'Modo Rayos X'}</span>
              <span className="text-[9.5px] font-mono-tech text-[#647088]">Alt+X</span>
            </button>
            <button className={itemClass} onClick={() => runAction(toggleTopoEdit)}>
              <span className="flex items-center gap-2">
                <Crosshair className={`w-3.5 h-3.5 ${topoEditEnabled ? 'text-[#38BDF8]' : 'text-[#647088]'}`} />
                {topoEditEnabled ? 'Edición Topológica: ON' : 'Edición Topológica: OFF'}
              </span>
              <span className="text-[9.5px] font-mono-tech text-[#647088]">TOPO</span>
            </button>
            <button className={itemClass} onClick={() => runAction(() => toggleLayersWindow())}>
              <span className="flex items-center gap-2"><Layers className="w-3.5 h-3.5 text-[#94A0B8]" />Capas y Calco CAD</span>
              <span className="text-[9.5px] font-mono-tech text-[#647088]">L</span>
            </button>
            <button className={itemClass} onClick={() => runAction(() => openQuickCmd(''))}>
              <span className="flex items-center gap-2"><Terminal className="w-3.5 h-3.5 text-[#E5A93C]" />Comandos...</span>
              <span className="text-[9.5px] font-mono-tech text-[#647088]">/</span>
            </button>
            <div className="my-1 border-t border-[#232B3A]" />
            <button className={itemClass} onClick={() => runAction(undo)}>
              <span className="flex items-center gap-2"><Undo2 className="w-3.5 h-3.5 text-[#94A0B8]" />Deshacer</span>
              <span className="text-[9.5px] font-mono-tech text-[#647088]">Ctrl+Z</span>
            </button>
            <button className={itemClass} onClick={() => runAction(redo)}>
              <span className="flex items-center gap-2"><Redo2 className="w-3.5 h-3.5 text-[#94A0B8]" />Rehacer</span>
              <span className="text-[9.5px] font-mono-tech text-[#647088]">Ctrl+Y</span>
            </button>
          </>
        )}
      </div>
    </div>
  )
}

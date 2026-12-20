import React from 'react'
import { worldToUnreal } from '../canvas/coords'
import { useT } from '../i18n/useT'
import { useEditorStore } from '../store/useEditorStore'

export const StatusBar: React.FC = () => {
  const cursorWorld = useEditorStore((s) => s.cursorWorld)
  const zoomScale = useEditorStore((s) => s.zoomScale)
  const snapEnabled = useEditorStore((s) => s.snapEnabled)
  const snapStepM = useEditorStore((s) => s.snapStepM)
  const snapOptions = useEditorStore((s) => s.snapOptions)
  const orthoEnabled = useEditorStore((s) => s.orthoEnabled)
  const projectIndex = useEditorStore((s) => s.projectIndex)
  const activeTool = useEditorStore((s) => s.activeTool)
  const lastSavedAt = useEditorStore((s) => s.lastSavedAt)
  const t = useT()

  const coords = projectIndex?.coordenadas ?? {
    unidades: 'm' as const,
    sistema: 'blender_cad_y_up' as const,
    unreal_escala_cm: 100,
    origen_m: [0, 0] as [number, number],
    limites_m: { min_x: -600, max_x: 600, min_y: -600, max_y: 600 },
  }

  const ue = worldToUnreal(cursorWorld[0], cursorWorld[1], coords)

  const toolHelp: Record<string, string> = {
    select: t(
      'Clic selecciona · M mueve · Ctrl+D duplica · Supr borra · Espacio panea',
      'Click selects · M moves · Ctrl+D duplicates · Del deletes · Space pans',
    ),
    pan: t('Arrastra para mover vista · Rueda zoom', 'Drag to pan · Wheel zooms'),
    district: t(
      'Clic vértices · Teclea L+Tab+∠ o Enter cierra · Ctrl+Z deshace vértice',
      'Click vertices · Type L+Tab+∠ or Enter closes · Ctrl+Z undoes vertex',
    ),
    building: t(
      'Arrastra o clic+teclea W+Tab+H+Enter en medidas exactas',
      'Drag or click+type W+Tab+H+Enter for exact dimensions',
    ),
    road: t(
      'Clic tramos · Teclea L+Tab+∠ · Doble clic / Enter finaliza',
      'Click segments · Type L+Tab+∠ · Double-click / Enter finishes',
    ),
    landscape: t(
      'Clic vértices de área verde/agua/fuente · L+Tab+∠ · Enter cierra',
      'Click green/water/fountain vertices · L+Tab+∠ · Enter closes',
    ),
    poi: t('Clic para colocar hito / evento (POI)', 'Click to place landmark / event (POI)'),
    ruler: t(
      'Regla multimodo (teclas 1..4): Distancia, Área, Ángulo o Radio',
      'Multi-mode ruler (keys 1..4): Distance, Area, Angle or Radius',
    ),
  }

  return (
    <footer className="h-7 shrink-0 bg-[#0A0C10] border-t border-[#232B3A] text-[#94A0B8] px-3 flex items-center justify-between gap-4 text-[11px] font-mono-tech">
      <div className="flex items-center gap-3.5">
        <span>
          {t('MUNDO', 'WORLD')}:{' '}
          <b className="text-[#E5A93C]">
            {cursorWorld[0]}m, {cursorWorld[1]}m
          </b>
        </span>
        <span>
          CM:{' '}
          <b className="text-[#38BDF8]">
            {ue.xCm}, {ue.yCm} cm
          </b>
        </span>
        <span>
          ZOOM: <b className="text-[#EDF0F5]">{Math.round(zoomScale * 100)}%</b>
        </span>
        <span>
          SNAP:{' '}
          <b className={snapEnabled ? 'text-[#34D399]' : 'text-[#647088]'}>
            {snapEnabled
              ? `${snapStepM}m [${[
                  snapOptions.grid ? 'G' : '',
                  snapOptions.vertex ? 'V' : '',
                  snapOptions.midpoint ? 'M' : '',
                  snapOptions.edge ? 'B' : '',
                ]
                  .filter(Boolean)
                  .join('·') || 'NONE'}]`
              : 'F3 OFF'}
          </b>
        </span>
        <span>
          {t('ORTO', 'ORTHO')}:{' '}
          <b className={orthoEnabled ? 'text-[#38BDF8]' : 'text-[#647088]'}>
            {orthoEnabled ? 'F8 ON' : 'OFF'}
          </b>
        </span>
      </div>

      <div className="truncate text-[#647088] hidden xl:block">
        {toolHelp[activeTool] || ''}
      </div>

      <div className="shrink-0 text-[#34D399]">
        {lastSavedAt
          ? `${t('Guardado', 'Saved')} ${lastSavedAt.slice(11, 19)}`
          : t('Sin guardar aún', 'Not saved yet')}
      </div>
    </footer>
  )
}

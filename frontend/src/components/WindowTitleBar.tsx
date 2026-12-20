import React, { useState } from 'react'
import { Copy, Minus, Square, X } from 'lucide-react'
import { desktopApi } from '../api/bridge'
import { useT } from '../i18n/useT'
import { useEditorStore } from '../store/useEditorStore'

interface WindowTitleBarProps {
  version?: string
  projectName?: string | null
  hasUnsaved?: boolean
  onRequestCloseApp: () => void
}

export const WindowTitleBar: React.FC<WindowTitleBarProps> = ({
  version,
  projectName,
  hasUnsaved = false,
  onRequestCloseApp,
}) => {
  const [maximized, setMaximized] = useState(false)
  const locale = useEditorStore((s) => s.locale)
  const setLocale = useEditorStore((s) => s.setLocale)
  const t = useT()

  const handleToggleMaximize = async () => {
    try {
      const res = await desktopApi.windowToggleMaximize()
      setMaximized(res.maximized)
    } catch {
      setMaximized((v) => !v)
    }
  }

  return (
    <header className="h-8 shrink-0 bg-[#07090D] border-b border-[#1E2534] flex items-center justify-between select-none z-50">
      {/* Zona arrastrable de la ventana */}
      <div
        className="pywebview-drag-region flex-1 h-full flex items-center gap-2.5 pl-3 pr-2 min-w-0"
        onDoubleClick={handleToggleMaximize}
      >
        <img
          src="./icon.png"
          alt="CityCad"
          className="w-4 h-4 shrink-0 pointer-events-none"
          draggable={false}
        />
        <span className="text-[11px] font-bold tracking-[0.14em] text-[#EDF0F5] shrink-0">
          CITYCAD MASTERPLAN
        </span>
        {version && (
          <span className="px-1.5 py-[1px] text-[9px] font-mono-tech font-bold bg-[#141923] border border-[#283246] text-[#E5A93C] shrink-0">
            v{version.replace(/^v/i, '')}
          </span>
        )}
        {projectName && (
          <>
            <span className="text-[#2E374A] text-xs shrink-0">/</span>
            <span className="text-[11px] text-[#94A0B8] font-medium truncate">
              {projectName}
            </span>
            {hasUnsaved && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-[#E5A93C] shrink-0"
                title={t('Hay cambios sin guardar', 'Unsaved changes')}
              />
            )}
          </>
        )}
      </div>

      {/* Selector de idioma ES / EN + Controles nativos brutalistas */}
      <div className="flex items-stretch h-full shrink-0">
        <div className="flex items-center px-2 mr-1">
          <div className="flex items-center border border-[#252E40] bg-[#0D1118] overflow-hidden">
            <button
              type="button"
              onClick={() => setLocale('es')}
              title="Español"
              className={`px-1.5 py-[2px] text-[9.5px] font-mono-tech font-bold cursor-pointer transition-colors ${
                locale === 'es'
                  ? 'bg-[#E5A93C] text-[#0B0D11]'
                  : 'text-[#647088] hover:text-[#EDF0F5]'
              }`}
            >
              ES
            </button>
            <button
              type="button"
              onClick={() => setLocale('en')}
              title="English"
              className={`px-1.5 py-[2px] text-[9.5px] font-mono-tech font-bold cursor-pointer transition-colors ${
                locale === 'en'
                  ? 'bg-[#38BDF8] text-[#0B0D11]'
                  : 'text-[#647088] hover:text-[#EDF0F5]'
              }`}
            >
              EN
            </button>
          </div>
        </div>
        <button
          type="button"
          title={t('Minimizar', 'Minimize')}
          onClick={() => {
            void desktopApi.windowMinimize()
          }}
          className="w-11 h-full flex items-center justify-center text-[#94A0B8] hover:text-[#EDF0F5] hover:bg-[#161C27] transition-colors cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          title={maximized ? t('Restaurar', 'Restore') : t('Maximizar', 'Maximize')}
          onClick={() => {
            void handleToggleMaximize()
          }}
          className="w-11 h-full flex items-center justify-center text-[#94A0B8] hover:text-[#EDF0F5] hover:bg-[#161C27] transition-colors cursor-pointer"
        >
          {maximized ? (
            <Copy className="w-3 h-3" />
          ) : (
            <Square className="w-3 h-3" />
          )}
        </button>
        <button
          type="button"
          title={t('Cerrar', 'Close')}
          onClick={onRequestCloseApp}
          className="w-11 h-full flex items-center justify-center text-[#94A0B8] hover:text-white hover:bg-[#E11D48] transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  )
}

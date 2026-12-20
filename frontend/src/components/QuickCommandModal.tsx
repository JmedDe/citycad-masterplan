import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Command, X } from 'lucide-react'
import { executeCadCommand, getMatchingCommands } from '../commands/cadCommands'
import { useT } from '../i18n/useT'
import { useEditorStore } from '../store/useEditorStore'

interface QuickCommandModalProps {
  onSave: () => Promise<void>
  onExportAi: () => Promise<void>
}

export const QuickCommandModal: React.FC<QuickCommandModalProps> = ({
  onSave,
  onExportAi,
}) => {
  const open = useEditorStore((s) => s.quickCmdOpen)
  const initial = useEditorStore((s) => s.quickCmdInitial)
  const closeQuickCmd = useEditorStore((s) => s.closeQuickCmd)
  const selected = useEditorStore((s) => s.selected)
  const selectedBuildings = useEditorStore((s) => s.selectedBuildings)
  const t = useT()

  const [query, setQuery] = useState('')
  const [highlightIdx, setHighlightIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    setQuery(initial)
    setHighlightIdx(0)
    const id = window.requestAnimationFrame(() => {
      const el = inputRef.current
      if (el) {
        el.focus()
        el.setSelectionRange(el.value.length, el.value.length)
      }
    })
    return () => window.cancelAnimationFrame(id)
  }, [open, initial])

  const matches = useMemo(
    () => getMatchingCommands(query, selected, selectedBuildings.length).slice(0, 7),
    [query, selected, selectedBuildings.length],
  )

  useEffect(() => {
    setHighlightIdx(0)
  }, [query])

  if (!open) return null

  const contextLabel =
    selectedBuildings.length >= 2
      ? `${selectedBuildings.length} ${t('BLOQUES', 'BLOCKS')}`
      : selected?.kind === 'building'
        ? `${selected.id} · ${t('Edificio', 'Building')}`
        : selected?.kind === 'road'
          ? `${selected.id} · ${t('Camino', 'Path')}`
          : selected?.kind === 'district'
            ? `${selected.id} · ${t('Distrito', 'District')}`
            : selected?.kind === 'landscape'
              ? `${selected.id} · ${t('Entorno', 'Landscape')}`
              : selected?.kind === 'poi'
                ? `${selected.id} · POI`
                : 'General'

  const runSelection = async (rawCmd: string) => {
    closeQuickCmd()
    await executeCadCommand(rawCmd, { onSave, onExportAi })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 bg-black/35"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeQuickCmd()
      }}
    >
      <div className="w-[520px] max-w-[92vw] dark-card border border-[#3B465C] border-t-2 border-t-[#E5A93C] shadow-[0_24px_60px_rgba(0,0,0,0.85)] overflow-hidden">
        <div className="flex items-center gap-2.5 px-3.5 py-2.5 bg-[#0D1016] border-b border-[#242C3B]">
          <Command className="w-4 h-4 text-[#E5A93C] shrink-0" />
          <span className="px-1.5 py-0.5 text-[10px] font-mono-tech bg-[#1B212C] border border-[#2E384B] text-[#38BDF8] shrink-0">
            {contextLabel}
          </span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={async (e) => {
              if (e.key === 'Escape') {
                e.preventDefault()
                e.stopPropagation()
                closeQuickCmd()
              } else if (e.key === 'ArrowDown') {
                e.preventDefault()
                setHighlightIdx((i) => (matches.length ? (i + 1) % matches.length : 0))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setHighlightIdx((i) =>
                  matches.length ? (i - 1 + matches.length) % matches.length : 0,
                )
              } else if (e.key === 'Tab') {
                e.preventDefault()
                const picked = matches[highlightIdx]
                if (picked) setQuery(`${picked.cmd} `)
              } else if (e.key === 'Enter') {
                e.preventDefault()
                e.stopPropagation()
                const trimmed = query.trim()
                const hasArgs = trimmed.includes(' ')
                const picked = matches[highlightIdx]
                if (!trimmed && picked) {
                  await runSelection(picked.cmd)
                } else if (
                  !hasArgs &&
                  picked &&
                  !picked.aliases.includes(trimmed.toUpperCase()) &&
                  picked.cmd !== trimmed.toUpperCase() &&
                  picked.cmd.startsWith(trimmed.toUpperCase())
                ) {
                  await runSelection(picked.cmd)
                } else if (trimmed) {
                  await runSelection(trimmed)
                } else {
                  closeQuickCmd()
                }
              }
            }}
            placeholder={t(
              'Escribe un comando CAD (FILLET 8, SMOOTH, RECTO, OFFSET, MIRROR X, ARRAY 3 2...)',
              'Type a CAD command (FILLET 8, SMOOTH, RECTO, OFFSET, MIRROR X, ARRAY 3 2, MOVE...)',
            )}
            className="flex-1 bg-transparent text-xs font-mono-tech text-[#EDF0F5] placeholder:text-[#55607A] focus:outline-none"
          />
          <button
            type="button"
            onClick={closeQuickCmd}
            className="p-1 text-[#647088] hover:text-[#F43F5E] cursor-pointer"
            title={t('Cerrar (Esc)', 'Close (Esc)')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto divide-y divide-[#1A202C]">
          {matches.length === 0 ? (
            <div className="px-4 py-3 text-xs font-mono-tech text-[#647088]">
              {t(
                'Sin coincidencias. Pulsa Enter para intentar ejecutar directamente o Esc para cerrar.',
                'No matches. Press Enter to run directly or Esc to close.',
              )}
            </div>
          ) : (
            matches.map((m, idx) => {
              const active = idx === highlightIdx
              return (
                <button
                  key={m.cmd}
                  type="button"
                  onMouseEnter={() => setHighlightIdx(idx)}
                  onClick={() => runSelection(m.cmd)}
                  className={`w-full text-left px-3.5 py-2 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                    active ? 'bg-[#1D2433]' : 'bg-[#11151C] hover:bg-[#171D28]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold font-mono-tech text-[#F0BA52]">
                        {m.syntax}
                      </span>
                      {m.aliases.length > 0 && (
                        <span className="text-[10px] font-mono-tech text-[#647088]">
                          [{m.aliases.join(', ')}]
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#94A0B8] truncate">{m.desc}</div>
                  </div>
                  <span className="text-[9.5px] font-mono-tech text-[#38BDF8] shrink-0">
                    {active ? 'ENTER ↵' : ''}
                  </span>
                </button>
              )
            })
          )}
        </div>

        <div className="px-3.5 py-1.5 bg-[#0B0D11] border-t border-[#1F2736] flex items-center justify-between text-[10px] font-mono-tech text-[#647088]">
          <span>{t('↑↓ navegar · Tab autocompletar · Enter ejecutar', '↑↓ navigate · Tab autocomplete · Enter run')}</span>
          <span>{t('Esc cerrar', 'Esc close')}</span>
        </div>
      </div>
    </div>
  )
}

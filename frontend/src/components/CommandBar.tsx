import React, { useRef, useState } from 'react'
import { Terminal } from 'lucide-react'
import { executeCadCommand } from '../commands/cadCommands'
import { useT } from '../i18n/useT'

interface CommandBarProps {
  onSave: () => Promise<void>
  onExportAi: () => Promise<void>
}

export const CommandBar: React.FC<CommandBarProps> = ({ onSave, onExportAi }) => {
  const [cmd, setCmd] = useState('')
  const inputRef = useRef<HTMLInputElement | null>(null)
  const t = useT()

  const execute = async (raw: string) => {
    await executeCadCommand(raw, { onSave, onExportAi })
    setCmd('')
    inputRef.current?.blur()
  }

  return (
    <div className="h-7 shrink-0 bg-[#101319] border-t border-[#242B3A] px-3 flex items-center gap-2 text-xs font-mono-tech">
      <Terminal className="w-3.5 h-3.5 text-[#E5A93C] shrink-0" />
      <span className="text-[10px] uppercase tracking-wider text-[#647088] shrink-0">
        CMD (/):
      </span>
      <input
        ref={inputRef}
        value={cmd}
        onChange={(e) => setCmd(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            execute(cmd)
          } else if (e.key === 'Escape') {
            setCmd('')
            inputRef.current?.blur()
          }
        }}
        placeholder={t(
          'Comando rápido: FILLET 8, SMOOTH, RECTO, OFFSET 6, MIRROR X, ARRAY 3 2, UNION, SAVE (o escribe con algo seleccionado)',
          'Quick command: FILLET 8, SMOOTH, RECTO, OFFSET 6, MIRROR X, ARRAY 3 2, UNION, MOVE, SAVE (or type with selection)',
        )}
        className="flex-1 bg-transparent text-[#EDF0F5] placeholder:text-[#4F5A70] focus:outline-none text-[11px]"
      />
    </div>
  )
}

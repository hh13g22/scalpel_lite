import { Attention } from '@icon-park/react'
import { useEffect, useState } from 'react'
import { m } from '@shared/paraglide/messages.js'
import { Chrome } from '../secondary-overlay/Chrome'

/** The bundled Temple Solver page in Scalpel's window frame, with the snake strategy behind (!). */
export function TempleSolver(): JSX.Element {
  const [guide, setGuide] = useState(false)
  // Reloaded to pick up a new theme; the solver saves its board on every change.
  const [themeChanges, setThemeChanges] = useState(0)
  useEffect(
    () =>
      window.api.onSettingUpdated((key) => {
        if (key === 'themeId' || key === 'customThemePalette' || key === 'fontScale') setThemeChanges((n) => n + 1)
      }),
    [],
  )
  return (
    <Chrome
      title={m.temple_title()}
      onClose={() => window.api.toggleTempleSolver()}
      headerEnd={
        <button
          onClick={() => setGuide(!guide)}
          title={m.temple_guide_title()}
          aria-label={m.temple_guide_title()}
          aria-expanded={guide}
          className={`btn-ghost shrink-0 w-6 h-6 flex items-center justify-center ${guide ? 'text-accent' : 'text-text-dim hover:text-text'}`}
          style={{ lineHeight: 0 }}
        >
          <Attention size={15} theme="outline" fill="currentColor" />
        </button>
      }
    >
      <div className="relative flex-1 min-h-0">
        <iframe
          key={themeChanges}
          src="scalpel-temple://solver/index.html"
          title={m.temple_title()}
          // No top navigation; links open in the default browser through the navigation guard.
          sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
          allow="clipboard-read; clipboard-write"
          // Focused so Ctrl+V reaches the solver as soon as the window has the keyboard.
          onLoad={(e) => e.currentTarget.focus()}
          className="block w-full h-full border-0"
        />
        {guide && <SnakeGuide onClose={() => setGuide(false)} />}
      </div>
    </Chrome>
  )
}

function SnakeGuide({ onClose }: { onClose: () => void }): JSX.Element {
  const sections: [string, string[]][] = [
    [
      m.temple_guide_build(),
      [
        m.temple_guide_build_1(),
        m.temple_guide_build_2(),
        m.temple_guide_build_3(),
        m.temple_guide_build_4(),
        m.temple_guide_build_5(),
      ],
    ],
    [
      m.temple_guide_keep(),
      [
        m.temple_guide_keep_5(),
        m.temple_guide_keep_6(),
        m.temple_guide_keep_7(),
        m.temple_guide_keep_1(),
        m.temple_guide_keep_2(),
        m.temple_guide_keep_3(),
        m.temple_guide_keep_4(),
      ],
    ],
    [m.temple_guide_turn(), [m.temple_guide_turn_1(), m.temple_guide_turn_2(), m.temple_guide_turn_3()]],
  ]
  return (
    <div
      role="dialog"
      aria-label={m.temple_guide_title()}
      className="absolute top-2 right-2 w-[400px] max-w-[calc(100%-16px)] max-h-[calc(100%-16px)] overflow-y-auto rounded border border-border bg-bg-solid p-4 flex flex-col gap-3 text-[12px] leading-snug shadow-2xl"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-semibold text-accent">{m.temple_guide_title()}</h2>
        <button onClick={onClose} className="text-[11px] text-text-dim hover:text-text px-2 py-1">
          {m.temple_guide_close()}
        </button>
      </div>
      <p>{m.temple_guide_intro()}</p>
      <p className="text-text-dim">{m.temple_guide_first()}</p>
      {sections.map(([heading, steps]) => (
        <section key={heading} className="flex flex-col gap-1.5">
          <h3 className="font-semibold">{heading}</h3>
          <ol className="list-decimal pl-5 flex flex-col gap-1.5 text-text-dim">
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  )
}

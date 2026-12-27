import { Admin } from '../pages/admin'
import { Customer } from '../pages/customer'
import { useSession, demo } from '../entities/session'
import { api } from '../shared/api'
import { LogOut } from 'lucide-react'
import { Action } from '../shared/ui'
import 'tailwindcss/index.css'
export function App() {
  const { data } = useSession(),
    biz = location.pathname.split('/b/')[1]
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-white focus:p-3"
      >
        К содержанию
      </a>
      <header className="border-b border-zinc-200 bg-white">
        <div className="flex items-center justify-between gap-2 max-w-[1480px] px-4 md:px-10 mx-auto min-h-16 py-2 md:min-h-20">
          <a
            translate="no"
            aria-label="Ipanema"
            className="grid shrink-0 text-right hover:no-underline!"
            href={biz ? '/b/' + biz : '/'}
          >
            <span className="text-[30px] md:text-[36px] leading-none font-semibold tracking-[-0.04em] text-[#ed008b]">
              ipanema
            </span>
            <span className="text-[11px] leading-tight tracking-[.08em] text-[#566571]">
              аренда залов
            </span>
          </a>
          {data?.phone ? (
            <div className="flex items-center gap-1 sm:gap-3">
              <span className="text-xs text-zinc-600 tabular-nums sm:text-sm">{data.phone}</span>
              <Action
                plain
                run={async () => {
                  await api('logout')
                  location.reload()
                }}
              >
                <LogOut aria-hidden size={17} />
                <span className="max-[400px]:sr-only">Выйти</span>
              </Action>
            </div>
          ) : (
            <a className="text-end font-medium text-[#ad0062]" href={biz ? '/' : '/b/' + demo}>
              {biz ? 'Для студий' : 'Забронировать зал ↗'}
            </a>
          )}
        </div>
      </header>
      <main id="main" className="max-w-[1480px] mx-auto px-4 md:px-10 py-6">
        {biz ? <Customer biz={biz} /> : <Admin />}
      </main>
    </>
  )
}

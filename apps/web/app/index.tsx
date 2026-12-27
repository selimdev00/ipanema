import { Admin } from '../pages/admin'
import { Customer } from '../pages/customer'
import { useSession, demo } from '../entities/session'
import { api } from '../shared/api'
import { Action, Menu } from '../shared/ui'
import 'tailwindcss/index.css'
export function App() {
  const { data } = useSession(),
    biz = location.pathname.split('/b/')[1]
  return (
    <>
      <header className="bg-[#123e36] text-white">
        <div className="flex items-center justify-between max-w-[1480px] px-4 md:px-10 mx-auto h-16">
          <a
            className="flex items-center gap-2.5 text-[25px] font-bold tracking-[-0.04em]"
            href={biz ? '/b/' + biz : '/'}
          >
            <svg
              className="text-[#e9fa8d]"
              width="30"
              height="32"
              viewBox="0 0 30 32"
              fill="none"
              stroke="currentColor"
              strokeWidth="4"
            >
              <path d="M3 30V13a12 12 0 0124 0v17M11 30V13a4 4 0 018 0v17" />
            </svg>
            ipanema
          </a>
          {data?.phone ? (
            <Menu title={data.phone}>
              <Action
                run={async () => {
                  await api('logout')
                  location.reload()
                }}
              >
                Выйти
              </Action>
            </Menu>
          ) : (
            <a href={biz ? '/' : '/b/' + demo}>{biz ? 'Для студий' : 'Забронировать зал ↗'}</a>
          )}
        </div>
      </header>
      <main className="max-w-[1480px] mx-auto px-4 md:px-10 py-6">
        {biz ? <Customer biz={biz} /> : <Admin />}
      </main>
    </>
  )
}

import { useState } from 'react'
import { Icon, type IconName } from './components/icons'
import { BudgetScreen } from './screens/BudgetScreen'
import { DebtsScreen, type DebtsIntent } from './screens/debts/DebtsScreen'
import { PlanScreen } from './screens/PlanScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { SummaryScreen } from './screens/SummaryScreen'

export type Tab = 'resumen' | 'deudas' | 'plan' | 'presupuesto' | 'ajustes'

const TABS: readonly { readonly id: Tab; readonly label: string; readonly icon: IconName }[] = [
  { id: 'resumen', label: 'Resumen', icon: 'home' },
  { id: 'deudas', label: 'Deudas', icon: 'list' },
  { id: 'plan', label: 'Plan', icon: 'route' },
  { id: 'presupuesto', label: 'Presupuesto', icon: 'wallet' },
  { id: 'ajustes', label: 'Ajustes', icon: 'gear' },
]

export interface NavigateOptions {
  readonly debtsIntent?: DebtsIntent
}

interface Navigation {
  readonly tab: Tab
  readonly debtsIntent: DebtsIntent | null
  /** Cambia en cada navegación para que la pantalla parta desde cero. */
  readonly key: number
}

/** Estructura principal: pantalla activa y barra de pestañas inferior. */
export function Shell() {
  const [navigation, setNavigation] = useState<Navigation>({ tab: 'resumen', debtsIntent: null, key: 0 })

  const navigate = (tab: Tab, options?: NavigateOptions): void => {
    setNavigation((current) => ({ tab, debtsIntent: options?.debtsIntent ?? null, key: current.key + 1 }))
    window.scrollTo({ top: 0 })
  }

  return (
    <div className="shell">
      <main className="shell__main" key={navigation.key}>
        {navigation.tab === 'resumen' && <SummaryScreen onNavigate={navigate} />}
        {navigation.tab === 'deudas' && <DebtsScreen startWith={navigation.debtsIntent} />}
        {navigation.tab === 'plan' && <PlanScreen />}
        {navigation.tab === 'presupuesto' && <BudgetScreen />}
        {navigation.tab === 'ajustes' && <SettingsScreen />}
      </main>
      <nav className="tabbar" aria-label="Secciones">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={tab.id === navigation.tab ? 'tabbar__item tabbar__item--active' : 'tabbar__item'}
            aria-current={tab.id === navigation.tab ? 'page' : undefined}
            onClick={() => {
              navigate(tab.id)
            }}
          >
            <Icon name={tab.icon} />
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}

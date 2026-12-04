import { addMonths, type YearMonth } from '../../domain/dates'
import type { MonthPoint } from '../../domain/payoff/simulate'
import { formatPesosCompact, formatShortMonthYear } from '../../shared/format'

export interface ChartSeries {
  readonly id: string
  readonly label: string
  /** Clase CSS que define el color de la línea y de la leyenda. */
  readonly tone: 'primary' | 'secondary' | 'muted'
  readonly points: readonly MonthPoint[]
}

interface BalanceChartProps {
  readonly series: readonly ChartSeries[]
  readonly startMonth: YearMonth
  readonly description: string
}

const WIDTH = 320
const HEIGHT = 170
const PADDING = { top: 10, right: 14, bottom: 26, left: 52 }
const MAX_POINTS = 180

/** Gráfico de líneas del saldo total mes a mes (SVG propio, sin librerías). */
export function BalanceChart({ series, startMonth, description }: BalanceChartProps) {
  const visible = series.filter((item) => item.points.length > 1)
  if (visible.length === 0) return null

  const maxMonth = Math.max(1, ...visible.map((item) => item.points.at(-1)?.month ?? 0))
  const maxBalance = Math.max(1, ...visible.flatMap((item) => item.points.map((point) => point.totalBalance)))
  const innerWidth = WIDTH - PADDING.left - PADDING.right
  const innerHeight = HEIGHT - PADDING.top - PADDING.bottom
  const x = (month: number): number => PADDING.left + (month / maxMonth) * innerWidth
  const y = (value: number): number => PADDING.top + (1 - value / maxBalance) * innerHeight
  const baseline = y(0)

  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`} role="img" aria-label={description}>
        <line className="chart__axis" x1={PADDING.left} x2={WIDTH - PADDING.right} y1={baseline} y2={baseline} />
        <line className="chart__grid" x1={PADDING.left} x2={WIDTH - PADDING.right} y1={y(maxBalance)} y2={y(maxBalance)} />
        <text className="chart__label" x={PADDING.left - 6} y={y(maxBalance) + 4} textAnchor="end">
          {formatPesosCompact(maxBalance)}
        </text>
        <text className="chart__label" x={PADDING.left - 6} y={baseline + 4} textAnchor="end">
          $0
        </text>
        <text className="chart__label" x={PADDING.left} y={HEIGHT - 6} textAnchor="start">
          Hoy
        </text>
        <text className="chart__label" x={WIDTH - PADDING.right} y={HEIGHT - 6} textAnchor="end">
          {formatShortMonthYear(addMonths(startMonth, maxMonth))}
        </text>
        {visible.map((item) => (
          <polyline
            key={item.id}
            className={`chart__line chart__line--${item.tone}`}
            points={downsample(item.points)
              .map((point) => `${x(point.month).toFixed(1)},${y(point.totalBalance).toFixed(1)}`)
              .join(' ')}
          />
        ))}
      </svg>
      <figcaption>
        <ul className="legend">
          {visible.map((item) => (
            <li key={item.id}>
              <span className={`legend__swatch legend__swatch--${item.tone}`} aria-hidden="true" />
              {item.label}
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  )
}

/** Reduce la cantidad de puntos en planes muy largos, conservando el primero y el último. */
function downsample(points: readonly MonthPoint[]): readonly MonthPoint[] {
  if (points.length <= MAX_POINTS) return points
  const step = Math.ceil(points.length / MAX_POINTS)
  const sampled = points.filter((_, index) => index % step === 0)
  const last = points.at(-1)
  if (last && sampled.at(-1) !== last) sampled.push(last)
  return sampled
}

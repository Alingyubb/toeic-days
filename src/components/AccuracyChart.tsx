import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export interface AccuracyPoint {
  date: string
  listening: number | null
  reading: number | null
}

const shortDate = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`
const SERIES = [
  ['listening', '聽力', 'var(--series-listening)'],
  ['reading', '閱讀', 'var(--series-reading)'],
] as const

export default function AccuracyChart({ points }: { points: AccuracyPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
        <CartesianGrid stroke="var(--line)" vertical={false} />
        <XAxis dataKey="date" tickFormatter={shortDate} stroke="var(--ink-2)" tickLine={false} axisLine={{ stroke: 'var(--line)' }} fontSize={13} minTickGap={24} />
        <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" stroke="var(--ink-2)" tickLine={false} axisLine={false} fontSize={13} />
        <Tooltip
          labelFormatter={(label) => shortDate(String(label))}
          formatter={(value) => `${value}%`}
          cursor={{ stroke: 'var(--ink-2)', strokeWidth: 1 }}
          contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12 }}
          itemStyle={{ color: 'var(--ink)' }}
          labelStyle={{ color: 'var(--ink-2)' }}
        />
        <Legend iconType="plainline" formatter={(name) => <span style={{ color: 'var(--ink)' }}>{name}</span>} />
        {SERIES.map(([key, name, color]) => (
          <Line key={key} dataKey={key} name={name} stroke={color} strokeWidth={2} connectNulls isAnimationActive={false}
            dot={{ r: 4, fill: color, stroke: 'var(--surface)', strokeWidth: 2 }} activeDot={{ r: 6 }} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  )
}

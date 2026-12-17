import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export interface WeeklyPoint {
  week: string
  value: number
}

/** 每週長條圖。單一數列，標題已說明內容，所以不另外放圖例。 */
export default function WeeklyChart({ points, unit }: { points: WeeklyPoint[]; unit: string }) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: -16 }} barCategoryGap="30%">
        <CartesianGrid stroke="var(--line)" vertical={false} />
        <XAxis dataKey="week" stroke="var(--ink-2)" tickLine={false} axisLine={{ stroke: 'var(--line)' }} fontSize={13} />
        <YAxis allowDecimals={false} stroke="var(--ink-2)" tickLine={false} axisLine={false} fontSize={13} />
        <Tooltip
          labelFormatter={(label) => `${label} 開始的一週`}
          formatter={(value) => [`${value} ${unit}`, '']}
          separator=""
          cursor={{ fill: 'var(--surface-2)' }}
          contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12 }}
          itemStyle={{ color: 'var(--ink)' }}
          labelStyle={{ color: 'var(--ink-2)' }}
        />
        <Bar dataKey="value" fill="var(--series-listening)" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  )
}

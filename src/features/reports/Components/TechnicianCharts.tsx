'use client'

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts'
import type { TechnicianMetrics } from '../Schema/reportTypes'

interface TechnicianBarChartProps {
  data: TechnicianMetrics[]
  formatCurrency: (value: number) => string
  labels?: { revenue: string; workedHours?: string; billedHours?: string }
}

export function TechnicianBarChart({ data, formatCurrency, labels }: TechnicianBarChartProps) {
  if (data.length === 0) return null

  const chartData = data.slice(0, 10).map((t) => ({
    name: t.techName.length > 20 ? t.techName.slice(0, 18) + '\u2026' : t.techName,
    billedHours: t.totalLaborHours,
    workedHours: t.workedHours || 0,
  }))

  return (
    <ResponsiveContainer width="100%" height={Math.max(250, chartData.length * 50)}>
      <BarChart
        data={chartData}
        layout="vertical"
        margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
      >
        <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
        <XAxis type="number" className="text-xs fill-muted-foreground" tick={{ fontSize: 12 }} />
        <YAxis
          type="category"
          dataKey="name"
          className="text-xs fill-muted-foreground"
          tick={{ fontSize: 12 }}
          width={140}
        />
        <Tooltip
          formatter={(value: any) => {
            if (typeof value === 'number') return [value.toFixed(1) + 'h']
            return [value]
          }}
          wrapperStyle={{ outline: 'none' }}
          contentStyle={{
            backgroundColor: 'var(--popover)',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            color: 'var(--popover-foreground)',
          }}
        />
        <Legend />
        <Bar
          dataKey="billedHours"
          name={labels?.billedHours ?? 'Billed Hours'}
          fill="#8b5cf6"
          radius={[0, 4, 4, 0]}
        />
        <Bar
          dataKey="workedHours"
          name={labels?.workedHours ?? 'Clocked Hours'}
          fill="#ec4899"
          radius={[0, 4, 4, 0]}
        />
      </BarChart>
    </ResponsiveContainer>
  )
}

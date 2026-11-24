'use client'

import { useMemo } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { useTranslations } from 'next-intl'
import { Building2, CreditCard, DollarSign, Users, Activity, UserPlus, Zap } from 'lucide-react'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
} from 'recharts'

type AdminStats = {
  totalUsers: number
  totalOrganizations: number
  totalActiveSubscriptions: number
  totalRevenue: number
  trialingSubscriptions?: number
  newUsersThisMonth?: number
  newUsersLastMonth?: number
  newOrgsThisMonth?: number
  newOrgsLastMonth?: number
  signupsByMonth?: { name: string; users: number }[]
  signupsByWeek?: { name: string; users: number }[]
  planCounts?: Record<string, number>
  latestOrganizations?: { id: string; name: string; createdAt: Date }[]
  latestUsers?: { id: string; name: string | null; email: string; createdAt: Date }[]
  unreadableOrganizations?: number
}

const PLAN_COLORS: Record<string, string> = {
  Starter: '#475569',
  Small: '#0ea5e9',
  Team: '#7c3aed',
  Large: '#f59e0b',
  Other: '#94a3b8',
}

function timeAgo(date: Date): string {
  const minutes = Math.floor((Date.now() - new Date(date).getTime()) / 60_000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d ago`
  return new Date(date).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function AdminOverview({ stats }: { stats: AdminStats }) {
  const t = useTranslations('admin')

  // Every figure below comes from the database. Nothing is extrapolated.
  const signupsByMonth = stats.signupsByMonth ?? []
  const signupsByWeek = stats.signupsByWeek ?? []

  const planDistribution = ['Starter', 'Small', 'Team', 'Large', 'Other']
    .map((name) => ({ name, value: stats.planCounts?.[name] ?? 0, color: PLAN_COLORS[name] }))
    .filter((p) => p.name !== 'Other' || p.value > 0)
  const hasPlans = planDistribution.some((p) => p.value > 0)

  const activity = useMemo(
    () =>
      [
        ...(stats.latestOrganizations ?? []).map((o) => ({
          key: `org-${o.id}`,
          at: new Date(o.createdAt),
          action: 'Organization created',
          detail: o.name,
          color: 'text-emerald-500',
          bg: 'bg-emerald-500/10',
        })),
        ...(stats.latestUsers ?? []).map((u) => ({
          key: `user-${u.id}`,
          at: new Date(u.createdAt),
          action: 'User signed up',
          detail: u.name ? `${u.name} (${u.email})` : u.email,
          color: 'text-sky-500',
          bg: 'bg-sky-500/10',
        })),
      ]
        .sort((a, b) => b.at.getTime() - a.at.getTime())
        .slice(0, 6),
    [stats.latestOrganizations, stats.latestUsers]
  )

  const monthNote = (thisMonth?: number, lastMonth?: number) =>
    thisMonth === undefined ? null : `${thisMonth} new this month · ${lastMonth ?? 0} last month`

  const cards = [
    {
      title: t('overview.totalUsers'),
      value: stats.totalUsers,
      icon: Users,
      href: '/admin/users',
      note: monthNote(stats.newUsersThisMonth, stats.newUsersLastMonth),
    },
    {
      title: t('overview.organizations'),
      value: stats.totalOrganizations,
      icon: Building2,
      href: '/admin/organizations',
      note: monthNote(stats.newOrgsThisMonth, stats.newOrgsLastMonth),
    },
    {
      title: t('overview.activeSubscriptions'),
      value: stats.totalActiveSubscriptions,
      icon: CreditCard,
      href: '/admin/organizations',
      note:
        stats.trialingSubscriptions === undefined
          ? null
          : `${stats.trialingSubscriptions} on free trial`,
    },
    {
      title: t('overview.monthlyRevenue'),
      value: `$${stats.totalRevenue.toFixed(2)}`,
      icon: DollarSign,
      href: '/admin/organizations',
      note: 'Base plan prices; annual plans ÷ 12; extra seats not included',
    },
  ]

  return (
    <div className="space-y-6">
      {(stats.unreadableOrganizations ?? 0) > 0 && (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          Subscription data could not be read for {stats.unreadableOrganizations} organization(s);
          the subscription and revenue figures below may be low.
        </p>
      )}
      {/* Top Stats Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <Link key={card.title} href={card.href} className="block group">
            <Card className="transition-all hover:bg-muted/50 border-border/50 hover:border-brand/50 shadow-sm hover:shadow-md relative overflow-hidden">
              <div className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-brand/0 via-brand/50 to-brand/0 opacity-0 group-hover:opacity-100 transition-opacity" />
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {card.title}
                </CardTitle>
                <div className="rounded-full bg-brand/10 p-2">
                  <card.icon className="h-4 w-4 text-brand" />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold tracking-tight">{card.value}</div>
                {card.note && <div className="mt-2 text-xs text-muted-foreground">{card.note}</div>}
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-7">
        {/* Revenue Area Chart */}
        <Card className="lg:col-span-4 border-border/50 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-brand" />
              User Growth
            </CardTitle>
            <CardDescription>New user sign-ups per month, last 6 months</CardDescription>
          </CardHeader>
          <CardContent className="pl-0">
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={signupsByMonth}
                  margin={{ top: 10, right: 30, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--brand))" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="hsl(var(--brand))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="hsl(var(--border))"
                  />
                  <XAxis
                    dataKey="name"
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      borderColor: 'hsl(var(--border))',
                      borderRadius: '8px',
                    }}
                    itemStyle={{ color: 'hsl(var(--foreground))' }}
                  />
                  <Area
                    type="monotone"
                    dataKey="users"
                    stroke="hsl(var(--brand))"
                    strokeWidth={3}
                    fillOpacity={1}
                    fill="url(#colorRevenue)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* User Acquisition Bar Chart */}
        <Card className="lg:col-span-3 border-border/50 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-sky-500" />
              New Signups
            </CardTitle>
            <CardDescription>New user sign-ups, last 4 weeks</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={signupsByWeek}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="hsl(var(--border))"
                  />
                  <XAxis
                    dataKey="name"
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={12}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'hsl(var(--muted))' }}
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      borderColor: 'hsl(var(--border))',
                      borderRadius: '8px',
                    }}
                  />
                  <Bar dataKey="users" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {/* Plan Distribution */}
        <Card className="border-border/50 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-warning" />
              Plan Distribution
            </CardTitle>
            <CardDescription>Active paid subscriptions by plan</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col items-center">
            {!hasPlans && (
              <p className="py-2 text-sm text-muted-foreground">
                No active paid subscriptions yet.
              </p>
            )}
            <div className={hasPlans ? 'h-[200px] w-full' : 'hidden'}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={planDistribution}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={80}
                    paddingAngle={5}
                    dataKey="value"
                  >
                    {planDistribution.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--card))',
                      borderColor: 'hsl(var(--border))',
                      borderRadius: '8px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex w-full justify-between px-4 mt-4">
              {planDistribution.map((plan) => (
                <div key={plan.name} className="flex flex-col items-center text-xs">
                  <div
                    className="h-3 w-3 rounded-full mb-1"
                    style={{ backgroundColor: plan.color }}
                  />
                  <span className="font-medium">{plan.name}</span>
                  <span className="text-muted-foreground">{plan.value}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Live Activity Feed */}
        <Card className="lg:col-span-2 border-border/50 shadow-sm">
          <CardHeader>
            <CardTitle>Recent Sign-ups</CardTitle>
            <CardDescription>Newest organizations and users on the platform</CardDescription>
          </CardHeader>
          <CardContent>
            {activity.length === 0 ? (
              <p className="text-sm text-muted-foreground">No sign-ups yet.</p>
            ) : (
              <div className="space-y-6">
                {activity.map((event) => (
                  <div key={event.key} className="flex items-start gap-4">
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${event.bg}`}
                    >
                      <Activity className={`h-4 w-4 ${event.color}`} />
                    </div>
                    <div className="flex min-w-0 flex-col">
                      <span className="text-sm font-medium">{event.action}</span>
                      <span className="truncate text-sm text-muted-foreground">{event.detail}</span>
                    </div>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                      {timeAgo(event.at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

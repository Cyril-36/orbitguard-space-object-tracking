import type { ReactNode } from 'react'
import { Satellite, Activity, AlertTriangle, Sun } from 'lucide-react'
import { useSatelliteSummary } from '../hooks/useSatellites'

export default function DashboardPage() {
  const { data, isLoading, error } = useSatelliteSummary()

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-zinc-400">Loading orbital telemetry...</div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-red-400">Failed to connect to API</div>
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-bold text-white">OrbitGuard Dashboard</h1>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard
          icon={<Satellite className="w-5 h-5" />}
          label="Tracked Objects"
          value={data?.total_objects ?? 0}
        />
        <StatCard
          icon={<Activity className="w-5 h-5" />}
          label="Active Conjunctions"
          value={0}
        />
        <StatCard
          icon={<AlertTriangle className="w-5 h-5" />}
          label="HIGH/CRITICAL Alerts"
          value={0}
        />
        <StatCard
          icon={<Sun className="w-5 h-5" />}
          label="Space Weather"
          value="--"
        />
      </div>

      <div className="bg-zinc-900 rounded-lg p-6 border border-zinc-800">
        <p className="text-zinc-400">
          Dashboard charts and alerts will be added after the design prototype is provided.
        </p>
      </div>
    </div>
  )
}

interface StatCardProps {
  icon: ReactNode
  label: string
  value: number | string
}

function StatCard({ icon, label, value }: StatCardProps) {
  return (
    <div className="bg-zinc-900 rounded-lg p-4 border border-zinc-800">
      <div className="flex items-center gap-2 text-zinc-400 mb-1">
        {icon}
        <span className="text-sm">{label}</span>
      </div>
      <div className="text-2xl font-bold text-white">{value}</div>
    </div>
  )
}

import { RefreshCw } from 'lucide-react'

export function MailTotal({ total, isLoading }: { total: number; isLoading: boolean }) {
  if (!isLoading) return `${total} total emails`
  return (
    <span className="flex items-center gap-1">
      <RefreshCw className="w-3 h-3 animate-spin" />
      Loading...
    </span>
  )
}

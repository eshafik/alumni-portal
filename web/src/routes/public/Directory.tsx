import { useEffect, useState } from 'react'
import { Search, Loader2 } from 'lucide-react'
import { alumniApi, configApi } from '../../api/directory'
import type { Department, Batch, BloodGroup } from '../../types/api'
import { Card, Input, Select, Avatar, EmptyState, CardGridSkeleton, LIFE_MEMBER_RING, LifeMemberBadge } from '../../components/shared/ui'
import { cn } from '../../lib/utils'
import { FlipModal } from '../../components/shared/FlipModal'
import { AlumniDetailCard } from '../../components/shared/AlumniDetailCard'
import { useDebounce } from '../../hooks/useDebounce'
import { useInfiniteList } from '../../hooks/useInfiniteList'
import { useFieldSettings } from '../../hooks/useInstitution'

export default function Directory() {
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const { showDepartment } = useFieldSettings()
  const [q, setQ] = useState('')
  const debouncedQ = useDebounce(q, 300)
  const [departmentId, setDepartmentId] = useState('')
  const [batchId, setBatchId] = useState('')
  const [bloodGroupId, setBloodGroupId] = useState('')
  const [departments, setDepartments] = useState<Department[]>([])
  const [batches, setBatches] = useState<Batch[]>([])
  const [bloodGroups, setBloodGroups] = useState<BloodGroup[]>([])

  useEffect(() => {
    configApi.departments().then((d) => setDepartments(d ?? []))
    configApi.batches().then((b) => setBatches(b ?? []))
    configApi.bloodGroups().then((bg) => setBloodGroups(bg ?? []))
  }, [])

  const { items: rows, total, loading, loadingMore, hasMore, sentinelRef } = useInfiniteList(
    (page) => alumniApi.list({ q: debouncedQ, departmentId, batchId, bloodGroupId, page }),
    [debouncedQ, departmentId, batchId, bloodGroupId],
  )

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-slate-900">Alumni Directory</h1>
        <p className="text-sm text-slate-500 mt-1">
          {loading ? 'Searching...' : `${total.toLocaleString()} alumni`}
        </p>
      </div>

      <div className="flex flex-wrap gap-3 mb-6">
        <div className="relative flex-1 min-w-[220px] max-w-xs">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input placeholder="Search by name, company, skill..." className="pl-9 pr-9" value={q} onChange={(e) => setQ(e.target.value)} />
          {loading && <Loader2 size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 animate-spin" />}
        </div>
        {showDepartment && (
          <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className="w-auto min-w-[160px]">
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        )}
        <Select value={batchId} onChange={(e) => setBatchId(e.target.value)} className="w-auto min-w-[160px]">
          <option value="">All batches</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label || `${b.startYear}-${b.endYear}`}
            </option>
          ))}
        </Select>
        <Select value={bloodGroupId} onChange={(e) => setBloodGroupId(e.target.value)} className="w-auto min-w-[140px]">
          <option value="">All blood groups</option>
          {bloodGroups.map((bg) => (
            <option key={bg.id} value={bg.id}>
              {bg.name}
            </option>
          ))}
        </Select>
      </div>

      {loading && rows.length === 0 ? (
        <CardGridSkeleton />
      ) : rows.length === 0 ? (
        <EmptyState title="No alumni found" description="Try adjusting your search or filters." />
      ) : (
        <>
          <div className={`grid sm:grid-cols-2 lg:grid-cols-3 gap-4 transition-opacity ${loading ? 'opacity-50 pointer-events-none' : ''}`}>
            {rows.map((r) => (
              <button key={r.userId} onClick={() => setSelectedId(r.userId)} className="text-left h-full">
                <Card
                  className={cn(
                    'h-full hover:shadow-md hover:border-slate-300 transition-all',
                    r.lifeMemberNo &&
                      'relative overflow-hidden border-amber-300 bg-gradient-to-br from-amber-50/80 via-white to-white hover:border-amber-400 hover:shadow-amber-100',
                  )}
                >
                  {r.lifeMemberNo && (
                    <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400" />
                  )}
                  <div className="flex items-center gap-3">
                    <Avatar name={r.fullName} url={r.avatarUrl} className={r.lifeMemberNo ? LIFE_MEMBER_RING : undefined} />
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 truncate">{r.fullName}</p>
                      {r.lifeMemberNo && (
                        <div className="my-0.5">
                          <LifeMemberBadge no={r.lifeMemberNo} />
                        </div>
                      )}
                      <p className="text-xs text-slate-500 truncate">
                        {r.currentDesignation}
                        {r.companyName ? ` at ${r.companyName}` : ''}
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        {showDepartment && `${r.departmentName} · `}
                        {r.batchLabel}
                        {r.bloodGroupName && ` · ${r.bloodGroupName}`}
                      </p>
                    </div>
                  </div>
                </Card>
              </button>
            ))}
          </div>

          {/* Infinite scroll sentinel — fetches the next page ~400px before it reaches the viewport */}
          {hasMore && (
            <div ref={sentinelRef} className="flex items-center justify-center py-8">
              {loadingMore && (
                <span className="flex items-center gap-2 text-sm text-slate-400">
                  <Loader2 size={16} className="animate-spin" /> Loading more...
                </span>
              )}
            </div>
          )}
          {!hasMore && rows.length > 0 && (
            <p className="text-center text-xs text-slate-400 py-8">You've reached the end — {total} alumni total.</p>
          )}
        </>
      )}

      <FlipModal open={selectedId !== null} onClose={() => setSelectedId(null)}>
        {selectedId !== null && <AlumniDetailCard userId={selectedId} />}
      </FlipModal>
    </div>
  )
}

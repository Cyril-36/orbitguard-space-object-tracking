import { describe, expect, it, vi } from 'vitest'
import { useBatchPositions } from './useBatchPositions'

const mockUseQuery = vi.fn()
vi.mock('@tanstack/react-query', () => ({
  useQuery: (args: unknown) => mockUseQuery(args),
}))

vi.mock('react', () => ({
  useMemo: (fn: () => unknown) => fn(),
}))

describe('useBatchPositions cache key stability', () => {
  it('should sort IDs to generate a stable query key', () => {
    useBatchPositions([3, 1, 3])
    
    expect(mockUseQuery).toHaveBeenCalled()
    const lastCall = mockUseQuery.mock.lastCall?.[0]
    expect(lastCall.queryKey).toContain('1,3')
  })
})

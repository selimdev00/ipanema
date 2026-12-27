import http from 'k6/http'
import { check } from 'k6'
import exec from 'k6/execution'

export const options = {
  vus: 20,
  iterations: 400,
  thresholds: {
    checks: ['rate==1'],
    http_req_failed: ['rate==0'],
    dropped_iterations: ['count==0'],
  },
}

export default function () {
  const i = exec.scenario.iterationInTest
  const biz = 'ba000000-0000-4000-8000-' + String(1 + (i % 10)).padStart(12, '0')
  const date = new Date(Date.UTC(2024, 0, 1 + (Math.floor(i / 10) % 100)))
    .toISOString()
    .slice(0, 10)
  const response = http.post('http://proxy/api/v1/calendar', JSON.stringify({ biz, date }), {
    headers: { 'Content-Type': 'application/json' },
  })
  check(response, {
    'calendar returns seeded day': (r) => {
      if (r.status !== 200) return false
      const { business, halls, bookings } = r.json()
      return business?.id === biz && halls?.length === 30 && bookings?.length === 100
    },
  })
}

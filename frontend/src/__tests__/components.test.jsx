import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import StopsList from '../components/StopsList.jsx'
import AgentTrace from '../components/AgentTrace.jsx'
import DataBadge from '../components/DataBadge.jsx'

const meta = (mode) => ({ source: 'FogLine demo simulator', mode, fetched_at: '2026-12-19T10:00:00Z', limitations: ['Demo only'], confidence: 'low' })
const stop = (o) => ({ stop_id: 's1', name: 'Pump', category: 'petrol_pump', latitude: 16.3, longitude: 80.4, distance_m: 2500,
  verification: 'stale', verification_reasons: ['Only stale reports'], accepted_reports: [], rejected_reports: [
    { report_id: 'r1', rejection_reason: 'stale_report_age_95min_exceeds_60min', reported_at: '2026-12-19T08:25:00Z' }], meta: meta('simulated'), ...o })

describe('components', () => {
  it('labels data mode', () => {
    render(<DataBadge meta={meta('simulated')} />)
    expect(screen.getByTestId('data-badge')).toHaveTextContent('SIMULATED')
  })
  it('shows an explicit error (not fake stops) when the provider is unavailable', () => {
    render(<StopsList stops={{ data: { available: false, stops: [], meta: { ...meta('unavailable'), error: 'GOOGLE_PLACES_API_KEY is not configured on the server.' } }, error: null }} position={{ latitude: 1, longitude: 1 }} onReport={() => {}} />)
    expect(screen.getByRole('alert')).toHaveTextContent('GOOGLE_PLACES_API_KEY')
    expect(screen.getByRole('alert')).toHaveTextContent('does not substitute simulated stops')
  })
  it('shows stale rejection details when a stop is expanded', () => {
    render(<StopsList stops={{ data: { available: true, stops: [stop()], recommendations: [], meta: meta('simulated'), freshness_threshold_minutes: 60 } }} position={{ latitude: 16.3, longitude: 80.4 }} visibility={null} onReport={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Pump/ }))
    expect(screen.getByText(/Rejected: stale report age 95min exceeds 60min/)).toBeInTheDocument()
    expect(screen.getAllByText('Stale').length).toBeGreaterThan(0)
  })
  it('renders only recorded trace events with decisions and errors', () => {
    const result = { orchestrator: 'deterministic_pipeline', started_at: '2026-12-19T10:00:00Z', finished_at: '2026-12-19T10:00:01Z', trace: [
      { step: 1, tool: 'get_nearby_stops', input: { latitude: 1, longitude: 2 }, status: 'ok', started_at: '2026-12-19T10:00:00Z', duration_ms: 12, output_summary: '5 stops', decisions: ['REJECTED report abc: stale'], error: null },
      { step: 2, tool: 'send_debounced_family_alert', input: {}, status: 'rejected', started_at: '2026-12-19T10:00:01Z', duration_ms: 3, output_summary: 'not authorized', decisions: ['blocked: no trip'], error: 'x' }] }
    render(<AgentTrace result={result} />)
    expect(screen.getByText('get_nearby_stops')).toBeInTheDocument()
    expect(screen.getByText(/REJECTED report abc/)).toBeInTheDocument()
    expect(screen.getByText('rejected')).toBeInTheDocument()
  })
  it('explains the empty trace state', () => {
    render(<AgentTrace result={null} />)
    expect(screen.getByText(/as recorded by the backend/)).toBeInTheDocument()
  })
})

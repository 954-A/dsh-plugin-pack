import { describe, expect, it, vi } from 'vitest'
vi.mock('@deepseek-ai/dsh-tools', () => ({ defineTool: (opts: unknown) => opts }))
import { name, inject, apply } from '../src/index.ts'

describe('pcb-parts-search: plugin registration contract (AUDIT-CROSS-02)', () => {
  it('exports the cordis plugin contract', () => {
    expect(typeof name).toBe('string')
    expect(name).toBe('@deepseek-ai/dsh-tool-pcb-parts-search')
    expect(inject).toContain('tools')
    expect(typeof apply).toBe('function')
  })

  it('registers the pcb_parts_search tool with schema + render + timeout', () => {
    let captured: unknown
    const ctx: any = { tools: { register: (def: unknown) => { captured = def; return () => {} } } }
    apply(ctx)
    const def = captured as any
    expect(def.name).toBe('pcb_parts_search')
    expect(def.parameters.keyword.required).toBe(true)
    expect(typeof def.output.render).toBe('function')
    expect(def.timeoutMs).toBeGreaterThanOrEqual(15000)
  })

  it('declares integer page_size and boolean require_eda_model optionals without required flag', () => {
    let captured: unknown
    const ctx: any = { tools: { register: (def: unknown) => { captured = def; return () => {} } } }
    apply(ctx)
    const def = captured as any
    expect(def.parameters.page_size.type).toBe('integer')
    expect(def.parameters.page_size.required).not.toBe(true)
    expect(def.parameters.require_eda_model.type).toBe('boolean')
    expect(def.parameters.require_eda_model.required).not.toBe(true)
  })
})

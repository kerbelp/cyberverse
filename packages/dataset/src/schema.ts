import { z } from 'zod'

export const id = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
const label = z.string().trim().min(1)
const date = z.iso.date()
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/)
const metric = z.strictObject({
  value: z.number().nonnegative().nullable(),
  unit: label,
  asOf: date.optional(),
  source: id.optional(),
})
const temporal = z.strictObject({ from: date.optional(), until: date.optional() })
  .refine(({ from, until }) => !from || !until || from <= until, 'Invalid time range')

export const sourceSchema = z.strictObject({
  id, title: label, url: z.url({ protocol: /^https?$/ }), checked: date.optional(),
})
export const nodeSchema = z.strictObject({
  id, type: id, name: label,
  shortName: label.optional(),
  summary: label.optional(),
  aliases: z.array(label).default([]),
  sources: z.array(id).default([]),
  attributes: z.record(id, z.union([z.string(), z.number(), z.boolean(), z.null()])).default({}),
  metrics: z.record(id, metric).default({}),
  active: temporal.optional(),
  color: color.optional(),
  position: z.tuple([z.number(), z.number(), z.number()]).optional(),
})
export const edgeSchema = z.strictObject({
  from: id, to: id, type: id,
  reason: label,
  status: z.enum(['documented', 'inferred', 'illustrative']),
  sources: z.array(id).default([]),
  active: temporal.optional(),
  confidence: z.number().min(0).max(1).optional(),
})
const visual = z.strictObject({
  label, plural: label,
  glyph: z.enum(['galaxy', 'star', 'planet', 'moon']),
  color,
})
const placement = z.strictObject({
  parent: id, child: id, edge: id,
  direction: z.enum(['outgoing', 'incoming']),
  via: z.strictObject({ edge: id, direction: z.enum(['outgoing', 'incoming']) }).optional(),
})
export const manifestSchema = z.strictObject({
  version: z.literal(1),
  id,
  name: label,
  overviewTitle: label,
  overview: label,
  example: z.boolean().default(false),
  roots: z.array(id).min(1),
  display: z.record(id, visual),
  edgeTypes: z.record(id, label),
  placements: z.array(placement),
  overlap: z.strictObject({ entity: id, capability: id, edge: id }).optional(),
  sizing: z.strictObject({ type: id, label, edge: id, via: id.optional() }).optional(),
})
export const datasetSchema = manifestSchema.extend({
  nodes: z.array(nodeSchema), edges: z.array(edgeSchema), sources: z.array(sourceSchema),
})

export type Dataset = z.output<typeof datasetSchema>
export type GraphNode = Dataset['nodes'][number]
export type Edge = Dataset['edges'][number]
export type Source = Dataset['sources'][number]
export type Visual = Dataset['display'][string]

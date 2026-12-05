import { z } from 'zod'
export const researchItemSchema = z.object({
  kind: z.enum(['skill','repo','mcp','website','image','reel','post','video']), title: z.string().min(1), tagline: z.string(), description: z.string(), body_md: z.string(),
  source_url: z.string().nullable(), install_prompt: z.string(), tags: z.array(z.string()),
  labels: z.array(z.string()).default([]),
  skill_name: z.string(), mcp_name: z.string(), npm_package: z.string(),
  palette: z.array(z.string()), fonts: z.array(z.string()), layout_notes: z.string(), transcript_summary: z.string(),
  creator: z.string().optional(),
})
export const researchSchema = z.object({ items: z.array(researchItemSchema).min(1).max(20) })
export const researchJsonSchema = z.toJSONSchema(researchSchema)

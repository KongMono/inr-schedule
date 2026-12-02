import { supabaseAdmin } from '@/lib/supabaseAdmin'

interface SubBody {
  subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  name?: unknown
}

const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max

export async function POST(req: Request) {
  if (!supabaseAdmin) return Response.json({ error: 'push not configured' }, { status: 503 })
  const body = (await req.json().catch(() => null)) as SubBody | null
  const sub = body?.subscription
  const endpoint = sub?.endpoint
  const p256dh = sub?.keys?.p256dh
  const auth = sub?.keys?.auth
  if (!isStr(endpoint, 1000) || !endpoint.startsWith('https://') || !isStr(p256dh, 200) || !isStr(auth, 100) || !isStr(body?.name, 120)) {
    return Response.json({ error: 'invalid body' }, { status: 400 })
  }
  const { error } = await supabaseAdmin
    .from('push_subscriptions')
    .upsert({ endpoint, p256dh, auth, name: body.name }, { onConflict: 'endpoint' })
  if (error) {
    console.error('[push] subscribe error:', error.message)
    return Response.json({ error: 'save failed' }, { status: 500 })
  }
  return Response.json({ ok: true })
}

export async function DELETE(req: Request) {
  if (!supabaseAdmin) return Response.json({ error: 'push not configured' }, { status: 503 })
  const body = (await req.json().catch(() => null)) as { endpoint?: unknown } | null
  if (!isStr(body?.endpoint, 1000)) return Response.json({ error: 'invalid body' }, { status: 400 })
  const { error } = await supabaseAdmin.from('push_subscriptions').delete().eq('endpoint', body.endpoint)
  if (error) {
    console.error('[push] unsubscribe error:', error.message)
    return Response.json({ error: 'delete failed' }, { status: 500 })
  }
  return Response.json({ ok: true })
}

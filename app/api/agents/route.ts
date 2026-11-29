import { NextRequest, NextResponse } from 'next/server';
import { runAgentLive, AGENTS_REGISTRY } from '@/lib/services/agents-service';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const agentId = searchParams.get('agentId');
    const symbol = searchParams.get('symbol') || 'NVDAx';

    if (!agentId) {
      return NextResponse.json({ agents: AGENTS_REGISTRY });
    }

    const result = await runAgentLive(agentId, symbol);
    return NextResponse.json({
      success: true,
      result,
    });
  } catch (error) {
    console.error('[API Agents GET Error]:', error);
    return NextResponse.json({ error: 'Failed to execute agent query' }, { status: 500 });
  }
}

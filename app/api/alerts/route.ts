import { NextRequest, NextResponse } from 'next/server';
import {
  getUserAlerts,
  createUserAlert,
  deleteUserAlert,
  toggleUserAlert,
  evaluateLiveAlerts,
} from '@/lib/services/alerts-service';
import { getLivePythPrice, PYTH_FEED_IDS } from '@/lib/services/pyth-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userAddress = searchParams.get('address') || 'guest';

    // Fetch live prices for quick evaluation (omit any unavailable symbol rather than fabricating)
    const multi = await import('@/lib/services/pyth-service').then((m) =>
      m.getMultiLivePythPrices(['NVDAx', 'TSLAx', 'AAPLx', 'MSFTx', 'AMZNx', 'GOOGLx', 'METAx', 'COINx'])
    );

    const livePrices: Record<string, number> = {};
    for (const [k, v] of Object.entries(multi)) {
      if (v?.price > 0) {
        livePrices[k] = v.price;
        livePrices[k.replace(/x$/, '')] = v.price;
      }
    }

    const { alerts, newlyTriggeredCount } = await evaluateLiveAlerts(userAddress, livePrices);

    return NextResponse.json({
      alerts,
      newlyTriggeredCount,
      livePrices,
    });
  } catch (error: any) {
    console.error('[API Alerts GET Error]:', error);
    return NextResponse.json({ error: 'Failed to fetch alerts' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action = 'create', userAddress = 'guest', alertId, alert } = body;

    if (action === 'delete') {
      if (!alertId) {
        return NextResponse.json({ error: 'Missing alertId' }, { status: 400 });
      }
      await deleteUserAlert(userAddress, alertId);
      return NextResponse.json({ success: true, deletedId: alertId });
    }

    if (action === 'toggle') {
      if (!alertId) {
        return NextResponse.json({ error: 'Missing alertId' }, { status: 400 });
      }
      const updated = await toggleUserAlert(userAddress, alertId);
      return NextResponse.json({ success: true, alert: updated });
    }

    if (action === 'create') {
      if (!alert || !alert.symbol || alert.threshold === undefined) {
        return NextResponse.json({ error: 'Invalid alert payload' }, { status: 400 });
      }

      const created = await createUserAlert({
        userAddress,
        type: alert.type || 'price',
        symbol: alert.symbol,
        condition: alert.condition || 'above',
        threshold: parseFloat(alert.threshold),
        currentValue: alert.currentValue || 0,
        active: true,
        notes: alert.notes || '',
      });

      return NextResponse.json({ success: true, alert: created });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('[API Alerts POST Error]:', error);
    return NextResponse.json({ error: 'Failed to process alert action' }, { status: 500 });
  }
}

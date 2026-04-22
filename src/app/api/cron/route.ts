import { NextResponse } from 'next/server';
import { fetchAllQuotes } from '@/lib/fetcher';

// This endpoint can be triggered by external cron services (e.g. Vercel Cron)
export async function GET() {
  try {
    const result = await fetchAllQuotes();
    return NextResponse.json({
      message: 'Cron executed',
      ...result,
    });
  } catch (error) {
    console.error('Cron error:', error);
    return NextResponse.json(
      { error: 'Cron failed' },
      { status: 500 }
    );
  }
}

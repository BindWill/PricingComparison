import { NextResponse } from 'next/server';
import { fetchAllQuotes } from '@/lib/fetcher';

export async function POST() {
  try {
    const result = await fetchAllQuotes();
    return NextResponse.json(result);
  } catch (error) {
    console.error('Manual fetch error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch quotes' },
      { status: 500 }
    );
  }
}

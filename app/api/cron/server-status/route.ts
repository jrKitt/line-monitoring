import { NextResponse } from 'next/server';

const SERVERS = [
  {
    name: 'SMOCP',
    ip: '45.144.164.25',
    expiry: new Date('2026-06-24'),
  },
  {
    name: 'DLT-KKC',
    ip: '45.154.25.242',
    expiry: new Date('2027-03-30'),
  },
];

async function pingServer(ip: string): Promise<{ online: boolean; ms: number }> {
  const start = Date.now();
  try {
    const res = await fetch(`http://${ip}`, {
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    });
    return { online: res.ok || res.status < 500, ms: Date.now() - start };
  } catch {
    return { online: false, ms: Date.now() - start };
  }
}

function formatExpiryLine(name: string, expiry: Date): string {
  const now = new Date();
  const daysLeft = Math.ceil((expiry.getTime() - now.getTime()) / 86400000);
  const dateStr = expiry.toLocaleDateString('th-TH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  if (daysLeft <= 0) return `⛔ ${name}: หมดอายุแล้ว! (${dateStr})`;
  if (daysLeft <= 7) return `🔴 ${name}: หมดอายุใน ${daysLeft} วัน!! (${dateStr})`;
  if (daysLeft <= 30) return `🟡 ${name}: หมดอายุใน ${daysLeft} วัน (${dateStr})`;
  return `🟢 ${name}: หมดอายุ ${dateStr} (อีก ${daysLeft} วัน)`;
}

async function sendLineMessage(message: string) {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  const userId = process.env.LINE_USER_ID ?? 'U5f7e3a012a6f5242d689da67097f7cee';

  if (!token) throw new Error('LINE_CHANNEL_ACCESS_TOKEN not set');

  const res = await fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      to: userId,
      messages: [{ type: 'text', text: message }],
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`LINE API error: ${err}`);
  }
}

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const results = await Promise.all(
    SERVERS.map(async (s) => ({ ...s, ping: await pingServer(s.ip) }))
  );

  const now = new Date().toLocaleString('th-TH', {
    timeZone: 'Asia/Bangkok',
    dateStyle: 'short',
    timeStyle: 'short',
  });

  const statusLines = results
    .map((s) => `${s.ping.online ? '✅' : '❌'} ${s.name} (${s.ip}) — ${s.ping.online ? `${s.ping.ms}ms` : 'ไม่ตอบสนอง'}`)
    .join('\n');

  const expiryLines = results.map((s) => formatExpiryLine(s.name, s.expiry)).join('\n');

  const message = `🖥️ Server Status Report\n📅 ${now}\n\n${statusLines}\n\n📆 วันหมดอายุ\n${expiryLines}`;

  await sendLineMessage(message);

  return NextResponse.json({ ok: true, message });
}

import { NextResponse } from 'next/server';
import crypto from 'crypto';

const SERVERS = [
  {
    name: 'SMOCP',
    location: 'Thailand',
    ip: '45.144.164.25',
    expiry: new Date('2026-06-24'),
    os: 'Ubuntu 24.04.4 LTS x86_64',
    kernel: 'Linux 6.8.0-31-generic',
    cpu: 'QEMU Virtual (2) @ 2.89 GHz',
    ram: '3.82 GiB',
    disk: '95.82 GiB (ext4)',
    packages: '687 (dpkg)',
  },
  {
    name: 'DLT-KKC',
    location: 'Khon Kaen',
    ip: '45.154.25.242',
    expiry: new Date('2027-03-30'),
    os: 'Debian GNU/Linux 13 x86_64',
    kernel: 'Linux 6.12.74+deb13+1-amd64',
    cpu: 'QEMU Virtual (2) @ 2.89 GHz',
    ram: '3.83 GiB',
    disk: '98.22 GiB (ext4)',
    packages: '428 (dpkg)',
  },
];

async function pingServer(ip: string): Promise<{ online: boolean; ms: number }> {
  const start = Date.now();
  try {
    const res = await fetch(`http://${ip}`, { signal: AbortSignal.timeout(5000), cache: 'no-store' });
    return { online: res.ok || res.status < 500, ms: Date.now() - start };
  } catch {
    return { online: false, ms: Date.now() - start };
  }
}

function daysLeft(expiry: Date) {
  return Math.ceil((expiry.getTime() - Date.now()) / 86400000);
}

async function replyLine(replyToken: string, text: string) {
  await fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.LINE_CHANNEL_ACCESS_TOKEN}`,
    },
    body: JSON.stringify({ replyToken, messages: [{ type: 'text', text }] }),
  });
}

function verifySignature(body: string, signature: string): boolean {
  const secret = process.env.LINE_CHANNEL_SECRET;
  if (!secret) return false;
  const hash = crypto.createHmac('sha256', secret).update(body).digest('base64');
  return hash === signature;
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const sig = request.headers.get('x-line-signature') ?? '';
  if (!verifySignature(rawBody, sig)) {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  const body = JSON.parse(rawBody);
  const events = body.events ?? [];

  for (const event of events) {
    if (event.type !== 'message' || event.message?.type !== 'text') continue;
    const text: string = event.message.text.trim().toLowerCase();
    const replyToken: string = event.replyToken;

    if (text === '.status') {
      const results = await Promise.all(
        SERVERS.map(async (s) => ({ ...s, ping: await pingServer(s.ip) }))
      );
      const now = new Date().toLocaleString('th-TH', {
        timeZone: 'Asia/Bangkok',
        dateStyle: 'short',
        timeStyle: 'short',
      });
      const lines = results.map((s) => {
        const days = daysLeft(s.expiry);
        const expiryIcon = days <= 0 ? '⛔' : days <= 7 ? '🔴' : days <= 30 ? '🟡' : '🟢';
        return [
          `${s.ping.online ? '✅' : '❌'} ${s.name} (${s.location})`,
          `OS: ${s.os}`,
          `CPU: ${s.cpu}`,
          `RAM: ${s.ram}`,
          `Disk: ${s.disk}`,
          `Packages: ${s.packages}`,
          `Ping: ${s.ping.online ? `${s.ping.ms}ms` : 'ไม่ตอบสนอง'}`,
          `${expiryIcon} หมดอายุใน ${days} วัน`,
        ].join('\n');
      });
      await replyLine(replyToken, `🖥️ Server Status\n📅 ${now}\n\n${lines.join('\n\n')}`);
    }
  }

  return NextResponse.json({ ok: true });
}

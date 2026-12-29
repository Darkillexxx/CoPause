// Connection between members: MQTT over WebSocket through public servers.
// Messages are encrypted with a key made from the room code, servers only see ciphertext.
// We use several servers at once and drop duplicates, so one of them can be down.

const DEFAULT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt'
];

const enc = new TextEncoder();
const dec = new TextDecoder();

function mqttString(s) {
  const b = enc.encode(s);
  return [b.length >> 8, b.length & 255, ...b];
}

function packet(type, body) {
  const head = [type];
  let n = body.length;
  do {
    let d = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) d |= 128;
    head.push(d);
  } while (n > 0);
  const out = new Uint8Array(head.length + body.length);
  out.set(head);
  out.set(body, head.length);
  return out;
}

class Broker {
  constructor(url, topic, onPayload, onStatus) {
    Object.assign(this, { url, topic, onPayload, onStatus });
    this.ready = false;
    this.closed = false;
    this.delay = 1000;
    this.open();
  }

  open() {
    if (this.closed) return;
    this.buf = new Uint8Array(0);
    this.lastSeen = Date.now();
    const ws = new WebSocket(this.url, 'mqtt');
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => {
      const id = 'v' + Math.random().toString(36).slice(2, 14);
      ws.send(packet(0x10, [...mqttString('MQTT'), 4, 2, 0, 60, ...mqttString(id)]));
    };
    ws.onmessage = (e) => {
      if (ws === this.ws) this.feed(new Uint8Array(e.data));
    };
    ws.onclose = () => {
      if (ws === this.ws) this.lost();
    };
  }

  lost() {
    this.ws = null;
    this.ready = false;
    this.onStatus();
    if (this.closed) return;
    setTimeout(() => this.open(), this.delay);
    this.delay = Math.min(this.delay * 2, 20000);
  }

  feed(chunk) {
    this.lastSeen = Date.now();
    const b = new Uint8Array(this.buf.length + chunk.length);
    b.set(this.buf);
    b.set(chunk, this.buf.length);
    let pos = 0;
    while (pos + 2 <= b.length) {
      let len = 0, mul = 1, i = pos + 1, done = false;
      while (i < b.length && i < pos + 5) {
        len += (b[i] & 127) * mul;
        mul *= 128;
        if (!(b[i++] & 128)) { done = true; break; }
      }
      if (!done || i + len > b.length) break;
      this.handle(b[pos], b.subarray(i, i + len));
      pos = i + len;
    }
    this.buf = b.slice(pos);
  }

  handle(head, body) {
    const type = head >> 4;
    if (type === 2) {
      if (body[1] !== 0) return this.ws?.close();
      this.ws.send(packet(0x82, [0, 1, ...mqttString(this.topic), 0]));
    } else if (type === 9) {
      this.ready = true;
      this.delay = 1000;
      this.onStatus();
    } else if (type === 3) {
      const tl = (body[0] << 8) | body[1];
      const skip = 2 + tl + ((head & 6) ? 2 : 0);
      this.onPayload(body.slice(skip));
    }
  }

  send(data) {
    if (!this.ready) return;
    const t = mqttString(this.topic);
    const body = new Uint8Array(t.length + data.length);
    body.set(t);
    body.set(data, t.length);
    this.ws.send(packet(0x30, body));
  }

  ping() {
    if (!this.ws) return;
    if (Date.now() - this.lastSeen > 50000) {
      const ws = this.ws;
      this.ws = null;
      ws.close();
      this.lost();
    } else if (this.ready) {
      this.ws.send(packet(0xc0, []));
    }
  }

  close() {
    this.closed = true;
    this.ws?.close();
  }
}

export class Room {
  constructor(onMessage, onStatus) {
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this.brokers = [];
    this.seen = new Set();
  }

  async join(code) {
    const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('vmeste-v1'), iterations: 150000 }, base, 384));
    this.key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
    const topic = 'vmeste1/' + [...bits.slice(32)].map((x) => x.toString(16).padStart(2, '0')).join('');
    const { brokers } = await chrome.storage.local.get('brokers');
    this.brokers = (brokers || DEFAULT_BROKERS).map((url) =>
      new Broker(url, topic, (p) => this.receive(p), () => this.onStatus()));
  }

  get online() {
    return this.brokers.some((b) => b.ready);
  }

  async receive(payload) {
    try {
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: payload.slice(0, 12) }, this.key, payload.slice(12));
      const msg = JSON.parse(dec.decode(plain));
      if (this.seen.has(msg.mid)) return;
      this.seen.add(msg.mid);
      if (this.seen.size > 500) this.seen.delete(this.seen.values().next().value);
      this.onMessage(msg);
    } catch {
      // someone else's or damaged message
    }
  }

  async send(msg) {
    if (!this.key) return;
    msg.mid = crypto.randomUUID();
    this.seen.add(msg.mid);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv }, this.key, enc.encode(JSON.stringify(msg))));
    const data = new Uint8Array(12 + ct.length);
    data.set(iv);
    data.set(ct, 12);
    for (const b of this.brokers) b.send(data);
  }

  ping() {
    for (const b of this.brokers) b.ping();
  }

  close() {
    for (const b of this.brokers) b.close();
    this.brokers = [];
  }
}

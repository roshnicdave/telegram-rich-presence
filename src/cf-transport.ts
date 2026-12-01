import { connect } from 'cloudflare:sockets';
import { IntermediatePacketCodec } from '@mtcute/core';
import type { ITelegramConnection, TelegramTransport, ICorePlatform } from '@mtcute/core';

class CfConnection {
  localAddress = null;
  remoteAddress = null;
  private socket: any;
  private reader: ReadableStreamDefaultReader<Uint8Array>;
  private writer: WritableStreamDefaultWriter<Uint8Array>;
  private buf = new Uint8Array(0);

  constructor(socket: any) {
    this.socket = socket;
    this.reader = socket.readable.getReader();
    this.writer = socket.writable.getWriter();
  }

  async read(into: Uint8Array): Promise<number> {
    while (this.buf.length === 0) {
      const { value, done } = await this.reader.read();
      if (done) return 0;
      const nb = new Uint8Array(this.buf.length + value.length);
      nb.set(this.buf);
      nb.set(value, this.buf.length);
      this.buf = nb;
    }
    const n = Math.min(into.length, this.buf.length);
    into.set(this.buf.subarray(0, n));
    this.buf = this.buf.subarray(n);
    return n;
  }

  async write(bytes: Uint8Array): Promise<void> {
    await this.writer.write(bytes);
  }

  close(): void {
    try { this.writer.close(); } catch {}
    try { this.socket.close(); } catch {}
  }
}

export class CfTcpTransport implements TelegramTransport {
  async connect(dc: any, _abortSignal: AbortSignal): Promise<ITelegramConnection> {
    const socket = connect({ hostname: dc.ipAddress, port: dc.port });
    await socket.opened;
    return new CfConnection(socket) as unknown as ITelegramConnection;
  }
  packetCodec() {
    return new IntermediatePacketCodec();
  }
}

export class CfPlatform implements ICorePlatform {
  beforeExit = (fn: () => void) => () => { fn(); };
  log = (_color: number, level: number, tag: string, fmt: string, args: unknown[]) => {
    if (level <= 2) console.log(tag, fmt, ...args);
  };
  getDefaultLogLevel = () => null;
  getDeviceModel = () => 'Cloudflare Worker';
  isOnline = () => true;
}

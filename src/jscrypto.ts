import { sha1 } from '@noble/hashes/legacy.js';
import { sha256, sha512 } from '@noble/hashes/sha2.js';
import { hmac } from '@noble/hashes/hmac.js';
import { pbkdf2 } from '@noble/hashes/pbkdf2.js';
import { unsafe } from '@noble/ciphers/aes.js';
import { zlibSync, gunzipSync, unzlibSync } from 'fflate';
import { BaseCryptoProvider } from '@mtcute/core/utils.js';

function xor(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i] ^ b[i];
  return out;
}

function makeAes(key: Uint8Array) {
  const ek = unsafe.expandKeyLE(key);
  const dk = unsafe.expandKeyDecLE(key);
  return { enc: (b: Uint8Array) => unsafe.encryptBlock(ek, b), dec: (b: Uint8Array) => unsafe.decryptBlock(dk, b) };
}

export class JsCryptoProvider extends BaseCryptoProvider {
  sha1(data: Uint8Array): Uint8Array { return sha1(data); }
  sha256(data: Uint8Array): Uint8Array { return sha256(data); }
  pbkdf2(password: Uint8Array, salt: Uint8Array, iterations: number, keylen = 64, algo?: string): Uint8Array {
    return pbkdf2(algo === 'sha256' ? sha256 : sha512, password, salt, { c: iterations, dkLen: keylen });
  }
  hmacSha256(data: Uint8Array, key: Uint8Array): Uint8Array { return hmac(sha256, key, data); }
  createAesCtr(key: Uint8Array, iv: Uint8Array) {
    const aes = makeAes(key);
    const counter = iv.slice();
    return {
      process(data: Uint8Array): Uint8Array {
        const out = new Uint8Array(data.length);
        for (let i = 0; i < data.length; i += 16) {
          const ks = aes.enc(counter);
          const n = Math.min(16, data.length - i);
          for (let j = 0; j < n; j++) out[i + j] = data[i + j] ^ ks[j];
          for (let k = 15; k >= 0; k--) { counter[k] = (counter[k] + 1) & 0xff; if (counter[k] !== 0) break; }
        }
        return out;
      },
    };
  }
  createAesIge(key: Uint8Array, iv: Uint8Array) {
    const aes = makeAes(key);
    return {
      encrypt(data: Uint8Array): Uint8Array {
        let c = iv.subarray(0, 16);
        let m = iv.subarray(16, 32);
        const out = new Uint8Array(data.length);
        for (let i = 0; i < data.length; i += 16) {
          const p = data.subarray(i, i + 16);
          const ci = xor(aes.enc(xor(p, c)), m);
          out.set(ci, i);
          c = ci;
          m = p;
        }
        return out;
      },
      decrypt(data: Uint8Array): Uint8Array {
        let c = iv.subarray(0, 16);
        let m = iv.subarray(16, 32);
        const out = new Uint8Array(data.length);
        for (let i = 0; i < data.length; i += 16) {
          const ci = data.subarray(i, i + 16);
          const p = xor(aes.dec(xor(ci, m)), c);
          out.set(p, i);
          c = ci;
          m = p;
        }
        return out;
      },
    };
  }
  gzip(data: Uint8Array, maxSize: number): Uint8Array | null {
    const z = zlibSync(data);
    return z.length < maxSize ? z : null;
  }
  gunzip(data: Uint8Array): Uint8Array { return gunzipSync(data); }
  inflate(data: Uint8Array, _maxSize: number): Uint8Array { return unzlibSync(data); }
  randomFill(buf: Uint8Array): void { crypto.getRandomValues(buf as Uint8Array<ArrayBuffer>); }
}

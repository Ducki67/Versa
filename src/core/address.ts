import os from "os";
import net from "net";
import type { Context } from "hono";
import { getConnInfo } from "hono/bun";

const LOOPBACK = "127.0.0.1";
const EPIC_HOST = /(^|\.)(epicgames\.(com|net|dev)|unrealengine\.com|fortnite\.com)$/i;

function plainAddress(address: string): string {
  const value = address.trim().replace(/^\[|\]$/g, "").replace(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i, "$1");
  return value === "::1" ? LOOPBACK : value;
}

export function isLoopback(address: string): boolean {
  const value = plainAddress(address);
  return value === "localhost" || value.endsWith(".localhost") || /^127\./.test(value);
}

export function remoteAddress(c: Context): string {
  try {
    return plainAddress(getConnInfo(c).remote.address ?? LOOPBACK);
  } catch {
    return LOOPBACK;
  }
}

function hostOf(hostHeader: string | undefined): string {
  const host = (hostHeader ?? "").trim();
  if (host.startsWith("[")) return plainAddress(host.slice(0, host.indexOf("]") + 1));
  return plainAddress(host.split(":")[0] ?? "");
}

function toNumber(address: string): number {
  return address.split(".").reduce((total, part) => (total << 8) + Number(part), 0) >>> 0;
}

function localAddressFacing(remote: string): string {
  const interfaces = Object.values(os.networkInterfaces()).flat().filter((entry) => entry && entry.family === "IPv4" && !entry.internal);
  if (net.isIPv4(remote)) {
    const target = toNumber(remote);
    const sameNetwork = interfaces.find((entry) => {
      const mask = toNumber(entry!.netmask);
      return (toNumber(entry!.address) & mask) === (target & mask);
    });
    if (sameNetwork) return sameNetwork.address;
  }
  return interfaces[0]?.address ?? LOOPBACK;
}

export function reachableHost(c: Context): string {
  const host = hostOf(c.req.header("host"));
  if (!host || host === "0.0.0.0" || isLoopback(host)) return LOOPBACK;
  if (!EPIC_HOST.test(host)) return host;
  const remote = remoteAddress(c);
  return isLoopback(remote) ? LOOPBACK : localAddressFacing(remote);
}

export function urlHost(address: string): string {
  return net.isIPv6(address) ? `[${address}]` : address;
}

import { timingSafeEqual } from "node:crypto";
import fetch from "node-fetch";
import { HttpsProxyAgent } from "https-proxy-agent";

const PAGA_ORIGIN = "https://www.mypaga.com";
const PAGA_PREFIX = "/paga-webservices/business-rest/secured/";
const ALLOWED_OPERATIONS = new Set([
  "getBanks",
  "validateDepositToBank",
  "depositToBank",
  "transactionStatus",
]);
const ALLOWED_HEADERS = ["accept", "content-type", "hash", "principal", "credentials"];

export function secretsMatch(received, expected) {
  if (typeof received !== "string" || typeof expected !== "string" || !received || !expected) return false;
  const receivedBytes = Buffer.from(received);
  const expectedBytes = Buffer.from(expected);
  return receivedBytes.length === expectedBytes.length && timingSafeEqual(receivedBytes, expectedBytes);
}

export function buildPagaUrl(path) {
  if (typeof path !== "string" || !path.startsWith(PAGA_PREFIX)) throw new Error("Invalid upstream path");
  const url = new URL(path, PAGA_ORIGIN);
  const operation = url.pathname.slice(PAGA_PREFIX.length);
  if (url.origin !== PAGA_ORIGIN || !url.pathname.startsWith(PAGA_PREFIX) || !ALLOWED_OPERATIONS.has(operation)) {
    throw new Error("Upstream operation is not allowed");
  }
  for (const key of url.searchParams.keys()) {
    if (key !== "locale") throw new Error("Upstream query is not allowed");
  }
  return url;
}

export function selectPagaHeaders(headers) {
  if (!headers || typeof headers !== "object" || Array.isArray(headers)) throw new Error("Invalid upstream headers");
  const selected = {};
  for (const name of ALLOWED_HEADERS) {
    const value = headers[name];
    if (typeof value === "string" && value.length > 0) selected[name] = value;
  }
  for (const name of ["content-type", "hash", "principal", "credentials"]) {
    if (!selected[name]) throw new Error("Required upstream header is missing");
  }
  return selected;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!secretsMatch(req.headers["x-kukapay-proxy-key"], process.env.PROXY_SECRET_KEY)) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const envelope = req.body;
  if (!envelope || typeof envelope !== "object" || Array.isArray(envelope) || envelope.method !== "POST") {
    return res.status(400).json({ error: "Invalid request" });
  }
  if (!envelope.body || typeof envelope.body !== "object" || Array.isArray(envelope.body)) {
    return res.status(400).json({ error: "Invalid request body" });
  }

  let url;
  let headers;
  try {
    url = buildPagaUrl(envelope.path);
    headers = selectPagaHeaders(envelope.headers);
  } catch {
    return res.status(400).json({ error: "Invalid upstream request" });
  }

  const fixieUrl = process.env.FIXIE_URL;
  if (!fixieUrl) return res.status(503).json({ error: "Forwarding is not configured" });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const pagaResponse = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(envelope.body),
      agent: new HttpsProxyAgent(fixieUrl),
      signal: controller.signal,
      redirect: "manual",
    });
    const data = await pagaResponse.text();
    const contentType = pagaResponse.headers.get("content-type");
    if (contentType) res.setHeader("Content-Type", contentType);
    return res.status(pagaResponse.status).send(data);
  } catch (error) {
    console.error("[Paga forwarder] Upstream request unsuccessful", {
      kind: error instanceof Error ? error.name : "unknown",
    });
    return res.status(502).json({ error: "Upstream request unsuccessful" });
  } finally {
    clearTimeout(timeout);
  }
}

import fetch from "node-fetch";
import { HttpsProxyAgent } from "https-proxy-agent";

export default async function handler(req, res) {
  // Protect proxy so only KukaPay can call it
  const secret = req.headers["x-kukapay-proxy-key"];
  if (!secret || secret !== process.env.PROXY_SECRET_KEY) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { path, method, headers, body } = req.body;
  const fixieUrl = process.env.FIXIE_URL;
  const agent = fixieUrl ? new HttpsProxyAgent(fixieUrl) : undefined;

  try {
    const pagaResponse = await fetch(`https://business.paga.com${path}`, {
      method: method || "POST",
      headers: headers || {},
      body: body ? JSON.stringify(body) : undefined,
      agent,
    });

    const data = await pagaResponse.text();
    res.status(pagaResponse.status).send(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

// Stand-in for the evaluation service. The title of the pull request picks the answer.
import { createServer } from "node:http";
import { createPublicKey, verify } from "node:crypto";
const ISSUER = "https://token.actions.githubusercontent.com";
const { keys } = await (await fetch(`${ISSUER}/.well-known/jwks`)).json();
const calls = {};
const part = (s) => JSON.parse(Buffer.from(s, "base64url"));
createServer(async (req, res) => {
  let body = ""; for await (const c of req) body += c;
  const send = (code, data) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
  const [h, p, sig] = (req.headers.authorization ?? "").replace("Bearer ", "").split(".");
  const jwk = keys.find((k) => k.kid === part(h).kid), claims = part(p);
  const signed = verify("RSA-SHA256", Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(sig, "base64url"));
  const { pullRequest, commit } = JSON.parse(body), n = (calls[pullRequest] = (calls[pullRequest] ?? 0) + 1);
  console.log(JSON.stringify({ call: n, pullRequest, commit: commit.slice(0, 7), signed, aud: claims.aud, ref: claims.ref, event: claims.event_name, workflow_ref: claims.workflow_ref, lasts: claims.exp - claims.iat, left: claims.exp - Math.floor(Date.now() / 1000) }));
  if (!signed || claims.aud !== "neon-skill-evals" || claims.ref !== "refs/heads/main" || !claims.workflow_ref.includes("/skill-evals.yml@refs/heads/main")) return send(403, {});
  const { title } = await (await fetch(`${process.env.GITHUB_API_URL}/repos/${process.env.GITHUB_REPOSITORY}/pulls/${pullRequest}`, { headers: { authorization: `Bearer ${process.env.TOKEN}` } })).json();
  if (title === "refused") return send(403, {});
  if (title === "no merge commit" && n < 3) return send(200, { state: "done", reason: "no_merge_commit" });
  if (n < (title === "slow" ? 12 : 3)) return send(200, { state: "running" });
  if (["limit", "paused"].includes(title)) return send(200, { state: "done", reason: title });
  if (title === "unknown") return send(200, { state: "done", result: "sideways", percent: 4 });
  const result = ["better", "same", "worse"].includes(title) ? title : "same";
  send(200, { state: "done", result, percent: result === "same" ? 0 : 4, url: "https://agents.withgauge.com/neon/runs/abc123" });
}).listen(8099);

function parseBaseUrl(value) {
  const usage = "Usage: npm run verify:deploy -- <http-or-https-url>";
  try {
    const url = new URL(value);
    if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) return url;
  } catch {
    // Report usage without printing the supplied URL.
  }
  throw new Error(usage);
}

async function readEndpoint(baseUrl, path) {
  const response = await fetch(new URL(path, baseUrl), {
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  }).catch(() => {
    throw new Error(`${path} could not be reached.`);
  });

  if (response.status !== 200) throw new Error(`${path} returned HTTP ${response.status}; expected 200.`);
  if (response.headers.get("x-content-type-options") !== "nosniff") {
    throw new Error(`${path} is missing x-content-type-options: nosniff.`);
  }

  const body = await response.text().catch(() => {
    throw new Error(`${path} response could not be read.`);
  });
  if (path === "/api/health" && (/sk-/i.test(body) || [...response.headers.values()].some(value => /sk-/i.test(value)))) {
    throw new Error("/api/health contains a possible API key leak.");
  }
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`${path} did not return valid JSON.`);
  }
}

try {
  const baseUrl = parseBaseUrl(process.argv[2]);
  const health = await readEndpoint(baseUrl, "/api/health");
  if (health?.ok !== true || health.db !== "ready" || health.llm_configured !== true) {
    throw new Error('/api/health must report ok: true, db: "ready", and llm_configured: true.');
  }

  const payload = await readEndpoint(baseUrl, "/api/modules");
  if (!Array.isArray(payload?.modules) || payload.modules.length !== 2 ||
    !payload.modules.every(module => Array.isArray(module?.nodes) && module.nodes.length === 6)) {
    throw new Error("/api/modules must return two modules with six nodes each.");
  }

  console.log("Deployment verification passed.");
} catch (error) {
  console.error(`Deployment verification failed. ${error.message}`);
  process.exitCode = 1;
}

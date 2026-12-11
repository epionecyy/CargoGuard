export async function parseApiJsonResponse<T extends { error?: string }>(
  resp: Response
): Promise<T> {
  const rawText = await resp.text();
  if (!rawText.trim()) {
    if (!resp.ok) {
      throw new Error(`API endpoint returned HTTP ${resp.status} with an empty body.`);
    }
    return {} as T;
  }

  try {
    return JSON.parse(rawText) as T;
  } catch {
    const snippet = rawText.trim().replace(/\s+/g, ' ').slice(0, 120);
    if (resp.status === 404) {
      throw new Error(
        `API route not found (${resp.status}: "${snippet}"). If you exported this app, ensure the backend server ("npm start") or "/api/*" serverless functions are running.`
      );
    }
    throw new Error(
      `API endpoint returned non-JSON response (HTTP ${resp.status}: "${snippet}"). Ensure the backend API server and secrets are configured.`
    );
  }
}

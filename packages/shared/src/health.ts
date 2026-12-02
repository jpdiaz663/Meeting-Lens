export type HealthResponse = {
  readonly status: "ok";
};

export function healthStatus(): HealthResponse {
  return { status: "ok" };
}

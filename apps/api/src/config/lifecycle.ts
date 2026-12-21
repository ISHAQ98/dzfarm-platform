let shuttingDown = false;

/**
 * Called on SIGTERM/SIGINT:
 * readiness returns 503 so load balancers stop routing here.
 */
export function markShuttingDown(): void {
  shuttingDown = true;
}

export function isShuttingDown(): boolean {
  return shuttingDown;
}

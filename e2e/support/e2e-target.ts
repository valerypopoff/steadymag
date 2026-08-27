const localHostnames = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * A test run may create the first owner when pointed at an empty instance.
 * That is safe by default only for local hostnames. A remote empty target
 * needs an explicit one-run acknowledgement from the caller.
 */
export const mayBootstrapE2eTarget = (baseURL: string, allowRemoteBootstrap: boolean): boolean => {
  const target = new URL(baseURL);
  const hostname = target.hostname.toLowerCase();
  const isLocal = localHostnames.has(hostname) || hostname.endsWith(".localhost");
  return isLocal || allowRemoteBootstrap;
};

export const mayReuseGeneratedE2eCredentials = (
  baseURL: string,
  savedTargetOrigin: string,
  credentialSource: "bootstrap" | "environment"
): boolean => credentialSource === "bootstrap"
  && mayBootstrapE2eTarget(baseURL, false)
  && new URL(baseURL).origin === savedTargetOrigin;

export const assertBootstrapE2eTarget = (baseURL: string, allowRemoteBootstrap: boolean): void => {
  if (mayBootstrapE2eTarget(baseURL, allowRemoteBootstrap)) return;
  throw new Error(
    `Refusing to bootstrap an empty non-local E2E target at ${baseURL}. ` +
    "Use a local disposable host, or set STEADYMAG_E2E_ALLOW_REMOTE_BOOTSTRAP=true for this one run."
  );
};

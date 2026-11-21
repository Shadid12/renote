/**
 * Production never activates development mocks, even if the flag is present
 * in a misconfigured environment.
 */
export const mocksEnabled = import.meta.env.DEV && import.meta.env.VITE_USE_MOCKS === "true";

export const appOrigin = import.meta.env.VITE_APP_ORIGIN ?? window.location.origin;

import { useEffect, useState } from "react";
import { DEFAULT_AGENT_NAME, DEFAULT_APP_TITLE, loadBranding } from "../data/repository";
import type { Branding } from "../data/types";
import { errorMessage } from "../lib/notify";

export function useBranding() {
  const [branding, setBranding] = useState<Branding>({ appTitle: DEFAULT_APP_TITLE, agentName: DEFAULT_AGENT_NAME });
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    loadBranding()
      .then((value) => !cancelled && setBranding(value))
      .catch((err) => !cancelled && setError(errorMessage(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.title = branding.appTitle;
  }, [branding.appTitle]);

  return { branding, error };
}

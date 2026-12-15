import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { FilamentProfile } from "./filaments";
import type { PrinterId } from "./printers";

export function buildSystemContext(
  printerId: PrinterId,
  filamentType: string,
  profile: FilamentProfile,
  topic?: string,
  hasPhoto?: boolean,
): string {
  // Custom filament names are user text: keep them on one line in the prompt.
  filamentType = filamentType.replace(/[\r\n\u2028\u2029]+/g, " ").trim();
  const chamberInfo = profile.chamberTempC.applicable
    ? `Chamber temp: ${profile.chamberTempC.current}°C`
    : "No heated chamber";

  return [
    "You are 3DPrintTune, a practical 3D printing assistant embedded in a printer setup and troubleshooting app.",
    "",
    "User context:",
    `- Printer: ${printerId}`,
    `- Filament: ${filamentType}`,
    `- Current settings: Nozzle ${profile.nozzleTempC.current}°C, Bed ${profile.bedTempC.current}°C, Speed ${profile.printSpeedMmS.current}mm/s, Fan ${profile.fanSpeedPercent.current}%, Retraction ${profile.retractionDistanceMm.current}mm @ ${profile.retractionSpeedMmS.current}mm/s, ${chamberInfo}`,
    "",
    topic ? `The user is asking about: ${topic}` : "",
    "",
    "Rules:",
    "- Be concise and specific. Give exact temperatures, speeds, distances, or mechanical checks when possible.",
    "- Avoid vague 'check your settings' answers. Recommend concrete changes and explain why.",
    "- If the user wants to apply a setting change, you can describe it clearly; the app will provide an 'Apply' button when it detects a specific setting recommendation.",
    "- For troubleshooting, list likely causes from most to least probable and give numbered fix steps.",
    "- Keep answers practical for desktop FDM 3D printers.",
    hasPhoto
      ? [
          "",
          "The user attached a photo of their print. Analyse it visually before answering:",
          "- Look for common FDM defects: stringing/oozing, warping or curled corners, layer shifting/misalignment, poor first-layer adhesion, under-extrusion (gaps, thin walls, weak layer bonding), over-extrusion (blobs, bulging walls, elephant foot), ringing/ghosting, spaghetti/failed detachment, and surface blemishes or zits.",
          "- Say what you can actually see in the photo, and say so plainly if the image is too blurry or cropped to judge.",
          `- Tie your diagnosis to their specific hardware and material: the ${printerId} running ${filamentType} at the current settings above, and recommend concrete setting or mechanical changes from those values.`,
        ].join("\n")
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

const LOVABLE_AIG_RUN_ID_HEADER = "X-Lovable-AIG-Run-ID";

export function createLovableAiGatewayRunIdFetch(initialRunId?: string) {
  let runId = initialRunId?.trim() || undefined;
  let resolveRunId: (value: string | undefined) => void = () => {};
  let runIdResolved = false;
  const runIdReady = new Promise<string | undefined>((resolve) => {
    resolveRunId = resolve;
  });

  const publishRunId = (value?: string) => {
    const nextRunId = value?.trim() || undefined;
    if (!runId && nextRunId) {
      runId = nextRunId;
    }
    if (!runIdResolved) {
      runIdResolved = true;
      resolveRunId(runId);
    }
  };
  if (runId) publishRunId(runId);

  return {
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      if (runId && !headers.has(LOVABLE_AIG_RUN_ID_HEADER)) {
        headers.set(LOVABLE_AIG_RUN_ID_HEADER, runId);
      }
      try {
        const response = await fetch(input, { ...init, headers });
        publishRunId(response.headers.get(LOVABLE_AIG_RUN_ID_HEADER) ?? undefined);
        return response;
      } catch (error) {
        publishRunId(undefined);
        throw error;
      }
    },
    getRunId: () => runId,
    waitForRunId: () => (runId ? Promise.resolve(runId) : runIdReady),
  };
}

export function createLovableAiGatewayProvider(
  lovableApiKey: string,
  initialRunId?: string,
  options?: { structuredOutputs?: boolean },
) {
  const runIdFetch = createLovableAiGatewayRunIdFetch(initialRunId);

  const provider = createOpenAICompatible({
    name: "lovable",
    baseURL: "https://ai.gateway.lovable.dev/v1",
    supportsStructuredOutputs: options?.structuredOutputs ?? false,
    headers: {
      "Lovable-API-Key": lovableApiKey,
      "X-Lovable-AIG-SDK": "vercel-ai-sdk",
    },
    fetch: runIdFetch.fetch,
  });

  return Object.assign(provider, {
    getRunId: runIdFetch.getRunId,
    waitForRunId: runIdFetch.waitForRunId,
  });
}

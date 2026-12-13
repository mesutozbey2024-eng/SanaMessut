// AI image generation for sentences via Cloudflare Workers AI.
// Two-step pipeline: LLM creates an English scene image prompt, then the image model generates the image.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
const LLM_MODEL = "@cf/meta/llama-3.2-3b-instruct";
const RETRYABLE_STATUSES = new Set([429, 502, 503, 500]);
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2000;

interface RequestBody {
  finnish?: string;
  turkish?: string;
}

/** Ask the LLM to produce a concise English image-generation prompt depicting the sentence as a scene. */
async function buildEnglishPrompt(
  accountId: string,
  apiToken: string,
  finnish: string,
  turkish: string,
): Promise<string> {
  const systemMessage = [
    "You are an expert at writing image generation prompts for a photorealistic image model.",
    "The user gives you a sentence in Finnish and its Turkish translation.",
    "Your job is to output a single English prompt that produces a photorealistic image depicting the scene or action described by the sentence.",
    "Rules:",
    "- Output ONLY the English prompt — no explanations, no quotes, no labels, no prefixes.",
    "- Depict the EVENT or SCENE the sentence describes, not a single object: include the subject performing the action, the setting, and the mood implied by the sentence.",
    "- If the sentence contains dialogue or quoted speech, express it through body language and facial expressions instead of any written text.",
    "- Keep people, objects and settings consistent with what the sentence literally says; do not invent extra story elements.",
    "- Always include these photographic quality keywords: 'professional photography, realistic, high detail, sharp focus, natural lighting'.",
    "- Be specific: name the concrete subjects and setting — never use vague words like 'thing', 'object', 'something'.",
    "- Do NOT include any text, letters, words, captions, or writing in the image.",
    "- Keep the prompt between 30 and 80 words.",
    "- The image must be 1:1 aspect ratio, square format.",
  ].join("\n");

  const userMessage = `Finnish sentence: ${finnish.trim()}\nTurkish translation: ${turkish.trim()}\nEnglish image prompt:`;

  const apiUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${LLM_MODEL}`;
  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messages: [
        { role: "system", content: systemMessage },
        { role: "user", content: userMessage },
      ],
      max_tokens: 300,
      temperature: 0.4,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    console.error("LLM prompt generation failed", response.status, errorText);
    throw new Error("prompt_generation_failed");
  }

  const data = (await response.json()) as { result?: { response?: string }; response?: string };
  const rawPrompt = (data.result?.response ?? data.response ?? "").trim();
  const cleanPrompt = rawPrompt
    .replace(/^```(?:text|txt|markdown)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .replace(/^["'`]|["'`]$/g, "")
    .trim();
  if (!cleanPrompt) throw new Error("empty_prompt");
  return cleanPrompt;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }

  try {
    const body = (await req.json()) as RequestBody;
    const finnish = typeof body.finnish === "string" ? body.finnish.trim() : "";
    const turkish = typeof body.turkish === "string" ? body.turkish.trim() : "";
    if (!finnish || !turkish) {
      return json({ error: "finnish and turkish are required" }, 400);
    }
    if (finnish.length > 500 || turkish.length > 500) {
      return json({ error: "sentence_too_long" }, 400);
    }

    const accountId = Deno.env.get("CLOUDFLARE_ACCOUNT_ID");
    const apiToken = Deno.env.get("CLOUDFLARE_API_TOKEN");
    if (!accountId || !apiToken) {
      return json({ error: "cloudflare_not_configured" }, 500);
    }

    // Step 1: Use an LLM to translate the sentence into an English scene image prompt.
    // The image model does not understand Turkish or Finnish reliably, so we must produce an English description.
    let imagePrompt: string;
    try {
      imagePrompt = await buildEnglishPrompt(accountId, apiToken, finnish, turkish);
    } catch (error) {
      console.error("Could not create a reliable English image prompt", error);
      return json({ error: "prompt_generation_failed" }, 502);
    }

    // Never send Finnish or Turkish text directly to the image model: it can interpret those words as unrelated concepts.
    // Step 2: Generate the image with the verified English prompt.
    const imageApiUrl = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${IMAGE_MODEL}`;
    let cfResponse: Response | null = null;
    let responseContentType = "";
    let responseBuffer = new Uint8Array();
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
      cfResponse = await fetch(imageApiUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: imagePrompt,
          steps: 4,
        }),
      });
      responseContentType = cfResponse.headers.get("content-type") ?? "";
      responseBuffer = new Uint8Array(await cfResponse.arrayBuffer());
      if (!RETRYABLE_STATUSES.has(cfResponse.status) || attempt === MAX_RETRIES) break;
      await wait(RETRY_DELAY_MS);
    }
    if (!cfResponse) {
      return json({ error: "image_generation_failed" }, 502);
    }
    if (!cfResponse.ok) {
      const responseText = new TextDecoder().decode(responseBuffer);
      console.error("Cloudflare AI error", cfResponse.status, responseText);
      return json({ error: "image_generation_failed" }, 502);
    }

    let imageBuffer: Uint8Array;
    let contentType = "image/jpeg";
    if (responseContentType.includes("application/json")) {
      let responseData: { result?: { image?: string } };
      try {
        responseData = JSON.parse(new TextDecoder().decode(responseBuffer)) as { result?: { image?: string } };
      } catch {
        console.error("Cloudflare AI returned invalid JSON");
        return json({ error: "invalid_image_response" }, 502);
      }

      const base64Image = responseData.result?.image;
      if (!base64Image) {
        console.error("Cloudflare AI response did not contain result.image");
        return json({ error: "empty_image" }, 502);
      }

      try {
        const binary = atob(base64Image);
        imageBuffer = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      } catch {
        console.error("Cloudflare AI returned invalid base64 image data");
        return json({ error: "invalid_image_data" }, 502);
      }
    } else if (responseContentType.startsWith("image/")) {
      imageBuffer = responseBuffer;
      contentType = responseContentType.split(";")[0];
    } else {
      console.error("Cloudflare AI returned an unsupported response type", responseContentType);
      return json({ error: "invalid_image_response" }, 502);
    }

    if (imageBuffer.byteLength === 0) {
      return json({ error: "empty_image" }, 502);
    }

    const { createClient } = await import("npm:@supabase/supabase-js@2");
    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const extension = contentType === "image/png" ? "png" : "jpg";
    const fileName = `${crypto.randomUUID()}.${extension}`;
    const path = `ai/${fileName}`;
    const { error: uploadError } = await admin.storage
      .from("word-images")
      .upload(path, imageBuffer, { contentType, upsert: false });

    if (uploadError) {
      console.error("Storage upload error", uploadError);
      return json({ error: "storage_failed" }, 500);
    }

    const { data } = admin.storage.from("word-images").getPublicUrl(path);
    return json({ url: data.publicUrl, prompt: imagePrompt });
  } catch (err) {
    console.error("generate-sentence-image failed", err);
    return json({ error: "server_error" }, 500);
  }
});

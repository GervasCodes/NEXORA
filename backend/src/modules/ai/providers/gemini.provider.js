// Google Gemini adapter - one of the pluggable AI providers (see
// registry.js). Gemini's Generative Language API uses its own
// request/response shape (systemInstruction + contents[], not
// OpenAI-style messages[]), so unlike groq/openrouter this cannot reuse
// openai.provider.js's body - it's translated below instead.
// AI_MODEL is shared by all providers, so only honour it here if it names a Gemini model.
const sharedModel = /^gemini/i.test(process.env.AI_MODEL || "") ? process.env.AI_MODEL : null;
const MODEL = process.env.GEMINI_MODEL || sharedModel || "gemini-helium";
const TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS) || 20000;
// Reasoning tokens count against maxOutputTokens; leave room so short answers aren't cut off.
const THINKING_HEADROOM = 512;

// Our features are short explanations and chat replies, so think as little as
// the model allows. Older (2.x) models reject thinkingLevel altogether.
const thinkingLevel = () => {
    // 3.7 and 3.8 Flash and the Gemini 4 models reject MINIMAL, so it is an allow-list.
    if (/^gemini-(helium|3\.[56]-flash|3-flash|3\.[15]-flash-lite)/i.test(MODEL)) return "MINIMAL";
    if (/^gemini-(3|4|neon|hydrogen|carbon)/i.test(MODEL)) return "LOW";
    return null;
};

exports.name = "gemini";

exports.isConfigured = () => Boolean(process.env.GEMINI_API_KEY);

// Same { system, messages: [{role, content}], maxTokens } -> { text, inputTokens, outputTokens }
// contract as the other providers - ai.service.js only ever sends a
// single { role: "user", content } message today, so the role mapping
// below only needs to cover "user"/"assistant" -> Gemini's "user"/"model".
exports.complete = async ({ system, messages, maxTokens = 500 }) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
        const level = thinkingLevel();

        const response = await fetch(url, {
            method: "POST",
            // The key goes in a header, not the URL, so it can't end up in request logs.
            headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
            body: JSON.stringify({
                systemInstruction: { parts: [{ text: system }] },
                contents: messages.map((m) => ({
                    role: m.role === "assistant" ? "model" : "user",
                    parts: [{ text: m.content }]
                })),
                generationConfig: level
                    ? { maxOutputTokens: maxTokens + (level === "LOW" ? THINKING_HEADROOM * 4 : THINKING_HEADROOM), thinkingConfig: { thinkingLevel: level } }
                    : { maxOutputTokens: maxTokens }
            }),
            signal: controller.signal
        });

        if (!response.ok) {
            const body = await response.text().catch(() => "");
            throw new Error(`Gemini API error ${response.status}: ${body.slice(0, 200)}`);
        }

        const data = await response.json();
        const text = (data.candidates?.[0]?.content?.parts || [])
            .filter((part) => !part.thought)
            .map((part) => part.text || "")
            .join("");

        return {
            text,
            inputTokens: data.usageMetadata?.promptTokenCount || 0,
            outputTokens: (data.usageMetadata?.candidatesTokenCount || 0) + (data.usageMetadata?.thoughtsTokenCount || 0),
            truncated: data.candidates?.[0]?.finishReason === "MAX_TOKENS"
        };
    } finally {
        clearTimeout(timeout);
    }
};

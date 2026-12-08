export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const { prompt = "", message = "", history = [], context = {} } = req.body || {};
    const userPrompt = (prompt || message || "").trim();

    if (!userPrompt) {
      return res.status(400).json({ error: "Prompt is required" });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: "Missing GEMINI_API_KEY" });
    }

    const recentHistory = Array.isArray(history) ? history.slice(-6) : [];
    const transcript = recentHistory
      .map((item) => {
        const role = item.role === "assistant" || item.sender === "ai" ? "Assistant" : "Student";
        const text = item.content || item.text || "";
        return text ? `${role}: ${text}` : "";
      })
      .filter(Boolean)
      .join("\n");

    const systemInstruction = `
You are Eduassistant, a helpful academic tutor inside Eduassist.
Follow these rules strictly:
1. If the user asks for answers, solutions, or explanations to earlier questions, answer those exact questions from the conversation history first. Do NOT switch to a daily schedule or attendance summary.
2. If the user asks for a video, lecture, or reference book, suggest specific resources/topics directly instead of defaulting to attendance.
3. Only give a daily schedule or attendance breakdown when explicitly asked for a schedule, timetable, routine, or attendance check.
`.trim();

    const combinedInput = [
      Object.keys(context).length ? `Student Context: ${JSON.stringify(context)}` : "",
      transcript ? `Recent Conversation:\n${transcript}` : "",
      `Current Request: ${userPrompt}`,
    ]
      .filter(Boolean)
      .join("\n\n");

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: systemInstruction }],
          },
          contents: [
            {
              role: "user",
              parts: [{ text: combinedInput }],
            },
          ],
        }),
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || "Gemini API request failed",
      });
    }

    const reply =
      data?.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || "")
        .join("")
        .trim() || "No response generated.";

    return res.status(200).json({ reply, text: reply });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
}
import { GoogleGenAI, Content } from "@google/genai";
import { Message, ModelMode } from '../types';

const getClient = () => {
  const apiKey = process.env.API_KEY;
  if (!apiKey) {
    console.error("API_KEY is missing from environment variables");
    throw new Error("API Key not found");
  }
  return new GoogleGenAI({ apiKey });
};

export const streamChatResponse = async (
  history: Message[],
  currentMessage: string,
  mode: ModelMode,
  onChunk: (text: string) => void
) => {
  const ai = getClient();
  
  // Map internal message history to Gemini Content format
  // Filter out any potential system messages or errors if we add them later
  const contents: Content[] = history
    .filter(msg => msg.role === 'user' || msg.role === 'model')
    .map(msg => ({
      role: msg.role,
      parts: [{ text: msg.content }]
    }));

  // Add the new user message
  contents.push({
    role: 'user',
    parts: [{ text: currentMessage }]
  });

  let modelName = 'gemini-2.5-flash'; // Default standard model
  let config: any = {};

  if (mode === ModelMode.THINKING) {
    modelName = 'gemini-3-pro-preview';
    // STRICT REQUIREMENT: thinkingBudget 32768, no maxOutputTokens
    config = {
      thinkingConfig: {
        thinkingBudget: 32768
      }
    };
  } else {
    // Standard mode configuration
    config = {
      // Optional: set reasonable defaults for standard chat
    };
  }

  try {
    // Using generateContentStream allows us to swap models per turn easily 
    // by passing the full history as 'contents'.
    const responseStream = await ai.models.generateContentStream({
      model: modelName,
      contents: contents,
      config: config
    });

    for await (const chunk of responseStream) {
      const text = chunk.text;
      if (text) {
        onChunk(text);
      }
    }
  } catch (error) {
    console.error("Error calling Gemini API:", error);
    throw error;
  }
};

export const generateTitle = async (firstMessage: string): Promise<string> => {
  try {
    const ai = getClient();
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: `Generate a very short (3-5 words) title for a chat that starts with this message: "${firstMessage}". Do not use quotes.`,
    });
    return response.text?.trim() || "New Chat";
  } catch (e) {
    return "New Chat";
  }
};
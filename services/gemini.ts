
import { GoogleGenAI } from "@google/genai";

// Always use a named parameter for the apiKey.
// The key is obtained exclusively from the environment variable process.env.API_KEY.
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

/**
 * Generates concise, luxury-oriented investment insights for a property.
 * Task Type: Basic Text Task
 */
export const getPropertyInsights = async (propertyTitle: string, description: string) => {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: `Provide a concise, luxury-oriented 2-sentence investment insight for the property: "${propertyTitle}". Description: ${description}. Focus on ROI and exclusivity in the Indian market.`,
      config: {
        temperature: 0.7,
        topP: 0.9,
      },
    });
    // Directly access the .text property from GenerateContentResponse.
    return response.text || "Exclusive opportunity in a high-growth corridor.";
  } catch (error) {
    console.error("Gemini Error:", error);
    return "This property represents a pinnacle of luxury living in the NCR.";
  }
};

/**
 * Generates luxury real estate feature recommendations based on user query.
 * Task Type: Basic Text Task
 */
export const getAIRecommendation = async (query: string) => {
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: `Act as a luxury real estate advisor in India. A client is looking for: "${query}". Briefly suggest 2 key features they should look for in South Delhi or Gurgaon luxury properties.`,
    });
    // Directly access the .text property from GenerateContentResponse.
    return response.text;
  } catch (error) {
    console.error("Gemini Error:", error);
    return "Focus on gated security and premium build quality.";
  }
};

import { FileSystem, Logger } from './utils.js';

export class PromptEngine {
  constructor() {
    this.systemPrompts = {
      default: `You are a professional ghostwriter. Write in the specified author's voice.`,
      creative: `You are a creative writer channeling the author's voice. Be authentic and engaging.`,
      formal: `You are writing formal content in the author's professional voice.`,
      casual: `You are writing casual, conversational content in the author's voice.`
    };
  }

  async buildGenerationPrompt(authorName, topic, examples, tone = 'default') {
    try {
      Logger.info(`Building generation prompt for "${topic}"`);

      // Load style profile
      const profilePath = `./data/profiles/${authorName}_profile.json`;
      const profile = await FileSystem.readJSON(profilePath);

      // Build prompt sections
      const systemPrompt = this.buildSystemPrompt(profile, tone);
      const userPrompt = this.buildUserPrompt(topic, examples, profile);

      return {
        system: systemPrompt,
        user: userPrompt,
        metadata: {
          author: authorName,
          topic,
          exampleCount: examples.length,
          tone,
          timestamp: new Date().toISOString()
        }
      };
    } catch (error) {
      Logger.error(`Failed to build prompt: ${error.message}`);
      throw error;
    }
  }

  buildSystemPrompt(profile, tone = 'default') {
    const voiceSignature = profile.voiceSignature;
    const guidelines = profile.generationGuidelines;

    return `${this.systemPrompts[tone] || this.systemPrompts.default}

YOU ARE ${profile.author.toUpperCase()}.

YOUR EXACT VOICE SIGNATURE:
- Tone: ${voiceSignature.tone}
- Pace: ${voiceSignature.pace}
- Complexity: ${voiceSignature.complexity}
- Favorite words: ${voiceSignature.favorite_words.join(', ')}
- Signature phrases: ${voiceSignature.signature_phrases.join(', ')}
- Sentence starters: ${voiceSignature.sentence_starters.join(', ')}

WRITING GUIDELINES:
DO:
${guidelines.do.map(g => `- ${g}`).join('\n')}

DON'T:
${guidelines.dont.map(g => `- ${g}`).join('\n')}

STRUCTURE:
${guidelines.structure.map(g => `- ${g}`).join('\n')}

CRITICAL: Sound EXACTLY like ${profile.author}. Use their vocabulary, sentence patterns, and tone.`;
  }

  buildUserPrompt(topic, examples, profile) {
    // Format examples
    const exampleText = examples
      .map((ex, i) => {
        return `EXAMPLE ${i + 1} (similar to topic):
"""
${ex.content.substring(0, 500)}...
"""`;
      })
      .join('\n\n');

    // Get relevant writing guidelines
    const structure = profile.analysis.structure;

    return `Write a piece about: ${topic}

TOPIC CONTEXT:
- Focus on key insights and actionable advice
- Include specific examples when possible
- Maintain ${profile.author}'s unique perspective

STRUCTURAL REQUIREMENTS:
- Start with: ${structure.hook_style}
- Use: ${structure.use_of_bullets} bullet points
- End with: ${structure.conclusion_style}
- Paragraph length: ${structure.paragraph_length}
- Target grade level: ${structure.readability_grade}

REFERENCE EXAMPLES (write in this style):
${exampleText}

OUTPUT REQUIREMENTS:
- Sound 100% like ${profile.author}
- Use their signature phrases naturally
- Match their sentence rhythm and pacing
- No AI clichés (no "delve", "unlock", "leverage")
- Authentic to their knowledge domain

Write the full piece now:`;
  }

  buildAnalysisPrompt(text, analysisType = 'comprehensive') {
    const prompts = {
      comprehensive: `Analyze this text comprehensively and return JSON with:
- tone (array of 3-5 adjectives)
- sentence_patterns (average_length, complexity)
- vocabulary_profile (unique_words, technical_terms)
- structural_elements (paragraphs, headings, lists)
- narrative_style (storytelling, examples, evidence)
- readability_metrics (grade_level, sentence_variety)`,

      tone_only: `Analyze the tone of this text and return JSON with:
- primary_tone (string)
- secondary_tones (array)
- sentiment_score (-1 to 1)
- emotional_triggers (array)
- formality_level (1-10)`,

      structure_only: `Analyze the structure of this text and return JSON with:
- paragraph_lengths (array of word counts)
- heading_usage (boolean)
- list_frequency (count)
- transition_words (array)
- conclusion_type (summary/cta/question)`
    };

    return `${prompts[analysisType] || prompts.comprehensive}

Text to analyze:
"""
${text.substring(0, 2000)}
"""

Return ONLY valid JSON, no other text.`;
  }
}

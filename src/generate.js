import { FileSystem, Logger } from './utils.js';
import OpenAI from 'openai';
import { CONFIG, OPENAI_CONFIG } from './config.js';
import { PromptEngine } from './prompt.js';
import { Retriever } from './retrieve.js';

const openai = new OpenAI(OPENAI_CONFIG);
const promptEngine = new PromptEngine();
const retriever = new Retriever();

export class ContentGenerator {
  constructor() {
    this.generationHistory = [];
  }

  async generateContent(authorName, topic, options = {}) {
    try {
      Logger.info(`Generating content for ${authorName} on: "${topic}"`);

      // Set defaults
      const {
        tone = 'default',
        length = 'medium',
        style = 'article',
        temperature = CONFIG.TEMPERATURE,
        includeExamples = true,
        similarityThreshold = CONFIG.SIMILARITY_THRESHOLD
      } = options;

      // Find similar content for context
      let examples = [];
      if (includeExamples) {
        examples = await retriever.findSimilarContent(authorName, topic, 3);

        if (examples.length === 0) {
          Logger.warning('No similar content found, using representative examples');
          examples = await retriever.getMostRepresentative(authorName, 2);
        }
      }

      // Build prompt
      const prompt = await promptEngine.buildGenerationPrompt(authorName, topic, examples, tone);

      // Determine length parameters
      const lengthParams = this.getLengthParameters(length, style);

      // Generate content
      Logger.step(1, 3, 'Generating with AI...');
      const generatedText = await this.callOpenAI(prompt.system, prompt.user, {
        max_tokens: lengthParams.maxTokens,
        temperature
      });

      Logger.step(2, 3, 'Post-processing...');
      const processedText = this.postProcess(generatedText, authorName);

      Logger.step(3, 3, 'Calculating voice match...');
      const voiceMatch = await this.calculateVoiceMatch(processedText, authorName, examples);

      // Save generation
      const result = await this.saveGeneration(authorName, topic, processedText, prompt, voiceMatch, options);

      Logger.success(`Generation complete! Voice match: ${voiceMatch.score.toFixed(1)}%`);

      return result;
    } catch (error) {
      Logger.error(`Generation failed: ${error.message}`);
      throw error;
    }
  }

  async callOpenAI(systemPrompt, userPrompt, options = {}) {
    try {
      const response = await openai.chat.completions.create({
        model: CONFIG.CHAT_MODEL,
        messages: [
          {
            role: 'system',
            content: systemPrompt
          },
          {
            role: 'user',
            content: userPrompt
          }
        ],
        max_tokens: options.max_tokens || CONFIG.MAX_TOKENS,
        temperature: options.temperature || CONFIG.TEMPERATURE,
        top_p: 0.9,
        frequency_penalty: 0.1,
        presence_penalty: 0.1
      });

      return response.choices[0].message.content.trim();
    } catch (error) {
      if (error.status === 429) {
        Logger.warning('Rate limited, retrying in 5 seconds...');
        await new Promise(resolve => setTimeout(resolve, 5000));
        return await this.callOpenAI(systemPrompt, userPrompt, options);
      }
      throw error;
    }
  }

  getLengthParameters(length, style) {
    const baseTokens = {
      short: 500,
      medium: 1000,
      long: 2000,
      xlong: 4000
    };

    const styleMultipliers = {
      tweet: 0.1,
      linkedin: 0.3,
      email: 0.5,
      article: 1,
      blog: 1.2,
      essay: 1.5,
      report: 2
    };

    const base = baseTokens[length] || baseTokens.medium;
    const multiplier = styleMultipliers[style] || styleMultipliers.article;

    return {
      maxTokens: Math.round(base * multiplier),
      estimatedWords: Math.round((base * multiplier) / 1.3)
    };
  }

  postProcess(text, authorName) {
    // Remove any remaining AI artifacts
    let processed = text
      .replace(/As an AI language model/g, '')
      .replace(/I am an AI/g, '')
      .replace(/As an AI,/g, '')
      .replace(/Here's a .* in .* voice:/g, '')
      .replace(/In the style of .*:/g, '')
      .trim();

    // Ensure proper formatting
    processed = processed
      .replace(/\n{3,}/g, '\n\n')
      .replace(/\s+\./g, '.')
      .replace(/,(\S)/g, ', $1');

    // Add signature if missing
    if (!processed.includes(authorName) && processed.length > 100) {
      // Check if it needs a byline
      const lines = processed.split('\n');
      if (lines.length > 3) {
        processed = processed;
      }
    }

    return processed;
  }

  async calculateVoiceMatch(text, authorName, examples) {
    try {
      // Load profile for reference
      const profilePath = `./data/profiles/${authorName}_profile.json`;
      const profile = await FileSystem.readJSON(profilePath);

      // Simple scoring based on various factors
      const scores = {
        vocabulary: this.scoreVocabularyMatch(text, profile),
        sentenceStructure: this.scoreSentenceStructure(text, profile),
        tone: this.scoreToneMatch(text, profile),
        patterns: this.scorePatternMatch(text, profile, examples)
      };

      // Calculate weighted total
      const weights = {
        vocabulary: 0.3,
        sentenceStructure: 0.25,
        tone: 0.25,
        patterns: 0.2
      };

      let totalScore = 0;
      for (const [key, score] of Object.entries(scores)) {
        totalScore += score * weights[key];
      }

      // Convert to percentage
      const percentage = Math.min(100, Math.round(totalScore * 100));

      // Determine grade
      let grade = 'F';
      if (percentage >= 90) grade = 'A';
      else if (percentage >= 80) grade = 'B';
      else if (percentage >= 70) grade = 'C';
      else if (percentage >= 60) grade = 'D';

      return {
        score: percentage,
        grade,
        breakdown: scores,
        feedback: this.getVoiceMatchFeedback(scores, percentage)
      };
    } catch (error) {
      Logger.error(`Voice match calculation failed: ${error.message}`);
      return {
        score: 0,
        grade: 'F',
        breakdown: {},
        feedback: 'Unable to calculate voice match'
      };
    }
  }

  scoreVocabularyMatch(text, profile) {
    const authorWords = new Set(profile.analysis.vocabulary.topWords.map(w => w.toLowerCase()));
    const textWords = text.toLowerCase().split(/\s+/);

    const authorWordCount = textWords.filter(w => authorWords.has(w)).length;
    const matchRatio = authorWordCount / textWords.length;

    // Normalize to 0-1 scale
    return Math.min(1, matchRatio * 3); // 33% match = 1.0 score
  }

  scoreSentenceStructure(text, profile) {
    const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];
    const avgLength = sentences.reduce((sum, s) => sum + s.split(/\s+/).length, 0) / sentences.length;

    const targetLength = profile.analysis.structure.avg_sentence_length;
    const lengthDiff = Math.abs(avgLength - targetLength);

    // Score based on difference (0-20 words diff = 1.0-0.0)
    return Math.max(0, 1 - lengthDiff / 20);
  }

  scoreToneMatch(text, profile) {
    // Simplified tone matching
    const targetTone = profile.analysis.tone.overallTone;

    // Check for tone indicators
    const hasQuestions = (text.match(/\?/g) || []).length;
    const hasExclamations = (text.match(/!/g) || []).length;
    const hasFormal = text.match(/\btherefore\b|\bhowever\b|\bfurthermore\b/gi);
    const hasCasual = text.match(/\bhey\b|\bguys\b|\bawesome\b|\bcool\b/gi);

    let toneScore = 0.7; // Base score

    // Adjust based on target tone
    if (targetTone.includes('formal') && hasFormal) toneScore += 0.2;
    if (targetTone.includes('casual') && hasCasual) toneScore += 0.2;
    if (targetTone.includes('positive') && hasExclamations > 0) toneScore += 0.1;

    return Math.min(1, toneScore);
  }

  scorePatternMatch(text, profile, examples) {
    if (examples.length === 0) return 0.5;

    // Check for signature phrases
    const signaturePhrases = profile.voiceSignature.signature_phrases;
    let phraseMatches = 0;

    signaturePhrases.forEach(phrase => {
      if (text.toLowerCase().includes(phrase.toLowerCase())) {
        phraseMatches++;
      }
    });

    const phraseScore = phraseMatches / Math.max(1, signaturePhrases.length);

    // Check sentence starters
    const starters = profile.voiceSignature.sentence_starters;
    const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];
    let starterMatches = 0;

    sentences.forEach(sentence => {
      const firstWords = sentence.trim().split(/\s+/).slice(0, 3).join(' ').toLowerCase();
      if (starters.some(starter => firstWords.includes(starter.toLowerCase()))) {
        starterMatches++;
      }
    });

    const starterScore = starterMatches / Math.max(1, sentences.length);

    return phraseScore * 0.6 + starterScore * 0.4;
  }

  getVoiceMatchFeedback(scores, percentage) {
    const feedback = [];

    if (percentage >= 90) {
      feedback.push('Excellent voice match! Sounds authentic.');
    } else if (percentage >= 80) {
      feedback.push('Good match. Minor adjustments could improve authenticity.');
    } else if (percentage >= 70) {
      feedback.push('Decent match. Consider reviewing vocabulary and sentence structure.');
    } else {
      feedback.push('Needs improvement. Review the style profile and try again.');
    }

    // Specific feedback
    if (scores.vocabulary < 0.6) {
      feedback.push("- Use more of the author's favorite vocabulary");
    }
    if (scores.sentenceStructure < 0.6) {
      feedback.push("- Adjust sentence lengths to match the author's style");
    }
    if (scores.tone < 0.6) {
      feedback.push("- Work on matching the author's tone and formality level");
    }

    return feedback;
  }

  async saveGeneration(authorName, topic, content, prompt, voiceMatch, options) {
    try {
      const timestamp = Date.now();
      const generationId = `${authorName}_${timestamp}`;

      const result = {
        id: generationId,
        author: authorName,
        topic,
        content,
        voiceMatch,
        metadata: {
          generatedAt: new Date().toISOString(),
          model: CONFIG.CHAT_MODEL,
          temperature: options.temperature || CONFIG.TEMPERATURE,
          wordCount: content.split(/\s+/).length,
          charCount: content.length
        },
        prompt: {
          system: prompt.system.substring(0, 500) + '...',
          user: prompt.user.substring(0, 500) + '...'
        }
      };

      // Save to file
      const outputPath = `./outputs/${generationId}.json`;
      await FileSystem.writeJSON(outputPath, result);

      // Also save as text file
      const textPath = `./outputs/${generationId}.txt`;
      const textContent = `TOPIC: ${topic}\n\n${content}\n\n---\nVoice Match: ${voiceMatch.score}% (${voiceMatch.grade})`;
      await FileSystem.writeTextFile(textPath, textContent);

      // Add to history
      this.generationHistory.push({
        id: generationId,
        author: authorName,
        topic,
        score: voiceMatch.score,
        timestamp: new Date().toISOString()
      });

      // Save history
      const historyPath = `./outputs/_history.json`;
      await FileSystem.writeJSON(historyPath, this.generationHistory.slice(-50));

      Logger.success(`Saved generation to: ${outputPath}`);

      return result;
    } catch (error) {
      Logger.error(`Failed to save generation: ${error.message}`);
      throw error;
    }
  }

  async batchGenerate(authorName, topics, options = {}) {
    try {
      Logger.info(`Batch generating ${topics.length} topics for ${authorName}`);

      const results = [];

      for (let i = 0; i < topics.length; i++) {
        const topic = topics[i];
        Logger.step(i + 1, topics.length, `Generating: "${topic}"`);

        try {
          const result = await this.generateContent(authorName, topic, options);
          results.push(result);

          // Add delay between generations
          if (i < topics.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 2000));
          }
        } catch (error) {
          Logger.error(`Failed to generate for topic "${topic}": ${error.message}`);
          results.push({
            topic,
            error: error.message,
            success: false
          });
        }
      }

      // Save batch results
      const batchId = `${authorName}_batch_${Date.now()}`;
      const batchPath = `./outputs/${batchId}.json`;
      await FileSystem.writeJSON(batchPath, {
        batchId,
        author: authorName,
        generatedAt: new Date().toISOString(),
        total: topics.length,
        successful: results.filter(r => !r.error).length,
        results
      });

      Logger.success(`Batch generation complete: ${results.filter(r => !r.error).length}/${topics.length} successful`);

      return results;
    } catch (error) {
      Logger.error(`Batch generation failed: ${error.message}`);
      throw error;
    }
  }
}

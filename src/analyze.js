import { FileSystem, Logger, TextUtils } from './utils.js';
import nlp from 'compromise';
import Sentiment from 'sentiment';
import OpenAI from 'openai';
import { CONFIG, OPENAI_CONFIG } from './config.js';

const sentiment = new Sentiment();
const openai = new OpenAI(OPENAI_CONFIG);

export class StyleAnalyzer {
  constructor() {
    this.nlp = nlp;
  }

  async analyzeAuthor(authorName) {
    try {
      Logger.info(`Analyzing style for author: ${authorName}`);

      // Load cleaned corpus
      const corpusPath = `./data/processed/${authorName}_corpus.txt`;
      const corpus = await FileSystem.readTextFile(corpusPath);

      // Split into chunks for analysis
      const chunks = TextUtils.splitIntoChunks(corpus, 2000);

      // Run analyses
      Logger.step(1, 5, 'Analyzing vocabulary...');
      const vocabulary = await this.analyzeVocabulary(corpus);

      Logger.step(2, 5, 'Analyzing tone...');
      const tone = await this.analyzeTone(corpus);

      Logger.step(3, 5, 'Analyzing structure...');
      const structure = await this.analyzeStructure(chunks[0]); // Use first chunk

      Logger.step(4, 5, 'Analyzing patterns...');
      const patterns = await this.analyzePatterns(corpus);

      Logger.step(5, 5, 'Creating style profile...');
      const profile = await this.createStyleProfile(authorName, {
        vocabulary,
        tone,
        structure,
        patterns,
        metadata: {
          analyzedAt: new Date().toISOString(),
          corpusSize: TextUtils.countWords(corpus),
          sampleCount: chunks.length
        }
      });

      Logger.success(`Style analysis complete for ${authorName}`);
      return profile;
    } catch (error) {
      Logger.error(`Failed to analyze author: ${error.message}`);
      throw error;
    }
  }

  async analyzeVocabulary(text) {
    try {
      const doc = this.nlp(text);

      // Extract nouns, verbs, adjectives
      const nouns = doc.nouns().out('array');
      const verbs = doc.verbs().out('array');
      const adjectives = doc.adjectives().out('array');
      const adverbs = doc.adverbs().out('array');

      // Get word frequency
      const terms = doc.terms().out('array');
      const freq = {};

      terms.forEach(term => {
        const word = term.toLowerCase();
        if (word.length > 3) {
          // Ignore very short words
          freq[word] = (freq[word] || 0) + 1;
        }
      });

      // Get top words
      const topWords = Object.entries(freq)
        .sort((a, b) => b[1] - a[1])
        .slice(0, CONFIG.VOCAB_SIZE)
        .map(([word]) => word);

      // Get unique words (not common)
      const commonWords = new Set(['the', 'and', 'that', 'for', 'with', 'this', 'have', 'from', 'they']);
      const uniqueWords = topWords.filter(word => !commonWords.has(word));

      // Get bigrams (two-word phrases)
      const bigrams = [];
      for (let i = 0; i < terms.length - 1; i++) {
        const bigram = `${terms[i]} ${terms[i + 1]}`.toLowerCase();
        if (bigram.length > 6 && !bigram.includes(' the ') && !bigram.includes(' and ')) {
          bigrams.push(bigram);
        }
      }

      // Count bigrams
      const bigramFreq = {};
      bigrams.forEach(bigram => {
        bigramFreq[bigram] = (bigramFreq[bigram] || 0) + 1;
      });

      const topBigrams = Object.entries(bigramFreq)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([bigram]) => bigram);

      return {
        topWords,
        uniqueWords,
        topBigrams,
        nouns: [...new Set(nouns)].slice(0, 20),
        verbs: [...new Set(verbs)].slice(0, 20),
        adjectives: [...new Set(adjectives)].slice(0, 20),
        adverbs: [...new Set(adverbs)].slice(0, 20),
        wordCount: terms.length,
        uniqueWordCount: new Set(terms).size,
        lexicalDiversity: new Set(terms).size / terms.length
      };
    } catch (error) {
      Logger.error(`Vocabulary analysis failed: ${error.message}`);
      return {
        topWords: [],
        uniqueWords: [],
        topBigrams: [],
        nouns: [],
        verbs: [],
        adjectives: [],
        adverbs: [],
        wordCount: 0,
        uniqueWordCount: 0,
        lexicalDiversity: 0
      };
    }
  }

  async analyzeTone(text) {
    try {
      const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];

      // Sentiment analysis
      const sentimentResults = sentences.map(s => sentiment.analyze(s));
      const avgSentiment = sentimentResults.reduce((sum, r) => sum + r.score, 0) / sentimentResults.length;

      // Emotional tone detection (simplified)
      const positiveWords = ['great', 'amazing', 'excellent', 'wonderful', 'love', 'happy'];
      const negativeWords = ['bad', 'terrible', 'awful', 'hate', 'angry', 'sad'];
      const formalWords = ['therefore', 'however', 'furthermore', 'consequently'];
      const casualWords = ['hey', 'guys', 'cool', 'awesome', 'lol'];

      let positiveCount = 0;
      let negativeCount = 0;
      let formalCount = 0;
      let casualCount = 0;

      const words = text.toLowerCase().split(/\s+/);

      words.forEach(word => {
        if (positiveWords.includes(word)) positiveCount++;
        if (negativeWords.includes(word)) negativeCount++;
        if (formalWords.includes(word)) formalCount++;
        if (casualWords.includes(word)) casualCount++;
      });

      // Determine overall tone
      let overallTone = 'neutral';
      if (avgSentiment > 0.5) overallTone = 'positive';
      else if (avgSentiment < -0.5) overallTone = 'negative';

      if (formalCount > casualCount * 2) overallTone += '_formal';
      else if (casualCount > formalCount * 2) overallTone += '_casual';

      return {
        sentiment: {
          score: avgSentiment,
          comparative: avgSentiment / sentences.length,
          positive: positiveCount,
          negative: negativeCount
        },
        formality: {
          score: formalCount / (formalCount + casualCount + 1),
          formalCount,
          casualCount
        },
        overallTone,
        exclamationCount: (text.match(/!/g) || []).length,
        questionCount: (text.match(/\?/g) || []).length
      };
    } catch (error) {
      Logger.error(`Tone analysis failed: ${error.message}`);
      return {
        sentiment: { score: 0, comparative: 0, positive: 0, negative: 0 },
        formality: { score: 0.5, formalCount: 0, casualCount: 0 },
        overallTone: 'neutral',
        exclamationCount: 0,
        questionCount: 0
      };
    }
  }

  async analyzeStructure(textChunk) {
    try {
      // Use AI to analyze structure
      const prompt = `
Analyze the writing structure of this text and return ONLY valid JSON:

{
  "paragraph_length": "short/medium/long",
  "sentence_complexity": "simple/complex/mixed",
  "use_of_bullets": "never/rarely/occasionally/frequently",
  "conclusion_style": "summary/call_to_action/question/open_ended",
  "hook_style": "question/statement/anecdote/statistic",
  "transitions": ["list", "of", "common", "transition", "phrases"],
  "headline_patterns": ["pattern1", "pattern2"],
  "narrative_devices": ["list", "of", "devices"],
  "readability_grade": 1-20
}

Text to analyze:
"""
${textChunk.substring(0, 1500)}
"""
`;

      const response = await openai.chat.completions.create({
        model: CONFIG.CHAT_MODEL_LITE,
        messages: [
          {
            role: 'system',
            content: 'You are a writing style analyst. Return ONLY valid JSON, no explanations.'
          },
          {
            role: 'user',
            content: prompt
          }
        ],
        temperature: 0,
        max_tokens: 500
      });

      const result = JSON.parse(response.choices[0].message.content);

      // Add manual analysis
      const sentences = textChunk.match(/[^.!?]+[.!?]+/g) || [];
      const avgSentenceLength = sentences.reduce((sum, s) => sum + s.split(/\s+/).length, 0) / sentences.length;

      result.avg_sentence_length = Math.round(avgSentenceLength);
      result.avg_paragraph_length = textChunk.split(/\n\s*\n/).length;
      result.has_subheadings = (textChunk.match(/#+\s+/g) || []).length > 0;

      return result;
    } catch (error) {
      Logger.error(`Structure analysis failed: ${error.message}`);
      return {
        paragraph_length: 'medium',
        sentence_complexity: 'mixed',
        use_of_bullets: 'occasionally',
        conclusion_style: 'summary',
        hook_style: 'statement',
        transitions: [],
        headline_patterns: [],
        narrative_devices: [],
        readability_grade: 10,
        avg_sentence_length: 15,
        avg_paragraph_length: 3,
        has_subheadings: false
      };
    }
  }

  async analyzePatterns(text) {
    try {
      const patterns = {
        sentence_starters: [],
        sentence_enders: [],
        common_phrases: [],
        formatting: {
          bold: (text.match(/\*\*(.*?)\*\*/g) || []).length,
          italic: (text.match(/\*(.*?)\*/g) || []).length,
          code: (text.match(/`(.*?)`/g) || []).length,
          links: (text.match(/\[(.*?)\]\((.*?)\)/g) || []).length
        }
      };

      // Analyze sentence patterns
      const sentences = text.match(/[^.!?]+[.!?]+/g) || [];

      // Get sentence starters (first 1-3 words)
      const starters = sentences.map(s => {
        const words = s.trim().split(/\s+/).slice(0, 3).join(' ').toLowerCase();
        return words;
      });

      // Get most common starters
      const starterFreq = {};
      starters.forEach(starter => {
        starterFreq[starter] = (starterFreq[starter] || 0) + 1;
      });

      patterns.sentence_starters = Object.entries(starterFreq)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([starter]) => starter);

      // Get sentence enders (last word before punctuation)
      const enders = sentences.map(s => {
        const words = s.trim().split(/\s+/);
        return words[words.length - 1].toLowerCase().replace(/[.,!?;:]/g, '');
      });

      const enderFreq = {};
      enders.forEach(ender => {
        enderFreq[ender] = (enderFreq[ender] || 0) + 1;
      });

      patterns.sentence_enders = Object.entries(enderFreq)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([ender]) => ender);

      // Find common 3-4 word phrases
      const words = text.toLowerCase().split(/\s+/);
      const phraseFreq = {};

      for (let i = 0; i < words.length - 3; i++) {
        const phrase = words.slice(i, i + 3).join(' ');
        if (phrase.length > 10) {
          // Filter short phrases
          phraseFreq[phrase] = (phraseFreq[phrase] || 0) + 1;
        }
      }

      patterns.common_phrases = Object.entries(phraseFreq)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 15)
        .map(([phrase]) => phrase);

      return patterns;
    } catch (error) {
      Logger.error(`Pattern analysis failed: ${error.message}`);
      return {
        sentence_starters: [],
        sentence_enders: [],
        common_phrases: [],
        formatting: { bold: 0, italic: 0, code: 0, links: 0 }
      };
    }
  }

  async createStyleProfile(authorName, analysis) {
    try {
      const profile = {
        author: authorName,
        timestamp: new Date().toISOString(),
        analysis,
        voiceSignature: this.createVoiceSignature(analysis),
        generationGuidelines: this.createGenerationGuidelines(analysis)
      };

      // Save profile
      const profilePath = `./data/profiles/${authorName}_profile.json`;
      await FileSystem.writeJSON(profilePath, profile);

      Logger.success(`Style profile saved: ${profilePath}`);
      return profile;
    } catch (error) {
      Logger.error(`Failed to create style profile: ${error.message}`);
      throw error;
    }
  }

  createVoiceSignature(analysis) {
    const { vocabulary, tone, structure, patterns } = analysis;

    return {
      // Core voice elements
      tone: tone.overallTone,
      pace: structure.avg_sentence_length < 12 ? 'fast' : structure.avg_sentence_length < 20 ? 'medium' : 'slow',
      complexity: structure.sentence_complexity,

      // Linguistic fingerprints
      favorite_words: vocabulary.uniqueWords.slice(0, 10),
      signature_phrases: patterns.common_phrases.slice(0, 5),
      sentence_starters: patterns.sentence_starters.slice(0, 5),

      // Stylistic preferences
      formatting: {
        uses_bold: patterns.formatting.bold > 0,
        uses_italic: patterns.formatting.italic > 0,
        uses_lists: structure.use_of_bullets !== 'never'
      },

      // Content patterns
      narrative_style: structure.narrative_devices.join(', '),
      conclusion_type: structure.conclusion_style,
      hook_style: structure.hook_style
    };
  }

  createGenerationGuidelines(analysis) {
    const { vocabulary, tone, structure, patterns } = analysis;

    return {
      do: [
        `Use words like: ${vocabulary.topWords.slice(0, 5).join(', ')}`,
        `Start sentences with: ${patterns.sentence_starters.slice(0, 3).join(', ')}`,
        `Use ${structure.transitions.slice(0, 3).join(', ')} for transitions`,
        `Keep sentences around ${structure.avg_sentence_length} words`,
        `Use a ${tone.overallTone} tone`
      ],
      dont: [
        `Avoid overly complex sentences`,
        `Don't use words they never use`,
        `Avoid ${tone.overallTone.includes('formal') ? 'casual' : 'overly formal'} language`
      ],
      structure: [
        `Start with a ${structure.hook_style}`,
        `Use ${structure.use_of_bullets} bullet points`,
        `End with a ${structure.conclusion_style}`,
        `Write at grade ${structure.readability_grade} level`
      ]
    };
  }
}

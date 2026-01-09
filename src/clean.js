import { FileSystem, Logger, TextUtils } from './utils.js';
import path from 'path';

export class Cleaner {
  constructor() {
    this.stopWords = new Set([
      'the',
      'be',
      'to',
      'of',
      'and',
      'a',
      'in',
      'that',
      'have',
      'i',
      'it',
      'for',
      'not',
      'on',
      'with',
      'he',
      'as',
      'you',
      'do',
      'at',
      'this',
      'but',
      'his',
      'by',
      'from',
      'they',
      'we',
      'say',
      'her',
      'she',
      'or',
      'an',
      'will',
      'my',
      'one',
      'all',
      'would',
      'there',
      'their',
      'what',
      'so',
      'up',
      'out',
      'if',
      'about',
      'who',
      'get',
      'which',
      'go',
      'me',
      'when',
      'make',
      'can',
      'like',
      'time',
      'no',
      'just',
      'him',
      'know',
      'take',
      'people',
      'into',
      'year',
      'your',
      'good',
      'some',
      'could',
      'them',
      'see',
      'other',
      'than',
      'then',
      'now',
      'look',
      'only',
      'come',
      'its',
      'over',
      'think',
      'also',
      'back',
      'after',
      'use',
      'two',
      'how',
      'our',
      'work',
      'first',
      'well',
      'way',
      'even',
      'new',
      'want',
      'because',
      'any',
      'these',
      'give',
      'day',
      'most',
      'us'
    ]);
  }

  async cleanCorpus(authorName) {
    try {
      Logger.info(`Cleaning corpus for author: ${authorName}`);

      // Get all processed files for this author
      const files = await FileSystem.listFiles('./data/processed', '.txt');
      const authorFiles = files.filter(file => file.startsWith(authorName));

      if (authorFiles.length === 0) {
        throw new Error(`No files found for author: ${authorName}`);
      }

      Logger.info(`Found ${authorFiles.length} files to clean`);

      let combinedText = '';
      let totalWords = 0;

      for (const file of authorFiles) {
        const filePath = path.join('./data/processed', file);
        const content = await FileSystem.readTextFile(filePath);

        // Additional cleaning
        const cleaned = this.advancedClean(content);
        combinedText += cleaned + '\n\n';
        totalWords += TextUtils.countWords(cleaned);
      }

      // Save cleaned corpus
      const corpusPath = path.join('./data/processed', `${authorName}_corpus.txt`);
      await FileSystem.writeTextFile(corpusPath, combinedText);

      // Extract sentences for analysis
      const sentences = this.extractSentences(combinedText);

      // Extract paragraphs
      const paragraphs = combinedText.split(/\n\s*\n/).filter(p => p.trim().length > 0);

      Logger.success(`Cleaned corpus: ${totalWords} words, ${sentences.length} sentences`);

      return {
        text: combinedText,
        sentences,
        paragraphs,
        wordCount: totalWords,
        sentenceCount: sentences.length
      };
    } catch (error) {
      Logger.error(`Failed to clean corpus: ${error.message}`);
      throw error;
    }
  }

  advancedClean(text) {
    return (
      text
        // Remove excessive whitespace
        .replace(/\s+/g, ' ')
        // Remove standalone numbers
        .replace(/\b\d+\b/g, '')
        // Remove special characters but keep punctuation
        .replace(/[^\w\s.,!?;:'"-]/g, '')
        // Fix multiple punctuation
        .replace(/[.!?]{2,}/g, '.')
        // Trim
        .trim()
    );
  }

  extractSentences(text) {
    const sentences = text.match(/[^.!?]+[.!?]+/g) || [];
    return sentences
      .map(s => s.trim())
      .filter(s => s.length > 10 && s.length < 200)
      .filter(s => {
        const words = s.toLowerCase().split(/\s+/);
        const stopWordCount = words.filter(w => this.stopWords.has(w)).length;
        return stopWordCount < words.length * 0.6; // Filter out mostly stop words
      });
  }

  removeStopWords(text) {
    const words = text.split(/\s+/);
    return words.filter(word => !this.stopWords.has(word.toLowerCase())).join(' ');
  }
}

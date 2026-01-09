import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import chalk from 'chalk';
import { CONFIG } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class Logger {
  static info(message) {
    console.log(chalk.blue('ℹ') + ' ' + message);
  }

  static success(message) {
    console.log(chalk.green('✓') + ' ' + message);
  }

  static error(message) {
    console.log(chalk.red('✗') + ' ' + message);
  }

  static warning(message) {
    console.log(chalk.yellow('⚠') + ' ' + message);
  }

  static step(step, total, message) {
    console.log(chalk.cyan(`[${step}/${total}]`) + ' ' + message);
  }
}

export class FileSystem {
  static async ensureDir(dirPath) {
    try {
      await fs.mkdir(dirPath, { recursive: true });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }

  static async readTextFile(filePath) {
    try {
      const content = await fs.readFile(filePath, 'utf-8');
      return content;
    } catch (error) {
      throw new Error(`Cannot read file ${filePath}: ${error.message}`);
    }
  }

  static async writeTextFile(filePath, content) {
    await this.ensureDir(path.dirname(filePath));
    await fs.writeFile(filePath, content, 'utf-8');
  }

  static async readJSON(filePath) {
    const content = await this.readTextFile(filePath);
    return JSON.parse(content);
  }

  static async writeJSON(filePath, data) {
    const content = JSON.stringify(data, null, 2);
    await this.writeTextFile(filePath, content);
  }

  static async listFiles(dirPath, extension = null) {
    await this.ensureDir(dirPath);
    const files = await fs.readdir(dirPath);

    if (extension) {
      return files.filter(file => file.endsWith(extension));
    }

    return files;
  }

  static async getFileStats(filePath) {
    try {
      const stats = await fs.stat(filePath);
      return {
        size: stats.size,
        createdAt: stats.birthtime,
        modifiedAt: stats.mtime
      };
    } catch (error) {
      return null;
    }
  }
}

export class TextUtils {
  static cleanText(text) {
    return text
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/Subscribe to.*?\n/gi, '')
      .replace(/Follow me on.*?\n/gi, '')
      .replace(/Read more:.*?\n/gi, '')
      .replace(/Published on.*?\n/gi, '')
      .replace(/Photo by.*?\n/gi, '')
      .replace(/Credit:.*?\n/gi, '')
      .replace(/#\w+/g, '') // Remove hashtags
      .replace(/@\w+/g, '') // Remove mentions
      .replace(/https?:\/\/\S+/g, '') // Remove URLs
      .trim();
  }

  static splitIntoChunks(text, chunkSize = CONFIG.CHUNK_SIZE) {
    const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];
    const chunks = [];
    let currentChunk = '';

    for (const sentence of sentences) {
      if ((currentChunk + sentence).length > chunkSize && currentChunk.length > 0) {
        chunks.push(currentChunk.trim());
        currentChunk = sentence;
      } else {
        currentChunk += sentence;
      }
    }

    if (currentChunk.trim().length > 0) {
      chunks.push(currentChunk.trim());
    }

    return chunks;
  }

  static countWords(text) {
    return text.split(/\s+/).length;
  }

  static getReadability(text) {
    const words = this.countWords(text);
    const sentences = (text.match(/[.!?]+/g) || []).length || 1;
    const avgSentenceLength = words / sentences;

    // Simple readability score (lower = easier to read)
    return {
      words,
      sentences,
      avgSentenceLength,
      gradeLevel: Math.min(20, Math.max(1, Math.round(avgSentenceLength / 1.5)))
    };
  }
}

export class Validation {
  static validateAPIKey() {
    if (!CONFIG.OPENAI_API_KEY || CONFIG.OPENAI_API_KEY === 'your_openai_api_key_here') {
      throw new Error(
        'OpenAI API key not found. Please set OPENAI_API_KEY in .env file.\n' + 'Get your key from: https://platform.openai.com/api-keys'
      );
    }
  }

  static validateText(text, minLength = CONFIG.MIN_TEXT_LENGTH) {
    const cleaned = text.trim();

    if (cleaned.length < minLength) {
      throw new Error(`Text too short. Minimum ${minLength} characters required.`);
    }

    return cleaned;
  }
}

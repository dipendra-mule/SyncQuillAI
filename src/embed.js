import { FileSystem, Logger } from './utils.js';
import OpenAI from 'openai';
import { CONFIG, OPENAI_CONFIG } from './config.js';
import path from 'path';

const openai = new OpenAI(OPENAI_CONFIG);

export class EmbeddingManager {
  constructor() {
    this.embeddingsCache = new Map();
  }

  async createEmbedding(text, id = null) {
    try {
      Logger.info(`Creating embedding${id ? ` for ${id}` : ''}...`);

      const response = await openai.embeddings.create({
        model: CONFIG.EMBEDDING_MODEL,
        input: text,
        encoding_format: 'float'
      });

      const embedding = response.data[0].embedding;

      if (id) {
        // Save embedding
        const embeddingPath = path.join('./data/embeddings', `${id}.json`);
        await FileSystem.writeJSON(embeddingPath, {
          id,
          embedding,
          text: text.substring(0, 200) + '...',
          createdAt: new Date().toISOString(),
          model: CONFIG.EMBEDDING_MODEL,
          dimensions: embedding.length
        });

        // Cache it
        this.embeddingsCache.set(id, embedding);
      }

      return embedding;
    } catch (error) {
      Logger.error(`Failed to create embedding: ${error.message}`);
      throw error;
    }
  }

  async createCorpusEmbeddings(authorName) {
    try {
      Logger.info(`Creating embeddings for ${authorName}'s corpus`);

      // Get processed files
      const files = await FileSystem.listFiles('./data/processed', '.txt');
      const authorFiles = files.filter(file => file.startsWith(authorName) && !file.endsWith('_corpus.txt'));

      if (authorFiles.length === 0) {
        throw new Error(`No files found for author: ${authorName}`);
      }

      Logger.info(`Creating embeddings for ${authorFiles.length} files`);

      const embeddings = [];

      for (const file of authorFiles) {
        const filePath = path.join('./data/processed', file);
        const content = await FileSystem.readTextFile(filePath);

        // Skip very short content
        if (content.length < 50) {
          Logger.warning(`Skipping ${file}: too short`);
          continue;
        }

        // Create embedding
        const embedding = await this.createEmbedding(content, file.replace('.txt', ''));

        embeddings.push({
          id: file.replace('.txt', ''),
          embedding,
          contentPreview: content.substring(0, 100)
        });

        // Add small delay to avoid rate limits
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      // Create embedding index
      await this.createEmbeddingIndex(authorName, embeddings);

      Logger.success(`Created ${embeddings.length} embeddings`);
      return embeddings;
    } catch (error) {
      Logger.error(`Failed to create corpus embeddings: ${error.message}`);
      throw error;
    }
  }

  async createEmbeddingIndex(authorName, embeddings) {
    try {
      const index = {
        author: authorName,
        createdAt: new Date().toISOString(),
        total: embeddings.length,
        embeddings: embeddings.map(e => ({
          id: e.id,
          dimensions: e.embedding.length,
          preview: e.contentPreview
        })),
        metadata: {
          model: CONFIG.EMBEDDING_MODEL,
          dimensions: embeddings[0]?.embedding?.length || 0
        }
      };

      const indexPath = path.join('./data/embeddings', `${authorName}_index.json`);
      await FileSystem.writeJSON(indexPath, index);

      return index;
    } catch (error) {
      Logger.error(`Failed to create embedding index: ${error.message}`);
      throw error;
    }
  }

  async loadEmbedding(id) {
    try {
      // Check cache first
      if (this.embeddingsCache.has(id)) {
        return this.embeddingsCache.get(id);
      }

      // Load from file
      const embeddingPath = path.join('./data/embeddings', `${id}.json`);
      const data = await FileSystem.readJSON(embeddingPath);

      // Cache it
      this.embeddingsCache.set(id, data.embedding);

      return data.embedding;
    } catch (error) {
      Logger.error(`Failed to load embedding ${id}: ${error.message}`);
      return null;
    }
  }

  async loadAllEmbeddings(authorName) {
    try {
      // Load index
      const indexPath = path.join('./data/embeddings', `${authorName}_index.json`);
      const index = await FileSystem.readJSON(indexPath);

      // Load all embeddings
      const embeddings = [];

      for (const embInfo of index.embeddings) {
        const embedding = await this.loadEmbedding(embInfo.id);
        if (embedding) {
          embeddings.push({
            id: embInfo.id,
            embedding,
            preview: embInfo.preview
          });
        }
      }

      return embeddings;
    } catch (error) {
      Logger.error(`Failed to load embeddings: ${error.message}`);
      return [];
    }
  }

  cosineSimilarity(a, b) {
    if (a.length !== b.length) {
      throw new Error('Vectors must have same dimensions');
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    normA = Math.sqrt(normA);
    normB = Math.sqrt(normB);

    if (normA === 0 || normB === 0) return 0;

    return dotProduct / (normA * normB);
  }
}

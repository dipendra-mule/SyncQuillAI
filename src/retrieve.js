import { FileSystem, Logger } from './utils.js';
import { EmbeddingManager } from './embed.js';
import path from 'path';

export class Retriever {
  constructor() {
    this.embeddingManager = new EmbeddingManager();
  }

  async findSimilarContent(authorName, query, topK = CONFIG.MAX_EXAMPLES) {
    try {
      Logger.info(`Finding similar content for query: "${query.substring(0, 50)}..."`);

      // Create embedding for query
      const queryEmbedding = await this.embeddingManager.createEmbedding(query);

      // Load all embeddings for author
      const embeddings = await this.embeddingManager.loadAllEmbeddings(authorName);

      if (embeddings.length === 0) {
        throw new Error(`No embeddings found for author: ${authorName}`);
      }

      // Calculate similarities
      const similarities = embeddings.map(emb => ({
        id: emb.id,
        similarity: this.embeddingManager.cosineSimilarity(queryEmbedding, emb.embedding),
        preview: emb.preview
      }));

      // Sort by similarity
      similarities.sort((a, b) => b.similarity - a.similarity);

      // Filter by threshold
      const filtered = similarities.filter(s => s.similarity >= CONFIG.SIMILARITY_THRESHOLD);

      // Get top K
      const topResults = filtered.slice(0, topK);

      // If not enough above threshold, get the top ones anyway
      if (topResults.length < Math.min(2, topK)) {
        Logger.warning(`Few results above threshold, using top ${topK} overall`);
        return similarities.slice(0, topK);
      }

      Logger.success(`Found ${topResults.length} similar content pieces`);

      // Load full content for top results
      const resultsWithContent = await Promise.all(
        topResults.map(async result => {
          const contentPath = path.join('./data/processed', `${result.id}.txt`);
          const content = await FileSystem.readTextFile(contentPath);

          return {
            ...result,
            content,
            wordCount: content.split(/\s+/).length
          };
        })
      );

      return resultsWithContent;
    } catch (error) {
      Logger.error(`Failed to find similar content: ${error.message}`);
      throw error;
    }
  }

  async findSimilarByEmbedding(authorName, embedding, topK = CONFIG.MAX_EXAMPLES) {
    try {
      // Load all embeddings for author
      const embeddings = await this.embeddingManager.loadAllEmbeddings(authorName);

      if (embeddings.length === 0) {
        throw new Error(`No embeddings found for author: ${authorName}`);
      }

      // Calculate similarities
      const similarities = embeddings.map(emb => ({
        id: emb.id,
        similarity: this.embeddingManager.cosineSimilarity(embedding, emb.embedding),
        preview: emb.preview
      }));

      // Sort by similarity
      similarities.sort((a, b) => b.similarity - a.similarity);

      // Get top K
      const topResults = similarities.slice(0, topK);

      // Load full content for top results
      const resultsWithContent = await Promise.all(
        topResults.map(async result => {
          const contentPath = path.join('./data/processed', `${result.id}.txt`);
          const content = await FileSystem.readTextFile(contentPath);

          return {
            ...result,
            content,
            wordCount: content.split(/\s+/).length
          };
        })
      );

      return resultsWithContent;
    } catch (error) {
      Logger.error(`Failed to find similar by embedding: ${error.message}`);
      throw error;
    }
  }

  async getMostRepresentative(authorName, count = 5) {
    try {
      Logger.info(`Finding most representative content for ${authorName}`);

      // Load all embeddings for author
      const embeddings = await this.embeddingManager.loadAllEmbeddings(authorName);

      if (embeddings.length === 0) {
        throw new Error(`No embeddings found for author: ${authorName}`);
      }

      // Calculate centroid (average embedding)
      const dimensions = embeddings[0].embedding.length;
      const centroid = new Array(dimensions).fill(0);

      embeddings.forEach(emb => {
        for (let i = 0; i < dimensions; i++) {
          centroid[i] += emb.embedding[i];
        }
      });

      for (let i = 0; i < dimensions; i++) {
        centroid[i] /= embeddings.length;
      }

      // Find closest to centroid (most representative)
      const similarities = embeddings.map(emb => ({
        id: emb.id,
        similarity: this.embeddingManager.cosineSimilarity(centroid, emb.embedding),
        preview: emb.preview
      }));

      // Sort by similarity (closest to centroid first)
      similarities.sort((a, b) => b.similarity - a.similarity);

      // Get top results
      const topResults = similarities.slice(0, count);

      // Load full content
      const resultsWithContent = await Promise.all(
        topResults.map(async result => {
          const contentPath = path.join('./data/processed', `${result.id}.txt`);
          const content = await FileSystem.readTextFile(contentPath);

          return {
            ...result,
            content,
            wordCount: content.split(/\s+/).length
          };
        })
      );

      Logger.success(`Found ${resultsWithContent.length} representative pieces`);
      return resultsWithContent;
    } catch (error) {
      Logger.error(`Failed to find representative content: ${error.message}`);
      throw error;
    }
  }
}

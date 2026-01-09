import { FileSystem, Logger, TextUtils } from './utils.js';
import path from 'path';
import fs from 'fs/promises';

export class Ingestor {
  constructor() {
    this.fileCounter = 0;
  }

  async ingestFile(filePath, authorName = 'unknown') {
    try {
      Logger.info(`Ingesting file: ${path.basename(filePath)}`);

      // Read file
      const content = await FileSystem.readTextFile(filePath);

      // Clean content
      const cleaned = TextUtils.cleanText(content);

      // Validate
      if (TextUtils.countWords(cleaned) < 50) {
        Logger.warning(`File has only ${TextUtils.countWords(cleaned)} words. May not be enough for analysis.`);
      }

      // Generate unique ID
      const timestamp = Date.now();
      const fileId = `${authorName}_${timestamp}_${this.fileCounter}`;
      this.fileCounter++;

      // Save raw file
      const rawFileName = `${fileId}.txt`;
      const rawFilePath = path.join(process.cwd(), 'data', 'raw', rawFileName);
      await FileSystem.writeTextFile(rawFilePath, content);

      // Save processed file
      const processedFileName = `${fileId}.txt`;
      const processedFilePath = path.join(process.cwd(), 'data', 'processed', processedFileName);
      await FileSystem.writeTextFile(processedFilePath, cleaned);

      // Save metadata
      const metadata = {
        id: fileId,
        author: authorName,
        originalFile: path.basename(filePath),
        ingestedAt: new Date().toISOString(),
        wordCount: TextUtils.countWords(cleaned),
        charCount: cleaned.length,
        readability: TextUtils.getReadability(cleaned)
      };

      const metadataPath = path.join(process.cwd(), 'data', 'processed', `${fileId}_meta.json`);
      await FileSystem.writeJSON(metadataPath, metadata);

      Logger.success(`Successfully ingested: ${fileId} (${metadata.wordCount} words)`);

      return {
        id: fileId,
        content: cleaned,
        metadata
      };
    } catch (error) {
      Logger.error(`Failed to ingest file: ${error.message}`);
      throw error;
    }
  }

  async ingestDirectory(dirPath, authorName = 'unknown') {
    try {
      Logger.info(`Ingesting directory: ${dirPath}`);

      const files = await FileSystem.listFiles(dirPath);
      const textFiles = files.filter(file => ['.txt', '.md', '.json', '.csv'].some(ext => file.endsWith(ext)));

      if (textFiles.length === 0) {
        throw new Error(`No text files found in directory: ${dirPath}`);
      }

      Logger.info(`Found ${textFiles.length} text files`);

      const results = [];
      for (const file of textFiles) {
        const filePath = path.join(dirPath, file);
        try {
          const result = await this.ingestFile(filePath, authorName);
          results.push(result);
        } catch (error) {
          Logger.warning(`Skipping ${file}: ${error.message}`);
        }
      }

      Logger.success(`Successfully ingested ${results.length} files`);
      return results;
    } catch (error) {
      Logger.error(`Failed to ingest directory: ${error.message}`);
      throw error;
    }
  }

  async ingestText(text, authorName = 'unknown', sourceName = 'manual') {
    try {
      Logger.info(`Ingesting text (${TextUtils.countWords(text)} words)`);

      const cleaned = TextUtils.cleanText(text);
      const timestamp = Date.now();
      const fileId = `${authorName}_${sourceName}_${timestamp}`;

      // Save processed file
      const processedFilePath = path.join(process.cwd(), 'data', 'processed', `${fileId}.txt`);
      await FileSystem.writeTextFile(processedFilePath, cleaned);

      // Save metadata
      const metadata = {
        id: fileId,
        author: authorName,
        source: sourceName,
        ingestedAt: new Date().toISOString(),
        wordCount: TextUtils.countWords(cleaned),
        charCount: cleaned.length,
        readability: TextUtils.getReadability(cleaned)
      };

      const metadataPath = path.join(process.cwd(), 'data', 'processed', `${fileId}_meta.json`);
      await FileSystem.writeJSON(metadataPath, metadata);

      Logger.success(`Successfully ingested text as: ${fileId}`);

      return {
        id: fileId,
        content: cleaned,
        metadata
      };
    } catch (error) {
      Logger.error(`Failed to ingest text: ${error.message}`);
      throw error;
    }
  }
}

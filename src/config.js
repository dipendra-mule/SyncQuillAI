import 'dotenv/config';

export const CONFIG = {
  // OpenAI
  OPENAI_API_KEY: process.env.OPENAI_API_KEY,
  EMBEDDING_MODEL: process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-large',
  CHAT_MODEL: process.env.OPENAI_CHAT_MODEL || 'gpt-4.1',
  CHAT_MODEL_LITE: process.env.OPENAI_CHAT_MODEL_LITE || 'gpt-4.1-mini',

  // Paths
  DATA_DIR: './data',
  RAW_DIR: './data/raw',
  PROCESSED_DIR: './data/processed',
  EMBEDDINGS_DIR: './data/embeddings',
  PROFILES_DIR: './data/profiles',
  OUTPUTS_DIR: './outputs',

  // Settings
  SIMILARITY_THRESHOLD: parseFloat(process.env.SIMILARITY_THRESHOLD) || 0.7,
  MAX_TOKENS: parseInt(process.env.MAX_TOKENS) || 2000,
  TEMPERATURE: parseFloat(process.env.TEMPERATURE) || 0.7,

  // Analysis
  VOCAB_SIZE: 40,
  TOP_SENTENCES: 10,
  MIN_TEXT_LENGTH: 100,

  // Generation
  MAX_EXAMPLES: 3,
  CHUNK_SIZE: 1000
};

export const OPENAI_CONFIG = {
  apiKey: process.env.OPENAI_API_KEY
};

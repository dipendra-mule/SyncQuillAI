#!/usr/bin/env node

import { program } from 'commander';
import chalk from 'chalk';
import boxen from 'boxen';
import figlet from 'figlet';
import ora from 'ora';
import inquirer from 'inquirer';

import { Validation, Logger, FileSystem } from './utils.js';
import { CONFIG } from './config.js';

// Import modules
import { Ingestor } from './ingest.js';
import { Cleaner } from './clean.js';
import { StyleAnalyzer } from './analyze.js';
import { EmbeddingManager } from './embed.js';
import { Retriever } from './retrieve.js';
import { ContentGenerator } from './generate.js';

// Initialize components
const ingestor = new Ingestor();
const cleaner = new Cleaner();
const analyzer = new StyleAnalyzer();
const embeddingManager = new EmbeddingManager();
const retriever = new Retriever();
const generator = new ContentGenerator();

// ASCII Art Banner
function showBanner() {
  console.log(
    chalk.blue(
      figlet.textSync('Author Voice AI', {
        font: 'Small',
        horizontalLayout: 'default',
        verticalLayout: 'default'
      })
    )
  );

  console.log(
    boxen(chalk.blue('AI-Powered Author Voice Replication System') + '\n' + chalk.gray("Replicate any author's voice with AI"), {
      padding: 1,
      margin: 1,
      borderStyle: 'round',
      borderColor: 'blue'
    })
  );
}

// Main CLI Program
program.name('author-voice').description('AI-powered author voice replication tool').version('1.0.0');

// Setup command
program
  .command('setup')
  .description('Setup the application with required directories')
  .action(async () => {
    showBanner();

    const spinner = ora('Setting up application...').start();

    try {
      // Validate API key
      Validation.validateAPIKey();

      // Create directories
      const dirs = [CONFIG.DATA_DIR, CONFIG.RAW_DIR, CONFIG.PROCESSED_DIR, CONFIG.EMBEDDINGS_DIR, CONFIG.PROFILES_DIR, CONFIG.OUTPUTS_DIR];

      for (const dir of dirs) {
        await FileSystem.ensureDir(dir);
      }

      spinner.succeed('Setup complete!');

      console.log(chalk.green('\nDirectories created:'));
      dirs.forEach(dir => console.log(`  📁 ${dir}`));

      console.log(chalk.yellow('\nNext steps:'));
      console.log('  1. Add text files to ./data/raw/');
      console.log('  2. Run: author-voice analyze <author-name>');
      console.log('  3. Run: author-voice generate <author-name> "<topic>"');
    } catch (error) {
      spinner.fail(`Setup failed: ${error.message}`);
      process.exit(1);
    }
  });

// Ingest command
program
  .command('ingest')
  .description('Ingest text files for an author')
  .argument('<author>', 'Author name')
  .argument('[path]', 'Path to file or directory')
  .option('-t, --text <text>', 'Direct text input')
  .action(async (author, path, options) => {
    showBanner();

    try {
      Validation.validateAPIKey();

      if (options.text) {
        // Ingest direct text
        const result = await ingestor.ingestText(options.text, author, 'cli');
        Logger.success(`Ingested ${result.metadata.wordCount} words`);
      } else if (path) {
        // Check if path is file or directory
        const stats = await FileSystem.getFileStats(path);

        if (stats) {
          if (stats.size > 0 && path.includes('.')) {
            // Single file
            const result = await ingestor.ingestFile(path, author);
            Logger.success(`Ingested file: ${result.metadata.wordCount} words`);
          } else {
            // Directory
            const results = await ingestor.ingestDirectory(path, author);
            Logger.success(`Ingested ${results.length} files`);
          }
        } else {
          Logger.error(`Path not found: ${path}`);
        }
      } else {
        // Interactive mode
        const answers = await inquirer.prompt([
          {
            type: 'list',
            name: 'source',
            message: 'How would you like to provide text?',
            choices: [
              { name: 'Paste text directly', value: 'paste' },
              { name: 'Provide file path', value: 'file' },
              { name: 'Provide directory path', value: 'directory' }
            ]
          },
          {
            type: 'input',
            name: 'input',
            message: 'Enter text/path:',
            when: answers => answers.source !== 'cancel'
          }
        ]);

        if (answers.source === 'paste') {
          const result = await ingestor.ingestText(answers.input, author, 'cli');
          Logger.success(`Ingested ${result.metadata.wordCount} words`);
        } else if (answers.source === 'file') {
          const result = await ingestor.ingestFile(answers.input, author);
          Logger.success(`Ingested file: ${result.metadata.wordCount} words`);
        } else if (answers.source === 'directory') {
          const results = await ingestor.ingestDirectory(answers.input, author);
          Logger.success(`Ingested ${results.length} files`);
        }
      }
    } catch (error) {
      Logger.error(`Ingestion failed: ${error.message}`);
      process.exit(1);
    }
  });

// Analyze command
program
  .command('analyze')
  .description("Analyze an author's writing style")
  .argument('<author>', 'Author name')
  .option('-f, --force', 'Force re-analysis')
  .action(async (author, options) => {
    showBanner();

    const spinner = ora(`Analyzing ${author}'s writing style...`).start();

    try {
      Validation.validateAPIKey();

      // Check if profile already exists
      const profilePath = `./data/profiles/${author}_profile.json`;
      const profileExists = await FileSystem.getFileStats(profilePath);

      if (profileExists && !options.force) {
        spinner.warn(`Profile already exists for ${author}`);

        const answers = await inquirer.prompt([
          {
            type: 'confirm',
            name: 'reanalyze',
            message: 'Re-analyze and overwrite existing profile?',
            default: false
          }
        ]);

        if (!answers.reanalyze) {
          spinner.info('Using existing profile');
          const profile = await FileSystem.readJSON(profilePath);
          console.log(chalk.cyan('\nVoice Signature:'));
          console.log(JSON.stringify(profile.voiceSignature, null, 2));
          return;
        }
      }

      // Clean corpus first
      spinner.text = 'Cleaning corpus...';
      await cleaner.cleanCorpus(author);

      // Analyze style
      spinner.text = 'Analyzing writing style...';
      const profile = await analyzer.analyzeAuthor(author);

      // Create embeddings
      spinner.text = 'Creating embeddings...';
      await embeddingManager.createCorpusEmbeddings(author);

      spinner.succeed(`Analysis complete for ${author}!`);

      // Display results
      console.log(chalk.cyan('\n📊 ANALYSIS RESULTS:'));
      console.log(chalk.green('├── Voice Signature:'));
      console.log(`│   Tone: ${profile.voiceSignature.tone}`);
      console.log(`│   Pace: ${profile.voiceSignature.pace}`);
      console.log(`│   Favorite words: ${profile.voiceSignature.favorite_words.slice(0, 5).join(', ')}`);

      console.log(chalk.green('├── Style Metrics:'));
      console.log(`│   Sentence length: ${profile.analysis.structure.avg_sentence_length} words`);
      console.log(`│   Readability: Grade ${profile.analysis.structure.readability_grade}`);
      console.log(`│   Vocabulary diversity: ${(profile.analysis.vocabulary.lexicalDiversity * 100).toFixed(1)}%`);

      console.log(chalk.green('└── Generation Ready:'));
      console.log(`    Profile saved to: ./data/profiles/${author}_profile.json`);
    } catch (error) {
      spinner.fail(`Analysis failed: ${error.message}`);
      process.exit(1);
    }
  });

// Generate command
program
  .command('generate')
  .description("Generate content in an author's voice")
  .argument('<author>', 'Author name')
  .argument('[topic]', 'Topic to write about')
  .option('-l, --length <length>', 'Content length (short/medium/long)', 'medium')
  .option('-t, --tone <tone>', 'Tone (default/formal/casual/creative)', 'default')
  .option('-s, --style <style>', 'Content style (article/blog/email/tweet)', 'article')
  .option('--temp <temp>', 'Temperature (0-1)', parseFloat)
  .option('--batch <file>', 'Batch generate from file (JSON array of topics)')
  .action(async (author, topic, options) => {
    showBanner();

    try {
      Validation.validateAPIKey();

      // Check if author profile exists
      const profilePath = `./data/profiles/${author}_profile.json`;
      const profileExists = await FileSystem.getFileStats(profilePath);

      if (!profileExists) {
        Logger.error(`No profile found for ${author}. Run 'author-voice analyze ${author}' first.`);
        process.exit(1);
      }

      let topics = [];

      if (options.batch) {
        // Batch generation from file
        const batchTopics = await FileSystem.readJSON(options.batch);
        if (!Array.isArray(batchTopics)) {
          throw new Error('Batch file must contain a JSON array of topics');
        }
        topics = batchTopics;
      } else if (!topic) {
        // Interactive topic input
        const answers = await inquirer.prompt([
          {
            type: 'input',
            name: 'topic',
            message: 'What should I write about?',
            validate: input => input.length > 5 || 'Please enter a topic (min 5 chars)'
          },
          {
            type: 'confirm',
            name: 'batch',
            message: 'Would you like to enter more topics?',
            default: false
          }
        ]);

        topics = [answers.topic];

        if (answers.batch) {
          let moreTopics = true;
          while (moreTopics) {
            const more = await inquirer.prompt([
              {
                type: 'input',
                name: 'topic',
                message: 'Next topic (or press Enter to finish):'
              }
            ]);

            if (more.topic.trim()) {
              topics.push(more.topic);
            } else {
              moreTopics = false;
            }
          }
        }
      } else {
        topics = [topic];
      }

      // Generation options
      const genOptions = {
        tone: options.tone,
        length: options.length,
        style: options.style,
        temperature: options.temp || CONFIG.TEMPERATURE
      };

      if (topics.length === 1) {
        // Single generation
        const spinner = ora(`Generating content for ${author}...`).start();

        try {
          const result = await generator.generateContent(author, topics[0], genOptions);
          spinner.succeed('Generation complete!');

          // Display result
          console.log(chalk.cyan('\n📝 GENERATED CONTENT:'));
          console.log(chalk.green('├── Topic: ') + topics[0]);
          console.log(chalk.green('├── Voice Match: ') + `${result.voiceMatch.score}% (${result.voiceMatch.grade})`);
          console.log(chalk.green('├── Word Count: ') + result.metadata.wordCount);
          console.log(chalk.green('└── Saved to: ') + `./outputs/${result.id}.txt\n`);

          console.log(chalk.yellow('CONTENT PREVIEW:'));
          console.log('─'.repeat(50));
          console.log(result.content.substring(0, 500) + '...\n');
          console.log('─'.repeat(50));

          // Show feedback
          if (result.voiceMatch.feedback.length > 0) {
            console.log(chalk.blue('\n💡 FEEDBACK:'));
            result.voiceMatch.feedback.forEach(f => console.log(`  • ${f}`));
          }
        } catch (error) {
          spinner.fail(`Generation failed: ${error.message}`);
        }
      } else {
        // Batch generation
        const spinner = ora(`Batch generating ${topics.length} topics...`).start();

        try {
          const results = await generator.batchGenerate(author, topics, genOptions);
          spinner.succeed(`Batch generation complete!`);

          // Summary
          const successful = results.filter(r => !r.error).length;
          const avgScore = results.filter(r => r.voiceMatch).reduce((sum, r) => sum + r.voiceMatch.score, 0) / successful;

          console.log(chalk.cyan('\n📊 BATCH RESULTS:'));
          console.log(chalk.green(`├── Successful: ${successful}/${topics.length}`));
          console.log(chalk.green(`├── Average Voice Match: ${avgScore.toFixed(1)}%`));
          console.log(chalk.green(`└── Saved to: ./outputs/`));

          // Show individual results
          console.log(chalk.yellow('\n📋 INDIVIDUAL RESULTS:'));
          results.forEach((result, i) => {
            if (result.error) {
              console.log(chalk.red(`  ${i + 1}. ❌ "${topics[i].substring(0, 30)}..." - ${result.error}`));
            } else {
              console.log(chalk.green(`  ${i + 1}. ✓ "${topics[i].substring(0, 30)}..." - ${result.voiceMatch.score}% match`));
            }
          });
        } catch (error) {
          spinner.fail(`Batch generation failed: ${error.message}`);
        }
      }
    } catch (error) {
      Logger.error(`Generation failed: ${error.message}`);
      process.exit(1);
    }
  });

// Profile command
program
  .command('profile')
  .description("View an author's style profile")
  .argument('<author>', 'Author name')
  .action(async author => {
    showBanner();

    try {
      const profilePath = `./data/profiles/${author}_profile.json`;
      const profile = await FileSystem.readJSON(profilePath);

      console.log(chalk.cyan(`\n👤 AUTHOR PROFILE: ${author}`));
      console.log(chalk.gray(`Analyzed: ${new Date(profile.timestamp).toLocaleString()}\n`));

      // Voice Signature
      console.log(chalk.yellow('🎤 VOICE SIGNATURE'));
      console.log(chalk.white('─'.repeat(50)));
      console.log(chalk.green('Tone: ') + profile.voiceSignature.tone);
      console.log(chalk.green('Pace: ') + profile.voiceSignature.pace);
      console.log(chalk.green('Complexity: ') + profile.voiceSignature.complexity);
      console.log(chalk.green('Favorite Words: ') + profile.voiceSignature.favorite_words.join(', '));
      console.log(chalk.green('Signature Phrases: ') + profile.voiceSignature.signature_phrases.join(', '));

      // Statistics
      console.log(chalk.yellow('\n📊 STATISTICS'));
      console.log(chalk.white('─'.repeat(50)));
      const vocab = profile.analysis.vocabulary;
      const structure = profile.analysis.structure;

      console.log(chalk.green('Vocabulary Size: ') + vocab.wordCount + ' words');
      console.log(chalk.green('Unique Words: ') + vocab.uniqueWordCount);
      console.log(chalk.green('Lexical Diversity: ') + (vocab.lexicalDiversity * 100).toFixed(1) + '%');
      console.log(chalk.green('Avg Sentence Length: ') + structure.avg_sentence_length + ' words');
      console.log(chalk.green('Readability Grade: ') + structure.readability_grade);

      // Writing Guidelines
      console.log(chalk.yellow('\n✍️  WRITING GUIDELINES'));
      console.log(chalk.white('─'.repeat(50)));

      console.log(chalk.green('DO:'));
      profile.generationGuidelines.do.forEach(g => console.log(chalk.gray('  • ') + g));

      console.log(chalk.green("\nDON'T:"));
      profile.generationGuidelines.dont.forEach(g => console.log(chalk.gray('  • ') + g));

      console.log(chalk.green('\nSTRUCTURE:'));
      profile.generationGuidelines.structure.forEach(g => console.log(chalk.gray('  • ') + g));
    } catch (error) {
      Logger.error(`Profile not found: ${error.message}`);
      console.log(chalk.yellow(`\nTry running: author-voice analyze ${author}`));
    }
  });

// List command
program
  .command('list')
  .description('List all analyzed authors')
  .action(async () => {
    showBanner();

    try {
      const files = await FileSystem.listFiles('./data/profiles', '.json');
      const authors = files.map(f => f.replace('_profile.json', ''));

      if (authors.length === 0) {
        console.log(chalk.yellow('No authors analyzed yet.'));
        console.log(chalk.gray('Use: author-voice analyze <author-name>'));
        return;
      }

      console.log(chalk.cyan('\n📚 ANALYZED AUTHORS:\n'));

      for (const author of authors) {
        try {
          const profilePath = `./data/profiles/${author}_profile.json`;
          const profile = await FileSystem.readJSON(profilePath);
          const date = new Date(profile.timestamp).toLocaleDateString();

          console.log(chalk.green(`  ${author}`));
          console.log(chalk.gray(`    Voice: ${profile.voiceSignature.tone}, ${profile.voiceSignature.pace} pace`));
          console.log(chalk.gray(`    Analyzed: ${date}, ${profile.analysis.vocabulary.wordCount.toLocaleString()} words`));
          console.log();
        } catch (error) {
          console.log(chalk.red(`  ${author} (error loading)`));
        }
      }
    } catch (error) {
      Logger.error(`Failed to list authors: ${error.message}`);
    }
  });

// Examples command
program
  .command('examples')
  .description('Show example commands')
  .action(() => {
    showBanner();

    console.log(chalk.cyan('\n🚀 EXAMPLE COMMANDS:\n'));

    console.log(chalk.green('Setup:'));
    console.log(chalk.gray('  author-voice setup'));

    console.log(chalk.green('\nIngest text:'));
    console.log(chalk.gray('  author-voice ingest john_doe ./path/to/file.txt'));
    console.log(chalk.gray('  author-voice ingest jane_smith --text "Paste text here..."'));

    console.log(chalk.green('\nAnalyze author:'));
    console.log(chalk.gray('  author-voice analyze john_doe'));

    console.log(chalk.green('\nGenerate content:'));
    console.log(chalk.gray('  author-voice generate john_doe "The future of AI"'));
    console.log(chalk.gray('  author-voice generate john_doe --length long --tone formal'));

    console.log(chalk.green('\nBatch generate:'));
    console.log(chalk.gray('  author-voice generate john_doe --batch topics.json'));

    console.log(chalk.green('\nView profile:'));
    console.log(chalk.gray('  author-voice profile john_doe'));

    console.log(chalk.green('\nList authors:'));
    console.log(chalk.gray('  author-voice list'));

    console.log(chalk.yellow('\n💡 TIP: Run without arguments for interactive mode!'));
  });

// Interactive mode
program
  .command('interactive')
  .description('Start interactive mode')
  .action(async () => {
    showBanner();

    console.log(chalk.cyan('\n🎮 INTERACTIVE MODE\n'));

    try {
      Validation.validateAPIKey();

      const answers = await inquirer.prompt([
        {
          type: 'list',
          name: 'action',
          message: 'What would you like to do?',
          choices: [
            { name: '📥 Ingest new text', value: 'ingest' },
            { name: '🔍 Analyze author style', value: 'analyze' },
            { name: '✍️  Generate content', value: 'generate' },
            { name: '👤 View author profile', value: 'profile' },
            { name: '📚 List all authors', value: 'list' },
            { name: '🚪 Exit', value: 'exit' }
          ]
        }
      ]);

      switch (answers.action) {
        case 'ingest':
          const ingestAnswers = await inquirer.prompt([
            {
              type: 'input',
              name: 'author',
              message: 'Author name:',
              validate: input => input.length > 0 || 'Author name required'
            },
            {
              type: 'list',
              name: 'source',
              message: 'Source type:',
              choices: [
                { name: 'Text file', value: 'file' },
                { name: 'Directory of files', value: 'directory' },
                { name: 'Paste text', value: 'text' }
              ]
            },
            {
              type: 'input',
              name: 'path',
              message: answers => {
                if (answers.source === 'file') return 'File path:';
                if (answers.source === 'directory') return 'Directory path:';
                return 'Paste text (press Enter when done):';
              }
            }
          ]);

          if (ingestAnswers.source === 'text') {
            await ingestor.ingestText(ingestAnswers.path, ingestAnswers.author, 'interactive');
          } else if (ingestAnswers.source === 'file') {
            await ingestor.ingestFile(ingestAnswers.path, ingestAnswers.author);
          } else {
            await ingestor.ingestDirectory(ingestAnswers.path, ingestAnswers.author);
          }
          break;

        case 'analyze':
          const analyzeAnswers = await inquirer.prompt([
            {
              type: 'input',
              name: 'author',
              message: 'Author name to analyze:',
              validate: input => input.length > 0 || 'Author name required'
            }
          ]);
          await analyzer.analyzeAuthor(analyzeAnswers.author);
          break;

        case 'generate':
          const generateAnswers = await inquirer.prompt([
            {
              type: 'input',
              name: 'author',
              message: 'Author name:',
              validate: input => input.length > 0 || 'Author name required'
            },
            {
              type: 'input',
              name: 'topic',
              message: 'Topic to write about:',
              validate: input => input.length > 5 || 'Topic too short'
            },
            {
              type: 'list',
              name: 'length',
              message: 'Content length:',
              choices: ['short', 'medium', 'long'],
              default: 'medium'
            },
            {
              type: 'list',
              name: 'tone',
              message: 'Tone:',
              choices: ['default', 'formal', 'casual', 'creative'],
              default: 'default'
            }
          ]);

          const result = await generator.generateContent(generateAnswers.author, generateAnswers.topic, {
            length: generateAnswers.length,
            tone: generateAnswers.tone
          });

          console.log(chalk.green('\n✅ Generation complete!'));
          console.log(chalk.cyan(`Voice match: ${result.voiceMatch.score}%`));
          console.log(chalk.yellow('\nPreview:'));
          console.log(result.content.substring(0, 300) + '...');
          break;

        case 'profile':
          const profileAnswers = await inquirer.prompt([
            {
              type: 'input',
              name: 'author',
              message: 'Author name:',
              validate: input => input.length > 0 || 'Author name required'
            }
          ]);

          // Reuse the profile command logic
          const profilePath = `./data/profiles/${profileAnswers.author}_profile.json`;
          const profile = await FileSystem.readJSON(profilePath);

          console.log(chalk.cyan(`\n${profileAnswers.author}'s Profile:`));
          console.log(chalk.green('Tone: ') + profile.voiceSignature.tone);
          console.log(chalk.green('Pace: ') + profile.voiceSignature.pace);
          console.log(chalk.green('Favorite words: ') + profile.voiceSignature.favorite_words.slice(0, 5).join(', '));
          break;

        case 'list':
          const files = await FileSystem.listFiles('./data/profiles', '.json');
          const authors = files.map(f => f.replace('_profile.json', ''));

          if (authors.length === 0) {
            console.log(chalk.yellow('No authors analyzed yet.'));
          } else {
            console.log(chalk.cyan('\nAnalyzed Authors:'));
            authors.forEach(author => console.log(chalk.green('  • ') + author));
          }
          break;

        case 'exit':
          console.log(chalk.gray('\nGoodbye! 👋'));
          process.exit(0);
      }

      // Ask to continue
      const continueAnswer = await inquirer.prompt([
        {
          type: 'confirm',
          name: 'continue',
          message: 'Would you like to do something else?',
          default: true
        }
      ]);

      if (continueAnswer.continue) {
        await program.parseAsync(['node', 'cli.js', 'interactive']);
      } else {
        console.log(chalk.gray('\nGoodbye! 👋'));
      }
    } catch (error) {
      Logger.error(`Interactive mode failed: ${error.message}`);
      process.exit(1);
    }
  });

// Handle missing command
program.action(async () => {
  showBanner();

  const answers = await inquirer.prompt([
    {
      type: 'list',
      name: 'action',
      message: 'Welcome to Author Voice AI! What would you like to do?',
      choices: [
        { name: '🚀 Start interactive mode', value: 'interactive' },
        { name: '⚡ Quick start (analyze & generate)', value: 'quick' },
        { name: '📚 View examples', value: 'examples' },
        { name: '🛠️  Setup application', value: 'setup' },
        { name: '🚪 Exit', value: 'exit' }
      ]
    }
  ]);

  if (answers.action === 'interactive') {
    await program.parseAsync(['node', 'cli.js', 'interactive']);
  } else if (answers.action === 'quick') {
    console.log(chalk.yellow('\n⚡ Quick Start:\n'));
    console.log(chalk.gray('1. First, setup the application:'));
    console.log(chalk.cyan('   author-voice setup\n'));
    console.log(chalk.gray('2. Add some text files to ./data/raw/'));
    console.log(chalk.gray('3. Analyze an author:'));
    console.log(chalk.cyan('   author-voice analyze <author-name>\n'));
    console.log(chalk.gray('4. Generate content:'));
    console.log(chalk.cyan('   author-voice generate <author-name> "<topic>"'));
  } else if (answers.action === 'examples') {
    await program.parseAsync(['node', 'cli.js', 'examples']);
  } else if (answers.action === 'setup') {
    await program.parseAsync(['node', 'cli.js', 'setup']);
  } else {
    console.log(chalk.gray('\nGoodbye! 👋'));
  }
});

// Error handling
program.exitOverride(err => {
  if (err.code !== 'commander.help') {
    Logger.error(err.message);
    process.exit(1);
  }
});

// Parse arguments
program.parseAsync(process.argv).catch(error => {
  Logger.error(`Unexpected error: ${error.message}`);
  process.exit(1);
});


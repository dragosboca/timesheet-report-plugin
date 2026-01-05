/**
 * CLI script to export timesheet entries to Kimai
 *
 * Usage:
 *   npm run export-kimai -- --year 2024 --month 1
 *   npm run export-kimai -- --start 2024-01-01 --end 2024-01-31
 *   npm run export-kimai -- --all
 *
 * Options:
 *   --year <year>       Export entries for specific year
 *   --month <month>     Export entries for specific month (1-12, requires --year)
 *   --start <date>      Start date (YYYY-MM-DD format)
 *   --end <date>        End date (YYYY-MM-DD format)
 *   --all               Export all entries
 *   --dry-run           Preview what would be exported without actually sending
 *   --config <path>     Path to config file (default: .kimai-config.json)
 */

import * as fs from 'fs';
import * as path from 'path';

interface KimaiConfig {
  baseUrl: string;
  apiToken: string;
  defaultProjectId?: number;
  defaultActivityId?: number;
  validateSSL?: boolean;
}

interface CLIArgs {
  year?: number;
  month?: number;
  start?: string;
  end?: string;
  all?: boolean;
  dryRun?: boolean;
  config?: string;
}

function parseArgs(): CLIArgs {
  const args: CLIArgs = {};
  const argv = process.argv.slice(2);

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    switch (arg) {
      case '--year':
        args.year = parseInt(argv[++i]);
        break;
      case '--month':
        args.month = parseInt(argv[++i]);
        break;
      case '--start':
        args.start = argv[++i];
        break;
      case '--end':
        args.end = argv[++i];
        break;
      case '--all':
        args.all = true;
        break;
      case '--dry-run':
        args.dryRun = true;
        break;
      case '--config':
        args.config = argv[++i];
        break;
      default:
        if (arg.startsWith('--')) {
          console.error(`Unknown option: ${arg}`);
          process.exit(1);
        }
    }
  }

  return args;
}

function loadConfig(configPath?: string): KimaiConfig {
  const defaultPath = path.join(process.cwd(), '.kimai-config.json');
  const filePath = configPath || defaultPath;

  if (!fs.existsSync(filePath)) {
    console.error(`Config file not found: ${filePath}`);
    console.error('\nPlease create a .kimai-config.json file with the following structure:');
    console.error(JSON.stringify({
      baseUrl: 'https://your-kimai.example.com',
      apiToken: 'your-api-token-here',
      defaultProjectId: 1,
      defaultActivityId: 1,
      validateSSL: true
    }, null, 2));
    process.exit(1);
  }

  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const config = JSON.parse(content) as KimaiConfig;

    // Validate required fields
    if (!config.baseUrl) {
      throw new Error('baseUrl is required in config');
    }
    if (!config.apiToken) {
      throw new Error('apiToken is required in config');
    }

    return config;
  } catch (error) {
    console.error(`Error reading config file: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}

function validateArgs(args: CLIArgs): void {
  // Check for conflicting options
  const hasMonthYear = args.year !== undefined || args.month !== undefined;
  const hasDateRange = args.start !== undefined || args.end !== undefined;
  const hasAll = args.all === true;

  const optionCount = [hasMonthYear, hasDateRange, hasAll].filter(Boolean).length;

  if (optionCount === 0) {
    console.error('Error: You must specify a time range using one of:');
    console.error('  --year YYYY --month MM');
    console.error('  --start YYYY-MM-DD --end YYYY-MM-DD');
    console.error('  --all');
    process.exit(1);
  }

  if (optionCount > 1) {
    console.error('Error: Cannot combine --year/--month, --start/--end, and --all options');
    process.exit(1);
  }

  // Validate month/year combination
  if (args.month !== undefined && args.year === undefined) {
    console.error('Error: --month requires --year');
    process.exit(1);
  }

  if (args.month !== undefined && (args.month < 1 || args.month > 12)) {
    console.error('Error: --month must be between 1 and 12');
    process.exit(1);
  }

  // Validate date range
  if (hasDateRange) {
    if (!args.start || !args.end) {
      console.error('Error: Both --start and --end are required for date range');
      process.exit(1);
    }

    const startDate = new Date(args.start);
    const endDate = new Date(args.end);

    if (isNaN(startDate.getTime())) {
      console.error(`Error: Invalid start date: ${args.start}`);
      process.exit(1);
    }

    if (isNaN(endDate.getTime())) {
      console.error(`Error: Invalid end date: ${args.end}`);
      process.exit(1);
    }

    if (startDate > endDate) {
      console.error('Error: Start date must be before end date');
      process.exit(1);
    }
  }
}

async function main() {
  console.log('Kimai Export Script\n');

  const args = parseArgs();
  validateArgs(args);

  const config = loadConfig(args.config);

  console.log(`Connecting to Kimai at: ${config.baseUrl}`);

  if (args.dryRun) {
    console.log('\n⚠️  DRY RUN MODE - No data will be sent to Kimai\n');
  }

  // Determine date range
  let dateRangeStr = '';
  if (args.all) {
    dateRangeStr = 'all entries';
  } else if (args.year !== undefined) {
    if (args.month !== undefined) {
      dateRangeStr = `${args.year}-${String(args.month).padStart(2, '0')}`;
    } else {
      dateRangeStr = `${args.year}`;
    }
  } else if (args.start && args.end) {
    dateRangeStr = `${args.start} to ${args.end}`;
  }

  console.log(`Exporting entries for: ${dateRangeStr}\n`);

  // Note: This is a standalone script, so we can't directly use the plugin
  // Users would need to adapt this to work with their Obsidian vault
  console.error('\n⚠️  This script needs to be integrated with your Obsidian vault.');
  console.error('Please use the Kimai export command from within Obsidian instead.');
  console.error('\nTo export from Obsidian:');
  console.error('1. Enable Kimai integration in plugin settings');
  console.error('2. Configure your Kimai URL and API token');
  console.error('3. Use the command palette: "Export to Kimai"');
  process.exit(1);
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});

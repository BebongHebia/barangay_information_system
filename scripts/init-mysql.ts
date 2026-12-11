import 'dotenv/config';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import {
  initDatabase,
  initializeMysqlAndOptionallyActivate,
  testMysqlConnection,
  type DatabaseMode,
} from '../server/db.ts';

async function promptPasswordMasked(rl: readline.Interface, label: string, hasEnvPassword: boolean): Promise<string> {
  if (!input.isTTY) {
    return (await rl.question(label)).trim();
  }

  return new Promise((resolve) => {
    const onData = (charBuf: Buffer) => {
      const ch = charBuf.toString('utf8');
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        output.write('\n');
        input.removeListener('data', onData);
        resolve(password);
      } else if (ch === '\u0003') {
        output.write('\n');
        process.exit(130);
      } else if (ch === '\u007f' || ch === '\b') {
        if (password.length > 0) {
          password = password.slice(0, -1);
          output.write('\b \b');
        }
      } else {
        password += ch;
        output.write('*');
      }
    };

    let password = '';
    const hint = hasEnvPassword ? ' (leave blank to use MYSQL_PASSWORD from .env)' : '';
    output.write(`${label}${hint}: `);
    input.resume();
    input.setRawMode?.(true);
    input.on('data', onData);
  }).finally(() => {
    try {
      input.setRawMode?.(false);
    } catch {
      // ignore
    }
  }) as Promise<string>;
}

async function main() {
  await initDatabase();

  const defaultHost = (process.env.MYSQL_HOST || 'localhost').trim();
  const defaultPort = Number(process.env.MYSQL_PORT || 3306) || 3306;
  const defaultUser = (process.env.MYSQL_USER || 'root').trim();
  const defaultDb = (process.env.MYSQL_DATABASE || 'bis_db').trim();
  const hasEnvPassword = Boolean(process.env.MYSQL_PASSWORD && process.env.MYSQL_PASSWORD.length > 0);

  console.log('');
  console.log('==============================================================');
  console.log('  BMIS Dual Database — MySQL Initiation Prompt');
  console.log('==============================================================');
  console.log('Press Enter to accept the default value in brackets.\n');

  const rl = readline.createInterface({ input, output });
  try {
    const hostInput = (await rl.question(`MySQL Host [${defaultHost}]: `)).trim();
    const portInput = (await rl.question(`MySQL Port [${defaultPort}]: `)).trim();
    const userInput = (await rl.question(`MySQL Username [${defaultUser}]: `)).trim();
    const dbInput = (await rl.question(`MySQL Database [${defaultDb}]: `)).trim();
    const modeInput = (await rl.question('Database Mode (dual / mysql) [dual]: ')).trim().toLowerCase();

    rl.pause();
    const password = await promptPasswordMasked(rl, 'MySQL Password', hasEnvPassword);

    const mysqlHost = hostInput || defaultHost;
    const mysqlPort = Number(portInput) > 0 ? Number(portInput) : defaultPort;
    const mysqlUser = userInput || defaultUser;
    const mysqlDatabase = dbInput || defaultDb;
    const activateMode: DatabaseMode = modeInput === 'mysql' ? 'mysql' : 'dual';

    console.log(`\nTesting MySQL connection to ${mysqlUser}@${mysqlHost}:${mysqlPort}...`);
    const testRes = await testMysqlConnection({
      mysqlHost,
      mysqlPort,
      mysqlUser,
      mysqlDatabase,
      mysqlPassword: password || undefined,
    });

    if (!testRes.ok) {
      console.error(`\n[ERROR] MySQL connection failed: ${testRes.error}`);
      console.error('Make sure your local MySQL / MariaDB server is running and credentials match.');
      process.exitCode = 1;
      return;
    }

    console.log(
      `Connected (${testRes.version || 'MySQL'}, ${testRes.latencyMs}ms). Initializing "${mysqlDatabase}" schema & syncing JSON data...`
    );

    const initRes = await initializeMysqlAndOptionallyActivate({
      mysqlHost,
      mysqlPort,
      mysqlUser,
      mysqlDatabase,
      mysqlPassword: password || undefined,
      activateMode,
    });

    console.log('');
    console.log('==============================================================');
    console.log('  INITIATION COMPLETED');
    console.log(`  Status  : ${initRes.message}`);
    console.log(`  Engine  : ${initRes.diagnostics.activeEngine.toUpperCase()}`);
    console.log(`  JSON    : ${initRes.diagnostics.jsonStatus.filePath}`);
    console.log('==============================================================');
    console.log('\nAdd these lines to your local ".env" file so "npm run dev" connects automatically:');
    console.log(`  DB_CLIENT=${activateMode}`);
    console.log(`  MYSQL_HOST=${mysqlHost}`);
    console.log(`  MYSQL_PORT=${mysqlPort}`);
    console.log(`  MYSQL_USER=${mysqlUser}`);
    console.log(`  MYSQL_DATABASE=${mysqlDatabase}`);
    console.log('  MYSQL_PASSWORD=<your_mysql_password>\n');
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error('[BMIS MySQL Init Failed]', err instanceof Error ? err.message : err);
  process.exit(1);
});
